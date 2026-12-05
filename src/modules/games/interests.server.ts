import { lockCatalogGame } from './catalog-lock.server.js'
import { canonicalGameId, isCatalogGameId } from './catalog-id.js'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { readCommunityTags, type InterestGame, type InterestMember } from './interests.js'

type InterestGameRow = {
  readonly appId: number
  readonly officialUrl: string | null
  readonly imageUrl: string | null
  readonly interestedMembers: readonly InterestMember[]
  readonly interested: boolean
  readonly localizedName: string | null
  readonly name: string | null
  readonly tags: unknown
}

function pool(): Pool {
  return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
}

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const connection = pool()
  const client = await connection.connect()
  try { return await operation(client) } finally { client.release(); await connection.end() }
}

function appId(value: number): number {
  if (!isCatalogGameId(value)) throw new Error('A valid game ID is required.')
  return canonicalGameId(value)
}

function fromRow(row: InterestGameRow): InterestGame {
  return {
    appId: row.appId,
    imageUrl: row.imageUrl,
    ...(row.officialUrl ? { officialUrl: row.officialUrl } : {}),
    interestCount: row.interestedMembers.length,
    interestedMembers: row.interestedMembers,
    interested: row.interested,
    ...(row.localizedName ? { localizedName: row.localizedName } : {}),
    name: row.name,
    tags: readCommunityTags(row.tags),
  }
}

async function queryInterestGames(client: PoolClient, viewerId: string, gameId?: number): Promise<InterestGame[]> {
  const singleGame = gameId !== undefined
  const result = await client.query<InterestGameRow>(`WITH active_interests AS (
    SELECT i.app_id, bool_or(i.member_id = $1) AS interested,
      jsonb_agg(jsonb_build_object('displayName', m.display_name, 'profileImageUrl', m.profile_image_url)
                ORDER BY m.display_name, m.id) AS profiles
    FROM game_interests AS i
    JOIN members AS m ON m.id = i.member_id AND m.status = 'active'
    JOIN members AS viewer ON viewer.id = $1 AND viewer.workspace_id = m.workspace_id AND viewer.status = 'active'
    ${singleGame ? 'WHERE i.app_id = $2' : ''}
    GROUP BY i.app_id
  )
  SELECT g.app_id AS "appId", g.name, g.image_url AS "imageUrl", g.official_url AS "officialUrl",
    coalesce(store.store_name, metadata.korean_name) AS "localizedName", g.community_tags AS tags,
    coalesce(a.profiles, '[]'::jsonb) AS "interestedMembers", coalesce(a.interested, false) AS interested
  FROM game_catalog AS g
  ${singleGame ? 'LEFT JOIN' : 'JOIN'} active_interests AS a ON a.app_id = g.app_id
  LEFT JOIN steam_kr_store_items store ON store.app_id = g.app_id
  LEFT JOIN steam_game_search_metadata AS metadata ON metadata.app_id = g.app_id
  ${singleGame ? 'WHERE g.app_id = $2' : 'ORDER BY jsonb_array_length(a.profiles) DESC, g.name NULLS LAST, g.app_id'}`,
  singleGame ? [viewerId, gameId] : [viewerId])
  return result.rows.map(fromRow)
}

export async function interestGame(memberId: string, gameAppId: number): Promise<InterestGame | undefined> {
  return withPool(async (client) => (await queryInterestGames(client, memberId, appId(gameAppId)))[0])
}

export async function listInterestGames(memberId: string): Promise<readonly InterestGame[]> {
  return withPool((client) => queryInterestGames(client, memberId))
}

export async function setInterest(memberId: string, gameAppId: number, interested: boolean): Promise<InterestGame> {
  return withPool(async (client) => {
    const id = appId(gameAppId)
    await client.query('BEGIN')
    try {
      if (!(await lockCatalogGame(client, id))) throw new Error('Game is unavailable.')
      if (interested) await client.query('INSERT INTO game_interests (member_id, app_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [memberId, id])
      else await client.query('DELETE FROM game_interests WHERE member_id = $1 AND app_id = $2', [memberId, id])
      const [updated] = await queryInterestGames(client, memberId, id)
      await client.query('COMMIT')
      return updated!
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}
