import { randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { steamPriceTtlMilliseconds, type SteamPrice } from './store-price.js'

const requestTimeoutMilliseconds = 10_000
const requestGapMilliseconds = 5_000
const failureDelayMilliseconds = 15 * 60 * 1_000
const minimumRetryAfterMilliseconds = 15 * 60 * 1_000
const maximumRetryAfterMilliseconds = 24 * 60 * 60 * 1_000
const leaseMilliseconds = 60_000
const refreshLeadMilliseconds = 5 * 60 * 1_000
const maximumPostgresInteger = 2_147_483_647

export type SteamPriceClaim = { readonly kind: 'claimed'; readonly appId: number; readonly token: string } | { readonly kind: 'wait'; readonly waitMilliseconds: number } | { readonly kind: 'idle'; readonly waitMilliseconds: number }
export type SteamStorePriceResult = { readonly kind: 'ok'; readonly price: SteamPrice | null } | { readonly kind: 'rate-limited'; readonly retryAfterMilliseconds: number }

type QueryClient = Pick<PoolClient, 'query'>

export class SteamStorePriceError extends Error {}

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const connection = pool()
  const client = await connection.connect()
  try { return await operation(client) } finally { client.release(); await connection.end() }
}

function validAppId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0 && value <= maximumPostgresInteger
}

function retryAfter(response: Response, now = new Date()): number {
  const value = response.headers.get('retry-after')
  const seconds = value ? Number(value) : Number.NaN
  const dateMilliseconds = value && !Number.isFinite(seconds) ? Date.parse(value) - now.getTime() : Number.NaN
  const milliseconds = Number.isFinite(seconds) && seconds >= 0
    ? seconds * 1_000
    : Number.isFinite(dateMilliseconds) && dateMilliseconds >= 0 ? dateMilliseconds : failureDelayMilliseconds
  return Math.min(maximumRetryAfterMilliseconds, Math.max(minimumRetryAfterMilliseconds, milliseconds))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWonAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value % 100 === 0
}

export function parseSteamKoreanPrice(appId: number, value: unknown): SteamPrice | null {
  const entry = isRecord(value) ? value[String(appId)] : undefined
  if (!validAppId(appId) || !isRecord(entry)) throw new SteamStorePriceError('Steam store did not return this game.')
  if (entry.success === false) return null
  if (entry.success !== true || !isRecord(entry.data)) throw new SteamStorePriceError('Steam store returned an unsupported price response.')

  const { price_overview: overview, is_free: isFree } = entry.data
  if (overview == null && typeof isFree === 'boolean') return isFree ? { kind: 'free' } : null
  if (!isRecord(overview)) throw new SteamStorePriceError('Steam store returned an unsupported price response.')
  const { currency, initial, final, discount_percent: discount } = overview
  if (currency !== 'KRW' || !isWonAmount(initial) || !isWonAmount(final) || initial === 0 || final > initial
    || typeof discount !== 'number' || !Number.isInteger(discount) || discount < 0 || discount > 100) {
    throw new SteamStorePriceError('Steam store returned an unsupported Korean price response.')
  }
  if ((discount === 0) !== (final === initial) || (discount === 100) !== (final === 0)) {
    throw new SteamStorePriceError('Steam store returned inconsistent discount information.')
  }
  return { kind: 'paid', currentWon: final / 100, originalWon: initial / 100, discountPercent: discount }
}

export async function requestSteamKoreanPrice({ appId, fetcher = fetch, signal }: { readonly appId: number; readonly fetcher?: typeof fetch; readonly signal?: AbortSignal }): Promise<SteamStorePriceResult> {
  if (!validAppId(appId)) throw new SteamStorePriceError('Steam app id is unsupported.')
  const url = new URL('https://store.steampowered.com/api/appdetails')
  url.searchParams.set('appids', String(appId))
  url.searchParams.set('cc', 'kr')
  url.searchParams.set('l', 'koreana')
  url.searchParams.set('filters', 'basic,price_overview')
  const timeout = AbortSignal.timeout(requestTimeoutMilliseconds)
  const response = await fetcher(url, { headers: { accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (response.status === 429) return { kind: 'rate-limited', retryAfterMilliseconds: retryAfter(response) }
  if (!response.ok) throw new SteamStorePriceError(`Steam Korean price request failed (${response.status}).`)
  return { kind: 'ok', price: parseSteamKoreanPrice(appId, await response.json()) }
}

export async function claimSteamKoreanPriceRefresh(client: QueryClient, now = new Date()): Promise<SteamPriceClaim> {
  await client.query('BEGIN')
  try {
    const control = await client.query<{ readonly nextRequestAt: Date }>('SELECT next_request_at AS "nextRequestAt" FROM steam_price_control WHERE id=1 FOR UPDATE')
    const nextRequestAt = control.rows[0]?.nextRequestAt
    if (!nextRequestAt) throw new Error('Steam price control is unavailable.')
    if (nextRequestAt > now) {
      await client.query('COMMIT')
      return { kind: 'wait', waitMilliseconds: nextRequestAt.getTime() - now.getTime() }
    }
    const token = randomUUID()
    const leaseExpiresAt = new Date(now.getTime() + leaseMilliseconds)
    const result = await client.query<{ readonly appId: number }>(`WITH due AS (
      SELECT games.app_id
      FROM steam_games AS games
      WHERE EXISTS (SELECT 1 FROM events WHERE game_app_id=games.app_id)
        AND (games.kr_price_checked_at IS NULL OR games.kr_price_checked_at <= $1::timestamptz - $2 * interval '1 millisecond')
        AND (games.kr_price_retry_at IS NULL OR games.kr_price_retry_at <= $1::timestamptz)
      ORDER BY games.kr_price_checked_at NULLS FIRST, games.app_id
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    ) UPDATE steam_games AS games
      SET kr_price_lease_token=$3,kr_price_retry_at=$4
      FROM due
      WHERE games.app_id=due.app_id
      RETURNING games.app_id AS "appId"`, [now, steamPriceTtlMilliseconds - refreshLeadMilliseconds, token, leaseExpiresAt])
    if (result.rowCount !== 1) {
      await client.query('COMMIT')
      return { kind: 'idle', waitMilliseconds: 60_000 }
    }
    await client.query("UPDATE steam_price_control SET next_request_at=$1::timestamptz + $2 * interval '1 millisecond',updated_at=$1 WHERE id=1", [now, requestGapMilliseconds])
    await client.query('COMMIT')
    return { kind: 'claimed', appId: result.rows[0]!.appId, token }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
}

export async function completeSteamKoreanPriceRefresh(client: QueryClient, claim: Extract<SteamPriceClaim, { readonly kind: 'claimed' }>, price: SteamPrice | null, now = new Date()): Promise<void> {
  await client.query('UPDATE steam_games SET kr_price=$1::jsonb,kr_price_checked_at=$2,kr_price_retry_at=NULL,kr_price_lease_token=NULL WHERE app_id=$3 AND kr_price_lease_token=$4', [price === null ? null : JSON.stringify(price), now, claim.appId, claim.token])
}

export async function failSteamKoreanPriceRefresh(client: QueryClient, claim: Extract<SteamPriceClaim, { readonly kind: 'claimed' }>, retryAfterMilliseconds = failureDelayMilliseconds, now = new Date()): Promise<void> {
  const delay = Math.min(maximumRetryAfterMilliseconds, Math.max(minimumRetryAfterMilliseconds, retryAfterMilliseconds))
  await client.query("UPDATE steam_games SET kr_price_retry_at=$1::timestamptz + $2 * interval '1 millisecond',kr_price_lease_token=NULL WHERE app_id=$3 AND kr_price_lease_token=$4", [now, delay, claim.appId, claim.token])
}

export async function refreshOneSteamKoreanPrice({ fetcher, signal, now }: { readonly fetcher?: typeof fetch; readonly signal?: AbortSignal; readonly now?: Date } = {}): Promise<SteamPriceClaim> {
  if (signal?.aborted) return { kind: 'idle', waitMilliseconds: 60_000 }
  return withPool(async (client) => {
    const claim = await claimSteamKoreanPriceRefresh(client, now)
    if (claim.kind !== 'claimed') return claim
    try {
      const result = await requestSteamKoreanPrice({ appId: claim.appId, fetcher, signal })
      if (result.kind === 'rate-limited') {
        const receivedAt = now ?? new Date()
        await client.query("UPDATE steam_price_control SET next_request_at=GREATEST(next_request_at,$1::timestamptz + $2 * interval '1 millisecond'),updated_at=$1 WHERE id=1", [receivedAt, result.retryAfterMilliseconds])
        await failSteamKoreanPriceRefresh(client, claim, result.retryAfterMilliseconds, receivedAt)
      }
      else await completeSteamKoreanPriceRefresh(client, claim, result.price, now)
      return claim
    } catch (error) {
      await failSteamKoreanPriceRefresh(client, claim, failureDelayMilliseconds, now)
      throw error
    }
  })
}
