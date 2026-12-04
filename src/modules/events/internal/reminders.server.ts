import type { PoolClient } from 'pg'
import { enqueueNotification } from '../../notifications/service.js'

const recoverableStates = "('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')"

export async function enqueueScheduleReminders(client: PoolClient, input: { readonly eventId: string; readonly proposalId: string; readonly now: Date; readonly participationIds?: readonly string[] }): Promise<void> {
  if (input.participationIds?.length === 0) return
  const rows = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number; readonly startsAt: Date }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation,s.starts_at AS "startsAt"
    FROM events e JOIN event_schedule_proposals s ON s.id=e.current_proposal_id JOIN event_participations p ON p.event_id=e.id AND p.left_at IS NULL JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL
    WHERE e.id=$1 AND e.phase='final' AND e.current_proposal_id=$2 AND s.event_id=e.id AND s.status='final' AND ($3::uuid[] IS NULL OR p.id = ANY($3::uuid[]))`, [input.eventId, input.proposalId, input.participationIds ?? null])
  for (const row of rows.rows) for (const offsetHours of [24, 1] as const) {
    const scheduledAt = new Date(row.startsAt.getTime() - offsetHours * 60 * 60 * 1000)
    if (scheduledAt <= input.now) continue
    await enqueueNotification(client, { kind: 'schedule-reminder.v1', payloadVersion: 1, payload: { eventId: input.eventId, proposalId: input.proposalId, participationId: row.participationId, offsetHours }, semanticKey: `proposal:${input.proposalId}:participation:${row.participationId}:reminder:${offsetHours}`, recipientKey: `member:${row.memberId}`, recipientMemberId: row.memberId, deliveryGeneration: row.generation, scheduledAt, expiresAt: row.startsAt })
  }
}

export async function cancelScheduleReminders(client: PoolClient, input: { readonly eventId: string; readonly reason: string } | { readonly participationId: string; readonly reason: string }): Promise<void> {
  const clauses = ["kind='schedule-reminder.v1'", `state IN ${recoverableStates}`]
  const values: unknown[] = [input.reason]
  if ('eventId' in input) { values.push(input.eventId); clauses.push(`payload::jsonb ->> 'eventId' = $${values.length}`) }
  else { values.push(input.participationId); clauses.push(`payload::jsonb ->> 'participationId' = $${values.length}`) }
  await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code=$1,lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE ${clauses.join(' AND ')}`, values)
}
