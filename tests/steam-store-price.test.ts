import { randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import {
  claimSteamKoreanPriceRefresh,
  completeSteamKoreanPriceRefresh,
  failSteamKoreanPriceRefresh,
  parseSteamKoreanPrice,
  refreshOneSteamKoreanPrice,
  requestSteamKoreanPrice,
} from '../src/modules/games/store-price-cache.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
const now = new Date('2099-01-01T00:00:00Z')
const later = (milliseconds: number) => new Date(now.getTime() + milliseconds)

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user" CASCADE')
    await client.query("UPDATE steam_price_control SET next_request_at='epoch'")
  })
}

async function recruit(appId: number): Promise<void> {
  await db(async (client) => {
    const userId = randomUUID()
    const memberId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'price fixture', `${userId}@example.invalid`])
    await client.query("INSERT INTO members (id,auth_user_id,discord_subject,display_name,role,status) VALUES ($1,$2,$3,'price fixture','member','active')", [memberId, userId, `price-${userId}`])
    await client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [appId, 'Price fixture'])
    await client.query("INSERT INTO events (game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes) VALUES ($1,$2,'undecided',1,2,60)", [appId, memberId])
  })
}

describe('Steam Korean price adapter', () => {
  it('uses the Korean public store and parses paid, free, 100% discount, and unavailable games', async () => {
    let request: URL | undefined
    await expect(requestSteamKoreanPrice({
      appId: 413150,
      fetcher: async (input) => {
        request = new URL(String(input))
        return Response.json({ 413150: { success: true, data: { is_free: false, price_overview: { currency: 'KRW', initial: 1_600_000, final: 800_000, discount_percent: 50 } } } })
      },
    })).resolves.toEqual({ kind: 'ok', price: { kind: 'paid', originalWon: 16_000, currentWon: 8_000, discountPercent: 50 } })
    expect(request?.origin).toBe('https://store.steampowered.com')
    expect(request?.pathname).toBe('/api/appdetails')
    expect(request?.searchParams.get('cc')).toBe('kr')
    expect(request?.searchParams.get('filters')).toBe('basic,price_overview')
    expect(parseSteamKoreanPrice(730, { 730: { success: true, data: { is_free: true } } })).toEqual({ kind: 'free' })
    expect(parseSteamKoreanPrice(1, { 1: { success: true, data: { is_free: true, price_overview: { currency: 'KRW', initial: 1_000, final: 0, discount_percent: 100 } } } })).toEqual({ kind: 'paid', originalWon: 10, currentWon: 0, discountPercent: 100 })
    expect(parseSteamKoreanPrice(2, { 2: { success: true, data: { is_free: false } } })).toBeNull()
    expect(parseSteamKoreanPrice(2, { 2: { success: false } })).toBeNull()
  })

  it('rejects malformed or non-Korean price data and forwards timeout cancellation', async () => {
    expect(() => parseSteamKoreanPrice(730, { 730: { success: true, data: { is_free: false, price_overview: { currency: 'USD', initial: 100, final: 100, discount_percent: 0 } } } })).toThrow('unsupported Korean')
    expect(() => parseSteamKoreanPrice(730, { 730: { success: true, data: { is_free: false, price_overview: { currency: 'KRW', initial: 1_000, final: 800, discount_percent: 0 } } } })).toThrow('inconsistent discount')
    await expect(requestSteamKoreanPrice({ appId: 730, fetcher: async () => new Response('', { headers: { 'retry-after': '1' }, status: 429 }) })).resolves.toEqual({ kind: 'rate-limited', retryAfterMilliseconds: 15 * 60 * 1_000 })
    const timeout = new AbortController()
    const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    try {
      const request = requestSteamKoreanPrice({ appId: 730, fetcher: async (_input, init) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timed out')), { once: true })) })
      expect(spy).toHaveBeenCalledWith(10_000)
      timeout.abort()
      await expect(request).rejects.toThrow('timed out')
    } finally {
      spy.mockRestore()
    }
  })
})

describe('Steam Korean price persistence', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(async () => { await reset(); await pool.end() })

  it('claims a game used by a cancelled recruitment and fences an expired lease', async () => {
    await recruit(413150)
    await db((client) => client.query("UPDATE events SET phase='cancelled' WHERE game_app_id=413150"))
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'unused game')"))
    const first = await db((client) => claimSteamKoreanPriceRefresh(client, now))
    expect(first).toMatchObject({ kind: 'claimed', appId: 413150 })
    if (first.kind !== 'claimed') throw new Error('Expected a price claim.')
    await db((client) => client.query("UPDATE steam_games SET kr_price_retry_at=$1 WHERE app_id=413150", [later(-1)]))
    const second = await db((client) => claimSteamKoreanPriceRefresh(client, later(5_000)))
    if (second.kind !== 'claimed') throw new Error('Expected expired lease reclamation.')
    expect(second.token).not.toBe(first.token)
    await db((client) => completeSteamKoreanPriceRefresh(client, first, { kind: 'paid', originalWon: 16_000, currentWon: 8_000, discountPercent: 50 }, later(6_000)))
    await db((client) => completeSteamKoreanPriceRefresh(client, second, { kind: 'free' }, later(7_000)))
    expect((await db((client) => client.query('SELECT kr_price,kr_price_lease_token FROM steam_games WHERE app_id=413150'))).rows).toEqual([{ kr_price: { kind: 'free' }, kr_price_lease_token: null }])
  })

  it('serializes concurrent claims so one provider request is leased at a time', async () => {
    await recruit(413150)
    const claims = await Promise.all([
      db((client) => claimSteamKoreanPriceRefresh(client, now)),
      db((client) => claimSteamKoreanPriceRefresh(client, now)),
    ])
    expect(claims.filter((claim) => claim.kind === 'claimed')).toHaveLength(1)
    expect(claims.filter((claim) => claim.kind === 'wait')).toEqual([{ kind: 'wait', waitMilliseconds: 5_000 }])
  })

  it('uses the provider cooldown for every recruitment after a rate limit', async () => {
    await recruit(413150)
    await recruit(730)
    const original = process.env.DATABASE_URL
    process.env.DATABASE_URL = connectionString
    try {
      await expect(refreshOneSteamKoreanPrice({ now, fetcher: async () => new Response('', { headers: { 'retry-after': '900' }, status: 429 }) })).resolves.toMatchObject({ kind: 'claimed', appId: 730 })
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = original
    }
    await expect(db((client) => claimSteamKoreanPriceRefresh(client, later(60_000)))).resolves.toEqual({ kind: 'wait', waitMilliseconds: 840_000 })
  })

  it('preserves stale price data while failures defer a later refresh', async () => {
    await recruit(413150)
    const first = await db((client) => claimSteamKoreanPriceRefresh(client, now))
    if (first.kind !== 'claimed') throw new Error('Expected a price claim.')
    await db((client) => completeSteamKoreanPriceRefresh(client, first, { kind: 'paid', originalWon: 16_000, currentWon: 8_000, discountPercent: 50 }, now))
    await db((client) => client.query('UPDATE steam_games SET kr_price_checked_at=$1 WHERE app_id=413150', [later(-3_600_000)]))
    const retry = await db((client) => claimSteamKoreanPriceRefresh(client, later(5_000)))
    if (retry.kind !== 'claimed') throw new Error('Expected a stale price refresh.')
    await db((client) => failSteamKoreanPriceRefresh(client, retry, 900_000, later(5_000)))
    expect((await db((client) => client.query('SELECT kr_price,kr_price_checked_at < $1 AS stale,kr_price_retry_at > $1 AS deferred FROM steam_games WHERE app_id=413150', [later(5_000)]))).rows).toEqual([{ kr_price: { kind: 'paid', originalWon: 16_000, currentWon: 8_000, discountPercent: 50 }, stale: true, deferred: true }])
  })
})
