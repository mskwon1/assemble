import type { PoolClient } from 'pg'

export async function lockCatalogGame(client: PoolClient, appId: number): Promise<boolean> {
  const source = appId < 0 ? 'curated_games' : 'steam_games'
  const row = await client.query(`SELECT 1 FROM ${source} WHERE app_id=$1 FOR KEY SHARE`, [appId])
  return row.rowCount === 1
}
