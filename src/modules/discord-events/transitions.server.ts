import { randomUUID } from 'node:crypto'
import { recruitmentParticipantSubjects } from '../discord/recruitment-snapshot.server.js'
import type { PoolClient } from 'pg'
import { lockPublicationSettingsForShare } from './storage.server.js'

type FinalProposal = { readonly eventId: string; readonly proposalId: string; readonly workspaceId: number; readonly gameName: string | null; readonly description: string | null; readonly startsAt: Date; readonly endsAt: Date }

function payload(row: FinalProposal, origin: string, marker: string, participantSubjects: readonly string[]): string {
  return JSON.stringify({ gameName: row.gameName ?? 'Steam 게임', ...(row.description ? { recruitmentDescription: row.description } : {}), participantSubjects, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), location: `${origin}/parties/${row.eventId}`, marker })
}

export async function recordFinalPublicationIntent(client: PoolClient, input: { readonly eventId: string; readonly proposalId: string }): Promise<void> {
  const proposal = await client.query<FinalProposal>(`SELECT e.id AS "eventId",e.workspace_id AS "workspaceId",p.id AS "proposalId",g.name AS "gameName",e.description,p.starts_at AS "startsAt",p.ends_at AS "endsAt"
    FROM events e JOIN event_schedule_proposals p ON p.id=e.current_proposal_id JOIN game_catalog g ON g.app_id=e.game_app_id
    WHERE e.id=$1 AND p.id=$2 AND e.phase='final' AND p.status='final' FOR KEY SHARE OF e,p`, [input.eventId, input.proposalId])
  const row = proposal.rows[0]
  if (!row || row.startsAt <= new Date()) return
  const settings = await lockPublicationSettingsForShare(client, row.workspaceId)
  if (!settings?.enabled || !settings.guildId || !settings.publicOrigin) return
  const existing = await client.query<{ readonly id: string; readonly desiredState: string }>('SELECT id,desired_state AS "desiredState" FROM discord_event_bindings WHERE event_id=$1 AND proposal_id=$2 AND guild_id=$3 FOR UPDATE', [row.eventId, row.proposalId, settings.guildId])
  if (existing.rowCount) return
  const participantSubjects = await recruitmentParticipantSubjects(client, row.eventId)
  const marker = randomUUID()
  const created = await client.query<{ readonly id: string }>(`INSERT INTO discord_event_bindings (event_id,proposal_id,guild_id,settings_revision,marker,desired_payload)
    VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [row.eventId, row.proposalId, settings.guildId, settings.revision, marker, payload(row, settings.publicOrigin, marker, participantSubjects)])
  await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key)
    VALUES ($1,1,'create','create') ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [created.rows[0]!.id])
}

export async function recordPublicationCleanupIntent(client: PoolClient, input: { readonly eventId: string; readonly reason: string }): Promise<void> {
  const event = await client.query<{ workspaceId: number }>('SELECT workspace_id AS "workspaceId" FROM events WHERE id=$1', [input.eventId])
  if (!event.rows[0]) return
  await lockPublicationSettingsForShare(client, event.rows[0].workspaceId)
  const bindings = await client.query<{ readonly id: string; readonly desiredRevision: number; readonly providerEventId: string | null }>(`SELECT id,desired_revision AS "desiredRevision",provider_event_id AS "providerEventId"
    FROM discord_event_bindings WHERE event_id=$1 AND desired_state='scheduled' FOR UPDATE`, [input.eventId])
  for (const binding of bindings.rows) {
    const revision = binding.desiredRevision + 1
    await client.query("UPDATE discord_event_bindings SET desired_state='absent',desired_revision=$2,sync_state='pending',error_code=$3,updated_at=now() WHERE id=$1", [binding.id, revision, input.reason])
    await client.query(`UPDATE discord_event_sync_jobs SET state='obsolete',updated_at=now() WHERE binding_id=$1 AND state IN ('pending','retry','leased','blocked') AND operation <> 'cleanup'`, [binding.id])
    await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
      VALUES ($1,$2,'cleanup',$3,$4) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [binding.id, revision, `cleanup:${binding.providerEventId ?? 'unknown'}`, binding.providerEventId])
  }
}
