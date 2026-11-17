import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { claimPopularityRefresh, completePopularityRefresh, failPopularityRefresh, requestCurrentPlayers } from '../src/modules/games/popularity.server.js'
import { seedGameSearchMetadata } from '../src/modules/games/search-metadata.js'
import { synchronizeSteamCatalogPage } from '../src/modules/games/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const now = new Date('2099-01-01T00:00:00Z')
const later = (milliseconds: number) => new Date(now.getTime() + milliseconds)
const pool = new Pool({ connectionString })

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE steam_games CASCADE')
    await client.query("UPDATE steam_popularity_control SET next_request_at='epoch' WHERE id=1")
    await client.query('UPDATE steam_catalog_sync SET last_app_id=NULL,next_sync_at=NULL WHERE id=1')
  })
}

describe('Steam popularity concurrency and recovery', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(async () => { await reset(); await pool.end() })

  it('makes new metadata due for the first refresh, even when its clock was read before seeding', async () => {
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(413150,'Stardew Valley')"))
    const refreshStarted = new Date()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect((await db((client) => claimPopularityRefresh(client, refreshStarted))).kind).toBe('claimed')
  })

  it('grants one concurrent claim and shares the five-second gate across connections', async () => {
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(413150,'Stardew Valley'),(730,'Counter-Strike 2')"))
    const claims = await Promise.all([db((client) => claimPopularityRefresh(client, now)), db((client) => claimPopularityRefresh(client, now))])
    expect(claims.filter((claim) => claim.kind === 'claimed')).toHaveLength(1)
    expect(claims.filter((claim) => claim.kind === 'wait')).toEqual([{ kind: 'wait', waitMilliseconds: 5_000 }])
    const next = await db((client) => claimPopularityRefresh(client, later(5_000)))
    expect(next.kind).toBe('claimed')
    const first = claims.find((claim) => claim.kind === 'claimed')
    if (next.kind !== 'claimed' || !first) throw new Error('Expected two distinct claims.')
    expect(next.appId).not.toBe(first.appId)
  })

  it('fences a result from an expired lease after another worker reclaims the game', async () => {
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(413150,'Stardew Valley')"))
    const first = await db((client) => claimPopularityRefresh(client, now))
    const second = await db((client) => claimPopularityRefresh(client, later(61_000)))
    if (first.kind !== 'claimed' || second.kind !== 'claimed') throw new Error('Expected both lease claims.')
    expect(second.token).not.toBe(first.token)
    await db((client) => completePopularityRefresh(client, first, { kind: 'ok', players: 999 }, later(62_000)))
    expect((await db((client) => client.query('SELECT current_players,lease_token FROM steam_game_search_metadata'))).rows).toEqual([{ current_players: null, lease_token: second.token }])
    await db((client) => completePopularityRefresh(client, second, { kind: 'ok', players: 10 }, later(63_000)))
    await db((client) => failPopularityRefresh(client, first, later(64_000)))
    expect((await db((client) => client.query('SELECT current_players,lease_token FROM steam_game_search_metadata'))).rows).toEqual([{ current_players: 10, lease_token: null }])
  })

  it('retains provider cooldown after a new connection, new seed and delayed successful response', async () => {
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(413150,'Stardew Valley'),(730,'Counter-Strike 2')"))
    const first = await db((client) => claimPopularityRefresh(client, now))
    const second = await db((client) => claimPopularityRefresh(client, later(5_000)))
    if (first.kind !== 'claimed' || second.kind !== 'claimed') throw new Error('Expected claims before the provider limit.')
    await db((client) => completePopularityRefresh(client, first, { kind: 'rate-limited', retryAfterMilliseconds: 900_000 }, later(6_000)))
    await db((client) => completePopularityRefresh(client, second, { kind: 'ok', players: 123 }, later(7_000)))
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(440,'Team Fortress 2')"))
    const restartedPool = new Pool({ connectionString })
    const restartedClient = await restartedPool.connect()
    try {
      expect(await claimPopularityRefresh(restartedClient, later(8_000))).toEqual({ kind: 'wait', waitMilliseconds: 898_000 })
      expect((await restartedClient.query('SELECT count(*)::int AS count FROM steam_game_search_metadata')).rows).toEqual([{ count: 3 }])
    } finally { restartedClient.release(); await restartedPool.end() }
    expect((await db((client) => client.query('SELECT next_request_at FROM steam_popularity_control'))).rows).toEqual([{ next_request_at: later(906_000) }])
  })

  it('keeps measured values through failures, metadata seeding and catalog synchronization', async () => {
    await db((client) => client.query("INSERT INTO steam_games(app_id,name) VALUES(413150,'Old name')"))
    const first = await db((client) => claimPopularityRefresh(client, now))
    if (first.kind !== 'claimed') throw new Error('Expected a claim.')
    await db((client) => completePopularityRefresh(client, first, { kind: 'ok', players: 0 }, now))
    const second = await db((client) => claimPopularityRefresh(client, later(3_600_000)))
    if (second.kind !== 'claimed') throw new Error('Expected a due retry.')
    await db((client) => failPopularityRefresh(client, second, later(3_600_000)))
    const before = (await db((client) => client.query('SELECT to_jsonb(metadata) AS value FROM steam_game_search_metadata metadata'))).rows
    await db(seedGameSearchMetadata)
    const originalDatabase = process.env.DATABASE_URL
    const originalKey = process.env.STEAM_API_KEY
    process.env.DATABASE_URL = connectionString
    process.env.STEAM_API_KEY = 'test-only-key'
    try {
      await synchronizeSteamCatalogPage({ fetcher: async () => Response.json({ response: { apps: [{ appid: 413150, name: 'Stardew Valley' }] } }) })
    } finally {
      if (originalDatabase === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = originalDatabase
      if (originalKey === undefined) delete process.env.STEAM_API_KEY; else process.env.STEAM_API_KEY = originalKey
    }
    expect((await db((client) => client.query('SELECT to_jsonb(metadata) AS value FROM steam_game_search_metadata metadata'))).rows).toEqual(before)
    expect((await db((client) => client.query('SELECT current_players,popularity_checked_at,next_check_at FROM steam_game_search_metadata'))).rows).toEqual([{ current_players: 0, popularity_checked_at: now, next_check_at: later(4_500_000) }])
  })
})

describe('Steam player-count request boundaries', () => {
  it.each([-1, 1.5, '12', null])('rejects an invalid count %j', async (player_count) => {
    await expect(requestCurrentPlayers({ appId: 730, fetcher: async () => Response.json({ response: { result: 1, player_count } }) })).rejects.toThrow('unsupported')
  })

  it('forwards caller cancellation to the in-flight fetch', async () => {
    const controller = new AbortController()
    let receivedSignal: AbortSignal | null | undefined
    const pending = requestCurrentPlayers({ appId: 730, signal: controller.signal, fetcher: async (_input, init) => {
      receivedSignal = init?.signal
      return new Promise<Response>((_resolve, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }) })
    } })
    controller.abort()
    await expect(pending).rejects.toThrow('Aborted')
    expect(receivedSignal?.aborted).toBe(true)
  })

  it('sets a ten-second timeout and propagates its cancellation', async () => {
    const timeout = new AbortController()
    const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    try {
      const pending = requestCurrentPlayers({ appId: 730, fetcher: async (_input, init) => new Promise<Response>((_resolve, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('Timed out')), { once: true }) }) })
      expect(spy).toHaveBeenCalledWith(10_000)
      timeout.abort()
      await expect(pending).rejects.toThrow('Timed out')
    } finally { spy.mockRestore() }
  })
})
