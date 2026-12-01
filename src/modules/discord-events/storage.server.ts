import type { PoolClient } from 'pg'

export type LockedPublicationSettings = { readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly publicOrigin: string | null }

export async function lockPublicationSettingsForShare(client: PoolClient, workspaceId: number): Promise<LockedPublicationSettings | undefined> {
  const row = await client.query<LockedPublicationSettings>('SELECT s.enabled,s.revision,s.guild_id AS "guildId",s.public_origin AS "publicOrigin" FROM discord_event_publication_settings s JOIN guild_workspaces w ON w.id=s.id AND w.guild_id=s.guild_id WHERE s.id=$1 FOR SHARE OF s', [workspaceId])
  return row.rows[0]
}

export async function ensurePublicationSettings(client: PoolClient, workspaceId: number): Promise<void> {
  await client.query('INSERT INTO discord_event_publication_settings (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [workspaceId])
}
