import { Client } from 'pg'
import { databaseUrlFromEnvironment } from '../../src/db/database-url.js'

export async function bindTestWorkspace(guildId: string): Promise<() => Promise<void>> {
  const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
  const client = new Client({ connectionString })
  await client.connect()
  let original: { guild_id: string | null; channel_id: string | null }
  try {
    original = (await client.query<{ guild_id: string | null; channel_id: string | null }>('SELECT guild_id,channel_id FROM guild_workspaces WHERE id=1')).rows[0]!
    await client.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2 WHERE id=1', [guildId, '600000000000000119'])
  } finally { await client.end() }
  return async () => {
    const restore = new Client({ connectionString })
    await restore.connect()
    try { await restore.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2 WHERE id=1', [original.guild_id, original.channel_id]) }
    finally { await restore.end() }
  }
}
