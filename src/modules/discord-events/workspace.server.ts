import type { PoolClient } from 'pg'
import { EventError } from '../events/internal/command.server.js'

export type PublicationWorkspace = { readonly id: number; readonly guildId: string | null; readonly channelId: string | null }

export async function adminWorkspace(client: PoolClient, memberId: string): Promise<PublicationWorkspace> {
  const result = await client.query<PublicationWorkspace>(`SELECT w.id,w.guild_id AS "guildId",w.channel_id AS "channelId"
    FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id
    WHERE m.id=$1 AND m.status='active' AND m.role='admin' FOR SHARE OF w,m`, [memberId])
  const workspace = result.rows[0]
  if (!workspace) throw new EventError('An active administrator is required.')
  return workspace
}
