import { randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { seedGameSearchMetadata } from './search-metadata.js'

const requestGapMilliseconds = 5_000
const successDelayMilliseconds = 60 * 60 * 1000
const failureDelayMilliseconds = 15 * 60 * 1000
const leaseMilliseconds = 60_000
const maximumRetryAfterMilliseconds = 24 * 60 * 60 * 1000
const minimumRetryAfterMilliseconds = 15 * 60 * 1000

export type PopularityClaim = { readonly kind: 'claimed'; readonly appId: number; readonly token: string } | { readonly kind: 'wait'; readonly waitMilliseconds: number } | { readonly kind: 'idle'; readonly waitMilliseconds: number }

type PlayerResponse = { readonly kind: 'ok'; readonly players: number } | { readonly kind: 'rate-limited'; readonly retryAfterMilliseconds: number }
type QueryClient = Pick<PoolClient, 'query'>

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const connection = pool(); const client = await connection.connect(); try { return await operation(client) } finally { client.release(); await connection.end() } }

function retryAfter(response: Response, now = new Date()): number {
  const value = response.headers.get('retry-after')
  const seconds = value ? Number(value) : Number.NaN
  const dateMilliseconds = value && !Number.isFinite(seconds) ? Date.parse(value) - now.getTime() : Number.NaN
  const delay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : Number.isFinite(dateMilliseconds) && dateMilliseconds >= 0 ? dateMilliseconds : minimumRetryAfterMilliseconds
  return Math.min(maximumRetryAfterMilliseconds, Math.max(minimumRetryAfterMilliseconds, delay))
}

export async function requestCurrentPlayers({ appId, fetcher = fetch, signal }: { readonly appId: number; readonly fetcher?: typeof fetch; readonly signal?: AbortSignal }): Promise<PlayerResponse> {
  if (!Number.isSafeInteger(appId) || appId <= 0 || appId > 2_147_483_647) throw new Error('Steam app id is unsupported.')
  const response = await fetcher(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appId}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000) })
  if (response.status === 429) return { kind: 'rate-limited', retryAfterMilliseconds: retryAfter(response) }
  if (!response.ok) throw new Error(`Steam current-player request failed (${response.status}).`)
  const body: unknown = await response.json()
  if (typeof body !== 'object' || body === null || !('response' in body) || typeof body.response !== 'object' || body.response === null || !('result' in body.response) || !('player_count' in body.response) || body.response.result !== 1 || typeof body.response.player_count !== 'number' || !Number.isSafeInteger(body.response.player_count) || body.response.player_count < 0 || body.response.player_count > 2_147_483_647) throw new Error('Steam current-player response is unsupported.')
  return { kind: 'ok', players: body.response.player_count }
}

export async function claimPopularityRefresh(client: QueryClient, now = new Date()): Promise<PopularityClaim> {
  await client.query('BEGIN')
  try {
    const control = await client.query<{ readonly nextRequestAt: Date }>('SELECT next_request_at AS "nextRequestAt" FROM steam_popularity_control WHERE id=1 FOR UPDATE')
    const nextRequestAt = control.rows[0]?.nextRequestAt
    if (!nextRequestAt) throw new Error('Steam popularity control is unavailable.')
    await seedGameSearchMetadata(client)
    if (nextRequestAt > now) { await client.query('COMMIT'); return { kind: 'wait', waitMilliseconds: nextRequestAt.getTime() - now.getTime() } }
    const token = randomUUID()
    const claimed = await client.query<{ readonly appId: number }>(`WITH due AS (SELECT app_id FROM steam_game_search_metadata WHERE next_check_at <= $1 AND (lease_expires_at IS NULL OR lease_expires_at <= $1) ORDER BY next_check_at, app_id FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE steam_game_search_metadata metadata SET lease_token=$2, lease_expires_at=$1 + $3 * interval '1 millisecond' FROM due WHERE metadata.app_id=due.app_id RETURNING metadata.app_id AS "appId"`, [now, token, leaseMilliseconds])
    if (claimed.rowCount !== 1) { await client.query('COMMIT'); return { kind: 'idle', waitMilliseconds: 60_000 } }
    await client.query("UPDATE steam_popularity_control SET next_request_at=$1::timestamptz + $2 * interval '1 millisecond', updated_at=$1 WHERE id=1", [now, requestGapMilliseconds])
    await client.query('COMMIT')
    return { kind: 'claimed', appId: claimed.rows[0]!.appId, token }
  } catch (error) { await client.query('ROLLBACK'); throw error }
}

export async function completePopularityRefresh(client: QueryClient, claim: Extract<PopularityClaim, { readonly kind: 'claimed' }>, outcome: PlayerResponse, now = new Date()): Promise<void> {
  if (outcome.kind === 'rate-limited') {
    await client.query("UPDATE steam_popularity_control SET next_request_at=GREATEST(next_request_at,$1::timestamptz + $2 * interval '1 millisecond'), updated_at=$1 WHERE id=1", [now, outcome.retryAfterMilliseconds])
    await client.query('UPDATE steam_game_search_metadata SET lease_token=NULL, lease_expires_at=NULL, next_check_at=$1::timestamptz + $2 * interval \'1 millisecond\' WHERE app_id=$3 AND lease_token=$4', [now, outcome.retryAfterMilliseconds, claim.appId, claim.token])
    return
  }
  await client.query("UPDATE steam_game_search_metadata SET current_players=$1,popularity_checked_at=$2::timestamptz,next_check_at=$2::timestamptz + $3 * interval '1 millisecond',lease_token=NULL,lease_expires_at=NULL WHERE app_id=$4 AND lease_token=$5", [outcome.players, now, successDelayMilliseconds, claim.appId, claim.token])
}

export async function failPopularityRefresh(client: QueryClient, claim: Extract<PopularityClaim, { readonly kind: 'claimed' }>, now = new Date()): Promise<void> {
  await client.query("UPDATE steam_game_search_metadata SET next_check_at=$1::timestamptz + $2 * interval '1 millisecond',lease_token=NULL,lease_expires_at=NULL WHERE app_id=$3 AND lease_token=$4", [now, failureDelayMilliseconds, claim.appId, claim.token])
}

export async function refreshOnePopularity({ fetcher, signal, now = new Date() }: { readonly fetcher?: typeof fetch; readonly signal?: AbortSignal; readonly now?: Date } = {}): Promise<PopularityClaim> {
  if (signal?.aborted) return { kind: 'idle', waitMilliseconds: 60_000 }
  return withPool(async (client) => { const claim = await claimPopularityRefresh(client, now); if (claim.kind !== 'claimed') return claim; try { await completePopularityRefresh(client, claim, await requestCurrentPlayers({ appId: claim.appId, fetcher, signal }), now); return claim } catch (error) { await failPopularityRefresh(client, claim, now); throw error } })
}
