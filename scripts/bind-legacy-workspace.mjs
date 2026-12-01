import { Pool } from 'pg'

const [guildId, channelId, name = guildId] = process.argv.slice(2)
if (![guildId, channelId].every(value => /^\d{17,20}$/.test(value ?? '')) || !process.env.DATABASE_URL) {
  throw new Error('Usage: node --env-file=<migration-env> scripts/bind-legacy-workspace.mjs <guild-id> <channel-id> [name]')
}
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
const client = await db.connect()
try {
  await client.query('BEGIN')
  const first = await client.query('SELECT guild_id, channel_id FROM guild_workspaces WHERE id=1 FOR UPDATE')
  if (first.rowCount !== 1) throw new Error('Legacy workspace is missing')
  const evidence = await client.query(`SELECT guild_id,channel_id FROM guild_workspaces WHERE id=1
    UNION SELECT guild_id,channel_id FROM discord_channel_status_settings WHERE id=1
    UNION SELECT guild_id,NULL FROM discord_event_publication_settings WHERE id=1
    UNION SELECT b.guild_id,b.channel_id FROM discord_channel_status_bindings b JOIN events e ON e.id=b.event_id WHERE e.workspace_id=1
    UNION SELECT b.guild_id,NULL FROM discord_event_bindings b JOIN events e ON e.id=b.event_id WHERE e.workspace_id=1
    UNION SELECT g.guild_id,NULL FROM guild_recruitment_invites g JOIN events e ON e.id=g.event_id WHERE e.workspace_id=1
    UNION SELECT i.guild_id,i.channel_id FROM discord_interaction_inbox i JOIN members m ON m.id=i.actor_member_id
      WHERE m.workspace_id=1 AND i.guild_id IS NOT NULL`)
  if (evidence.rows.some(row => row.guild_id && row.guild_id !== guildId || row.channel_id && row.channel_id !== channelId)) {
    throw new Error('Stored Discord scope differs from the supplied legacy guild or channel')
  }
  await client.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2,name=$3 WHERE id=1 AND guild_id IS NULL', [guildId, channelId, name])
  await client.query('COMMIT')
  console.log('Legacy workspace 1 verified and bound')
} catch (error) {
  await client.query('ROLLBACK')
  throw error
} finally {
  client.release()
  await db.end()
}
