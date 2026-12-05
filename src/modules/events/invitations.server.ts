import { withEventRead } from './internal/command.server.js'
import type { PoolClient } from 'pg'
import { enqueueNotification } from '../notifications/service.js'
import { EventError, activeMember, existingCommand, lockedEvent, saveResult, stablePayload, withEventTransaction, type EventCommandContext } from './service.js'

const invitationLifetimeMilliseconds = 24 * 60 * 60 * 1000
const invitationKind = 'recruitment-invitation.v1'

export type RecruitmentInviteMember = {
  readonly memberId: string
  readonly displayName: string
}

export type RecruitmentInvitationState = 'pending' | 'paused' | 'delivered' | 'failed' | 'cancelled' | 'link'

export type RecruitmentInvitation = RecruitmentInviteMember & {
  readonly state: RecruitmentInvitationState
}

export type RecruitmentInviteList = {
  readonly candidates: readonly (RecruitmentInviteMember & { readonly subject: string; readonly profileImageUrl: string | null })[]
  readonly invitations: readonly RecruitmentInvitation[]
}

export type RecruitmentInviteResult = {
  readonly eventId: string
  readonly targetMemberId: string
}

type InvitationEligibility = 'available' | 'full' | 'unavailable'

function invitationState(state: string): RecruitmentInvitationState {
  if (state === 'scheduled' || state === 'leased' || state === 'retry_wait') return 'pending'
  if (state === 'paused_readiness' || state === 'paused_provider' || state === 'blocked_unsupported_kind') return 'paused'
  if (state === 'link') return 'link'
  if (state === 'delivered') return 'delivered'
  if (state === 'failed_terminal') return 'failed'
  return 'cancelled'
}

export async function assertHost(client: PoolClient, eventId: string, actorMemberId: string) {
  const event = await lockedEvent(client, eventId, actorMemberId)
  await activeMember(client, actorMemberId)
  if (event.hostMemberId !== actorMemberId) throw new EventError('Only the host can invite members.')
  return event
}

function invitationViews(rows: readonly { readonly memberId: string; readonly displayName: string; readonly state: string }[]): readonly RecruitmentInvitation[] {
  return rows.map((row) => ({ memberId: row.memberId, displayName: row.displayName, state: invitationState(row.state) }))
}

async function invitationEligibility(client: PoolClient, event: Awaited<ReturnType<typeof lockedEvent>>): Promise<InvitationEligibility> {
  if (event.recruitmentStatus !== 'open' || (event.phase !== 'uncoordinated' && event.phase !== 'final')) return 'unavailable'
  const count = await client.query<{ readonly count: string }>('SELECT count(*) FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [event.id])
  if (Number(count.rows[0]!.count) >= event.capacity) return 'full'
  if (event.phase === 'final') {
    const result = await client.query<{ readonly startsAt: Date }>("SELECT starts_at AS \"startsAt\" FROM event_schedule_proposals WHERE id=$1 AND event_id=$2 AND status='final'", [event.currentProposalId, event.id])
    if (result.rowCount !== 1 || result.rows[0]!.startsAt <= new Date()) return 'unavailable'
  }
  return 'available'
}

export async function assertRecruitmentCanInvite(client: PoolClient, event: Awaited<ReturnType<typeof lockedEvent>>): Promise<void> {
  const eligibility = await invitationEligibility(client, event)
  if (eligibility === 'full') throw new EventError('Event is full.')
  if (eligibility === 'unavailable') throw new EventError('Event is not accepting invitations.')
}

export async function listRecruitmentInvites(eventId: string, context: EventCommandContext): Promise<RecruitmentInviteList> {
  return withEventRead(context, async (client) => {
    const event = await assertHost(client, eventId, context.actorMemberId)
    const invitationRows = await client.query<{ readonly memberId: string; readonly displayName: string; readonly state: string }>(`SELECT m.id AS "memberId",m.display_name AS "displayName",n.state FROM notification_outbox n
      JOIN members m ON m.id=n.resolved_recipient_member_id
      WHERE n.kind=$2 AND n.semantic_key=$1
      UNION ALL SELECT g.invitation_id AS "memberId",g.display_name AS "displayName",'link' AS state
        FROM guild_recruitment_invites g WHERE g.event_id=$3
      ORDER BY "displayName","memberId"`, [`event:${event.id}`, invitationKind, event.id])
    if (await invitationEligibility(client, event) !== 'available') return { candidates: [], invitations: invitationViews(invitationRows.rows) }
    const candidateRows = await client.query<RecruitmentInviteList['candidates'][number]>(`SELECT m.id AS "memberId",m.display_name AS "displayName",m.discord_subject AS subject,m.profile_image_url AS "profileImageUrl" FROM members m
        JOIN discord_delivery_preferences d ON d.member_id=m.id AND d.consent_at IS NOT NULL
        WHERE m.workspace_id=(SELECT workspace_id FROM events WHERE id=$1) AND m.status='active' AND NOT EXISTS (SELECT 1 FROM event_participations p WHERE p.event_id=$1 AND p.member_id=m.id AND p.left_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM guild_recruitment_invites g WHERE g.event_id=$1 AND g.subject=m.discord_subject)
          AND NOT EXISTS (SELECT 1 FROM notification_outbox n WHERE n.kind=$3 AND n.semantic_key=$2 AND n.recipient_key='member:' || m.id::text)
        ORDER BY m.display_name,m.id`, [event.id, `event:${event.id}`, invitationKind])
    return { candidates: candidateRows.rows, invitations: invitationViews(invitationRows.rows) }
  })
}

export async function inviteRecruitmentMember(input: { readonly commandId: string; readonly eventId: string; readonly targetMemberId: string }, context: EventCommandContext): Promise<RecruitmentInviteResult> {
  return withEventTransaction(context, async (client) => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const payload = stablePayload({ eventId: input.eventId, targetMemberId: input.targetMemberId })
    if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can invite members.')
    const replay = await existingCommand<RecruitmentInviteResult>(client, context, input.commandId, 'recruitment-invite', payload)
    if (replay) return replay
    await assertRecruitmentCanInvite(client, event)
    const target = await client.query<{ readonly generation: number }>(`SELECT d.generation FROM members m
      JOIN discord_delivery_preferences d ON d.member_id=m.id AND d.consent_at IS NOT NULL
      WHERE m.id=$1 AND m.workspace_id=(SELECT workspace_id FROM events WHERE id=$2) AND m.status='active' AND NOT EXISTS (SELECT 1 FROM event_participations p WHERE p.event_id=$2 AND p.member_id=m.id AND p.left_at IS NULL)
      FOR NO KEY UPDATE OF m,d`, [input.targetMemberId, event.id])
    if (target.rowCount !== 1) throw new EventError('Invitation target is unavailable.')
    const linked = await client.query('SELECT 1 FROM guild_recruitment_invites g JOIN members m ON m.discord_subject=g.subject WHERE g.event_id=$1 AND m.id=$2', [event.id, input.targetMemberId])
    if (linked.rowCount) throw new EventError('Invitation was already sent.')
    if (event.recruitmentMode === 'invite') {
      await client.query('INSERT INTO event_recruitment_invitations (event_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [event.id, input.targetMemberId])
    }
    const result = { eventId: event.id, targetMemberId: input.targetMemberId }
    await enqueueNotification(client, { kind: invitationKind, payloadVersion: 1, payload: { eventId: event.id, hostMemberId: context.actorMemberId, targetMemberId: input.targetMemberId }, semanticKey: `event:${event.id}`, recipientKey: `member:${input.targetMemberId}`, recipientMemberId: input.targetMemberId, deliveryGeneration: target.rows[0]!.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + invitationLifetimeMilliseconds) })
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}
