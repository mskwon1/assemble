import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { requestSteamPage, type SteamGame } from './steam.js'

export type CatalogGame = SteamGame & {
  readonly localizedName?: string
  readonly currentPlayers?: number
}

type CatalogSearchRow = SteamGame & {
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

export async function searchCatalogGamesWith(client: PoolClient, query: string, limit = 20): Promise<readonly CatalogGame[]> {
  const normalized = normalizeCatalogSearchQuery(query)
  const result = await client.query<CatalogSearchRow>(
    `WITH candidates AS (
      SELECT
        games.app_id AS "appId",
        games.name,
        games.image_url AS "imageUrl",
        metadata.korean_name AS "localizedName",
        CASE
          WHEN metadata.current_players IS NOT NULL
            AND metadata.popularity_checked_at BETWEEN now() - interval '6 hours' AND now()
          THEN metadata.current_players
        END AS "currentPlayers"
      FROM steam_games AS games
      LEFT JOIN steam_game_search_metadata AS metadata ON metadata.app_id = games.app_id
      WHERE $1 = '' OR (
        -- ASCII titles are already NFC. Avoid normalizing them on every autocomplete call.
        strpos(translate(lower(CASE
          WHEN octet_length(games.name) = length(games.name) THEN games.name
          ELSE normalize(games.name, NFC)
        END), $2, ''), $1) > 0
        OR strpos(translate(lower(normalize(metadata.korean_name, NFC)), $2, ''), $1) > 0
        OR (metadata.aliases IS NOT NULL AND EXISTS (
          SELECT 1
          FROM unnest(metadata.aliases) AS alias(value)
          WHERE strpos(translate(lower(normalize(alias.value, NFC)), $2, ''), $1) > 0
        ))
      )
    )
    SELECT *
    FROM candidates
    WHERE $1 <> '' OR "currentPlayers" IS NOT NULL
    ORDER BY "currentPlayers" DESC NULLS LAST, name NULLS LAST, "appId"
    LIMIT $3`,
    [normalized, postgresSearchableWhitespace, limit],
  )
  return result.rows.map(catalogGameFromSearchRow)
}

export function normalizeCatalogSearchQuery(query: string): string {
  return query.trim().normalize('NFC').toLowerCase().replace(searchableWhitespace, '')
}

function catalogGameFromSearchRow(row: CatalogSearchRow): CatalogGame {
  return {
    appId: row.appId,
    imageUrl: row.imageUrl,
    name: row.name,
    ...(row.localizedName === null ? {} : { localizedName: row.localizedName }),
    ...(row.currentPlayers === null ? {} : { currentPlayers: row.currentPlayers }),
  }
}

export async function searchCatalogGames(query: string): Promise<readonly CatalogGame[]> {
  return withPool((client) => searchCatalogGamesWith(client, query, 5))
}

export async function catalogGameByAppId(appId: number): Promise<CatalogGame | undefined> {
  if (!Number.isSafeInteger(appId) || appId <= 0) return undefined
  return withPool(async (client) => (await client.query<CatalogGame>(
    'SELECT app_id AS "appId", name, image_url AS "imageUrl" FROM steam_games WHERE app_id = $1',
    [appId],
  )).rows[0])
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
