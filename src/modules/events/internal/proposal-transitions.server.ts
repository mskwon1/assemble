import type { PoolClient } from 'pg'
import { enqueueNotification } from '../../notifications/service.js'
import { enqueueScheduleReminders } from './reminders.server.js'
import { recordFinalPublicationIntent } from '../../discord-events/transitions.server.js'

export type ProposalResult = { readonly eventId: string; readonly phase: 'proposed' | 'final'; readonly recruitmentStatus: 'closed'; readonly proposalId: string; readonly startsAt: string; readonly endsAt: string; readonly deadlineAt: string }

type Proposal = { readonly id: string; readonly eventId: string; readonly startsAt: Date; readonly endsAt: Date; readonly deadlineAt: Date; readonly status: string }

export function proposalResult(proposal: Proposal, phase: 'proposed' | 'final'): ProposalResult {
  return { eventId: proposal.eventId, phase, recruitmentStatus: 'closed', proposalId: proposal.id, startsAt: proposal.startsAt.toISOString(), endsAt: proposal.endsAt.toISOString(), deadlineAt: proposal.deadlineAt.toISOString() }
}

async function cancelRequests(client: PoolClient, proposalId: string, reason: string): Promise<void> {
  await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code=$2,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
    WHERE kind='proposal-request.v1' AND semantic_key LIKE 'proposal:' || $1::text || ':%'
      AND state IN ('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')`, [proposalId, reason])
}

export async function cancelProposalNotifications(client: PoolClient, proposalId: string, reason: string): Promise<void> {
  await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code=$2,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
    WHERE kind IN ('proposal-request.v1','event-confirmed.v1','schedule-reminder.v1')
      AND semantic_key LIKE 'proposal:' || $1::text || ':%'
      AND state IN ('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')`, [proposalId, reason])
}

export async function finalizeProposalIfUnanimous(client: PoolClient, eventId: string): Promise<ProposalResult | undefined> {
  const selected = await client.query<Proposal>(`SELECT p.id,p.event_id AS "eventId",p.starts_at AS "startsAt",p.ends_at AS "endsAt",p.deadline_at AS "deadlineAt",p.status
    FROM events e JOIN event_schedule_proposals p ON p.id=e.current_proposal_id WHERE e.id=$1 AND e.phase='proposed' FOR UPDATE`, [eventId])
  const proposal = selected.rows[0]
  const now = new Date()
  if (!proposal || proposal.status !== 'pending' || proposal.deadlineAt <= now || proposal.startsAt <= now) return undefined
  const votes = await client.query<{ readonly participantCount: string; readonly agrees: string }>(`SELECT count(p.id) AS "participantCount",count(p.id) FILTER (WHERE r.answer='agree') AS agrees
    FROM event_participations p LEFT JOIN proposal_responses r ON r.proposal_id=$2 AND r.participation_id=p.id
    WHERE p.event_id=$1 AND p.left_at IS NULL`, [eventId, proposal.id])
  const counts = votes.rows[0]!
  if (Number(counts.participantCount) === 0 || Number(counts.participantCount) !== Number(counts.agrees)) return undefined
  const changed = await client.query(`UPDATE event_schedule_proposals SET status='final',resolved_at=now() WHERE id=$1 AND status='pending' RETURNING id`, [proposal.id])
  if (!changed.rowCount) return undefined
  await client.query("UPDATE events SET phase='final',recruitment_status='closed',updated_at=now() WHERE id=$1", [eventId])
  await recordFinalPublicationIntent(client, { eventId, proposalId: proposal.id })
  await cancelRequests(client, proposal.id, 'proposal_finalized')
  await enqueueScheduleReminders(client, { eventId, proposalId: proposal.id, now })
  const recipients = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL WHERE p.event_id=$1 AND p.left_at IS NULL`, [eventId])
  for (const recipient of recipients.rows) await enqueueNotification(client, { kind: 'event-confirmed.v1', payloadVersion: 1, payload: { eventId, proposalId: proposal.id, participationId: recipient.participationId }, semanticKey: `proposal:${proposal.id}:participation:${recipient.participationId}`, recipientKey: `member:${recipient.memberId}`, recipientMemberId: recipient.memberId, deliveryGeneration: recipient.generation, scheduledAt: new Date(), expiresAt: new Date(Math.min(proposal.startsAt.getTime(), Date.now() + 24 * 60 * 60 * 1000)) })
  return proposalResult(proposal, 'final')
}

export async function cancelProposalRequests(client: PoolClient, proposalId: string, reason: string): Promise<void> { await cancelRequests(client, proposalId, reason) }
