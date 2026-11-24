import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { readCommunityTags, type InterestGame } from './interests.js'

type InterestGameRow = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly interestCount: string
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
  if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) throw new Error('A valid Steam app ID is required.')
  return value
}

function fromRow(row: InterestGameRow): InterestGame {
  return {
    appId: row.appId,
    imageUrl: row.imageUrl,
    interestCount: Number(row.interestCount),
    interested: row.interested,
    ...(row.localizedName ? { localizedName: row.localizedName } : {}),
    name: row.name,
    tags: readCommunityTags(row.tags),
  }
}

const gameProjection = `
  SELECT games.app_id AS "appId", games.name, games.image_url AS "imageUrl",
    metadata.korean_name AS "localizedName", games.community_tags AS tags,
    (SELECT count(*) FROM game_interests interests JOIN members interested_members ON interested_members.id = interests.member_id AND interested_members.status = 'active' WHERE interests.app_id = games.app_id) AS "interestCount",
    EXISTS (SELECT 1 FROM game_interests own_interest WHERE own_interest.app_id = games.app_id AND own_interest.member_id = $1) AS interested
  FROM steam_games games
  LEFT JOIN steam_game_search_metadata metadata ON metadata.app_id = games.app_id`

export async function interestGame(memberId: string, steamAppId: number): Promise<InterestGame | undefined> {
  return withPool(async (client) => {
    const result = await client.query<InterestGameRow>(`${gameProjection} WHERE games.app_id = $2`, [memberId, appId(steamAppId)])
    return result.rows[0] ? fromRow(result.rows[0]) : undefined
  })
}

export async function listInterestGames(memberId: string): Promise<readonly InterestGame[]> {
  return withPool(async (client) => {
    const result = await client.query<InterestGameRow>(`WITH active_interests AS (
      SELECT interests.app_id, count(*) AS "interestCount"
      FROM game_interests interests
      JOIN members interested_members ON interested_members.id = interests.member_id AND interested_members.status = 'active'
      GROUP BY interests.app_id
    )
    SELECT games.app_id AS "appId", games.name, games.image_url AS "imageUrl",
      metadata.korean_name AS "localizedName", games.community_tags AS tags,
      active_interests."interestCount",
      EXISTS (SELECT 1 FROM game_interests own_interest WHERE own_interest.app_id = games.app_id AND own_interest.member_id = $1) AS interested
    FROM active_interests
    JOIN steam_games games ON games.app_id = active_interests.app_id
    LEFT JOIN steam_game_search_metadata metadata ON metadata.app_id = games.app_id
    ORDER BY active_interests."interestCount" DESC, games.name NULLS LAST, games.app_id`, [memberId])
    return result.rows.map(fromRow)
  })
}

export async function setInterest(memberId: string, steamAppId: number, interested: boolean): Promise<InterestGame> {
  return withPool(async (client) => {
    const id = appId(steamAppId)
    await client.query('BEGIN')
    try {
      const game = await client.query('SELECT 1 FROM steam_games WHERE app_id = $1 FOR KEY SHARE', [id])
      if (game.rowCount !== 1) throw new Error('Steam game is unavailable.')
      if (interested) await client.query('INSERT INTO game_interests (member_id, app_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [memberId, id])
      else await client.query('DELETE FROM game_interests WHERE member_id = $1 AND app_id = $2', [memberId, id])
      const result = await client.query<InterestGameRow>(`${gameProjection} WHERE games.app_id = $2`, [memberId, id])
      await client.query('COMMIT')
      return fromRow(result.rows[0]!)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}
