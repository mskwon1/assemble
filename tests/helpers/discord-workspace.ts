import { Pool } from 'pg'
import { databaseUrlFromEnvironment } from '../../src/db/database-url.js'
import type { InteractionConfiguration } from '../../src/modules/discord/interactions.server.js'

export type GuildFixtureConfiguration = InteractionConfiguration & { readonly guildId: string; readonly commandChannelId: string }

export async function bindTestDiscordWorkspace(config: GuildFixtureConfiguration): Promise<() => Promise<void>> {
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'test' }) })
  const previous = await pool.query<{ guild_id: string | null; channel_id: string | null }>('SELECT guild_id,channel_id FROM guild_workspaces WHERE id=1')
  await pool.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2 WHERE id=1', [config.guildId, config.commandChannelId])
  return async () => {
    try { await pool.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2 WHERE id=1', [previous.rows[0]!.guild_id, previous.rows[0]!.channel_id]) }
    finally { await pool.end() }
  }
}
