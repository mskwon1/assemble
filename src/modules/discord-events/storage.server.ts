import type { PoolClient } from 'pg'

export type LockedPublicationSettings = { readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly publicOrigin: string | null }

export async function lockPublicationSettingsForShare(client: PoolClient): Promise<LockedPublicationSettings | undefined> {
  const row = await client.query<LockedPublicationSettings>('SELECT enabled,revision,guild_id AS "guildId",public_origin AS "publicOrigin" FROM discord_event_publication_settings WHERE id=1 FOR SHARE')
  return row.rows[0]
}

export async function ensurePublicationSettings(client: PoolClient): Promise<void> {
  await client.query('INSERT INTO discord_event_publication_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING')
}
