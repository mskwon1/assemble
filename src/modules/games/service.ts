import { canonicalGameId, isCatalogGameId } from './catalog-id.js'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { requestSteamPage, type SteamGame } from './steam.js'

export type CatalogGame = SteamGame & {
  readonly officialUrl?: string
  readonly localizedName?: string
  readonly reviewCount?: number
  readonly currentPlayers?: number
}

export type CatalogCursor = {
  readonly matchRank: number
  readonly reviewCount: number | null
  readonly appId: number
  readonly currentPlayers: number | null
  readonly name: string | null
}

type CatalogSearchRow = SteamGame & {
  readonly officialUrl: string | null
  readonly matchRank: number
  readonly reviewCount: number | null
  readonly localizedName: string | null
  readonly currentPlayers: number | null
}

const searchableWhitespace = /[\t\n\v\f\r \u00a0\u3000]+/gu
const postgresSearchableWhitespace = '\t\n\v\f\r \u00a0\u3000'

type SyncState = { readonly lastAppId: number | null; readonly nextSyncAt: Date | null; readonly nextSyncAtKey: string | null }

export type SteamSyncResult = 'idle' | 'next' | 'complete'

function pool(): Pool {
  return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
}

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const connection = pool()
  const client = await connection.connect()
  try { return await operation(client) } finally { client.release(); await connection.end() }
}

// All expressions passed here are static column names or SQL expressions.
function normalizedTitle(expression: string) {
  return `translate(lower(CASE WHEN octet_length(${expression}) = length(${expression})
    THEN ${expression} ELSE normalize(${expression}, NFC) END), $2, '')`
}

async function searchRows(client: PoolClient, query: string, limit: number, after?: CatalogCursor) {
  const normalized = normalizeCatalogSearchQuery(query)
  const result = await client.query<CatalogSearchRow>(
    `WITH titles AS (
      SELECT g.app_id AS "appId", g.name, g.image_url AS "imageUrl", g.official_url AS "officialUrl",
        coalesce(s.store_name, m.korean_name) AS "localizedName", s.review_count AS "reviewCount",
        CASE WHEN m.popularity_checked_at BETWEEN now() - interval '6 hours' AND now()
          THEN m.current_players END AS "currentPlayers", coalesce(g.aliases, m.aliases) AS aliases, g.featured,
        ${normalizedTitle('g.name')} AS original, ${normalizedTitle('s.store_name')} AS official,
        ${normalizedTitle('m.korean_name')} AS curated
      FROM game_catalog g LEFT JOIN steam_kr_store_items s ON s.app_id=g.app_id
      LEFT JOIN steam_game_search_metadata m ON m.app_id=g.app_id
    ), ranked AS (
      SELECT *, CASE WHEN ($1 = '' AND featured) OR ("appId" < 0 AND $1 <> '' AND
        (original = $1 OR EXISTS (SELECT FROM unnest(aliases) a WHERE ${normalizedTitle('a')} = $1))) THEN -1
        WHEN $1 = '' OR starts_with(original,$1) OR starts_with(official,$1) OR starts_with(curated,$1)
        OR EXISTS (SELECT FROM unnest(aliases) a WHERE starts_with(${normalizedTitle('a')},$1)) THEN 0 ELSE 1 END AS "matchRank"
      FROM titles WHERE CASE WHEN $1='' THEN featured OR "reviewCount" > 0 OR "currentPlayers" IS NOT NULL
        ELSE strpos(original,$1)>0 OR strpos(official,$1)>0 OR strpos(curated,$1)>0
          OR EXISTS (SELECT FROM unnest(aliases) a WHERE strpos(${normalizedTitle('a')},$1)>0) END
    )
    SELECT "appId", name, "imageUrl", "officialUrl", "localizedName", "currentPlayers", "reviewCount", "matchRank" FROM ranked
    ${after ? `WHERE ("matchRank", -coalesce("reviewCount", -1), -coalesce("currentPlayers", -1), name IS NULL, coalesce(name, ''), "appId")
      > ($4::integer, -coalesce($5::integer, -1), -coalesce($6::integer, -1), $7::text IS NULL, coalesce($7::text, ''), $8::integer)` : ''}
    ORDER BY "matchRank", "reviewCount" DESC NULLS LAST, "currentPlayers" DESC NULLS LAST, name NULLS LAST, "appId"
    LIMIT $3`,
    [normalized, postgresSearchableWhitespace, limit, ...(after ? [after.matchRank, after.reviewCount, after.currentPlayers, after.name, after.appId] : [])],
  )
  return result.rows
}

export async function searchCatalogGamesWith(client: PoolClient, query: string, limit = 20): Promise<readonly CatalogGame[]> {
  return (await searchRows(client, query, limit)).map(catalogGameFromSearchRow)
}

export function normalizeCatalogSearchQuery(query: string): string {
  return query.trim().normalize('NFC').toLowerCase().replace(searchableWhitespace, '')
}

function catalogGameFromSearchRow(row: CatalogSearchRow): CatalogGame {
  return {
    appId: row.appId,
    imageUrl: row.imageUrl,
    ...(row.officialUrl ? { officialUrl: row.officialUrl } : {}),
    name: row.name,
    ...(row.reviewCount == null ? {} : { reviewCount: row.reviewCount }),
    ...(row.localizedName === null ? {} : { localizedName: row.localizedName }),
    ...(row.currentPlayers === null ? {} : { currentPlayers: row.currentPlayers }),
  }
}

export async function searchCatalogGames(query: string, after?: CatalogCursor) {
  const pageSize = 10
  const rows = await withPool(client => searchRows(client, query, pageSize + 1, after))
  const games = rows.slice(0, pageSize).map(catalogGameFromSearchRow)
  const last = rows[pageSize - 1]
  const nextCursor = rows.length > pageSize && last
    ? { matchRank: last.matchRank, reviewCount: last.reviewCount, currentPlayers: last.currentPlayers, appId: last.appId, name: last.name }
    : null
  return { games, nextCursor }
}

export async function catalogGameByAppId(appId: number): Promise<CatalogGame | undefined> {
  if (!isCatalogGameId(appId)) return undefined
  return withPool(async client => {
    const row = (await client.query<SteamGame & { officialUrl: string | null; localizedName: string | null }>(
      `SELECT g.app_id AS "appId", g.name, g.image_url AS "imageUrl", g.official_url AS "officialUrl", coalesce(s.store_name, m.korean_name) AS "localizedName"
       FROM game_catalog g LEFT JOIN steam_kr_store_items s ON s.app_id=g.app_id
       LEFT JOIN steam_game_search_metadata m ON m.app_id=g.app_id WHERE g.app_id=$1`, [canonicalGameId(appId)],
    )).rows[0]
    if (!row) return undefined
    const { localizedName, officialUrl, ...game } = row
    return { ...game, ...(officialUrl ? { officialUrl } : {}), ...(localizedName ? { localizedName } : {}) }
  })
}

async function readState(client: PoolClient, lock = false): Promise<SyncState> {
  const result = await client.query<SyncState>(`SELECT last_app_id AS "lastAppId", next_sync_at AS "nextSyncAt", next_sync_at::text AS "nextSyncAtKey" FROM steam_catalog_sync WHERE id = 1${lock ? ' FOR UPDATE' : ''}`)
  if (result.rowCount !== 1) throw new Error('Steam catalog sync state is unavailable.')
  return result.rows[0]!
}

function sameSnapshot(current: SyncState, snapshot: SyncState): boolean {
  return current.lastAppId === snapshot.lastAppId && current.nextSyncAtKey === snapshot.nextSyncAtKey
}

async function savePage(client: PoolClient, snapshot: SyncState, games: readonly SteamGame[]): Promise<Exclude<SteamSyncResult, 'idle'>> {
  await client.query('BEGIN')
  try {
    const current = await readState(client, true)
    if (!sameSnapshot(current, snapshot)) throw new Error('Steam catalog state changed during synchronization.')
    if (games.length === 0) {
      const done = await client.query(
        'UPDATE steam_catalog_sync SET last_app_id = NULL, last_success_at = now(), next_sync_at = now() + interval \'24 hours\' WHERE id = 1 AND last_app_id IS NOT DISTINCT FROM $1 AND next_sync_at::text IS NOT DISTINCT FROM $2',
        [snapshot.lastAppId, snapshot.nextSyncAtKey],
      )
      if (done.rowCount !== 1) throw new Error('Steam catalog cursor changed during synchronization.')
      await client.query('COMMIT')
      return 'complete'
    }
    const nextCursor = games[games.length - 1]!.appId
    if (snapshot.lastAppId !== null && nextCursor <= snapshot.lastAppId) throw new Error('Steam game page did not advance the cursor.')
    for (const game of games) {
      await client.query(
        'INSERT INTO steam_games (app_id, name, image_url, updated_at) VALUES ($1, $2, $3, now()) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name, image_url = EXCLUDED.image_url, updated_at = now()',
        [game.appId, game.name, game.imageUrl],
      )
    }
    const advanced = await client.query('UPDATE steam_catalog_sync SET last_app_id = $1 WHERE id = 1 AND last_app_id IS NOT DISTINCT FROM $2 AND next_sync_at::text IS NOT DISTINCT FROM $3', [nextCursor, snapshot.lastAppId, snapshot.nextSyncAtKey])
    if (advanced.rowCount !== 1) throw new Error('Steam catalog cursor changed during synchronization.')
    await client.query('COMMIT')
    return 'next'
  } catch (error: unknown) {
    await client.query('ROLLBACK')
    throw error
  }
}

export async function synchronizeSteamCatalogPage({ fetcher, signal, pageSize }: { readonly pageSize?: number; readonly fetcher?: typeof fetch; readonly signal?: AbortSignal } = {}): Promise<SteamSyncResult> {
  const apiKey = process.env.STEAM_API_KEY
  if (!apiKey) throw new Error('STEAM_API_KEY is required to synchronize games.')
  return withPool(async (client) => {
    const state = await readState(client)
    if (state.lastAppId === null && state.nextSyncAt && state.nextSyncAt > new Date()) return 'idle'
    const games = await requestSteamPage({ apiKey, fetcher, lastAppId: state.lastAppId ?? undefined, signal, pageSize })
    return savePage(client, state, games)
  })
}

export function millisecondsUntilSteamCatalogSync(nextSyncAt: Date | null, now = new Date()): number {
  if (!nextSyncAt) return 0
  return Math.max(0, nextSyncAt.getTime() - now.getTime())
}

export async function steamCatalogSyncDelay(): Promise<number> {
  return withPool(async (client) => millisecondsUntilSteamCatalogSync((await readState(client)).nextSyncAt))
}
