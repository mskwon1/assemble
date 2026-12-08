import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { commonAvailabilityWindows, parseOffsetIso, type AvailabilityRange } from './availability.js'
import { enqueueAvailability, lockedEvent } from './service.js'
import { EventError, activeMember, existingCommand, saveResult, stablePayload, withEventTransaction, type EventCommandContext } from './internal/command.server.js'
import { cancelProposalNotifications, cancelProposalRequests, finalizeProposalIfUnanimous, proposalResult, type ProposalResult } from './internal/proposal-transitions.server.js'
import { enqueueNotification } from '../notifications/service.js'
import { recordPublicationCleanupIntent } from '../discord-events/transitions.server.js'

const slot = 30 * 60 * 1000
const day = 24 * 60 * 60 * 1000
export type ProposalCommandResult = ProposalResult | { readonly eventId: string; readonly phase: 'availability'; readonly recruitmentStatus: 'closed'; readonly roundId: string; readonly deadlineAt: string }
export type ProposalInput = { readonly commandId: string; readonly eventId: string; readonly roundId: string; readonly startAt: string }
export type ProposalAnswerInput = { readonly commandId: string; readonly eventId: string; readonly proposalId: string; readonly participationId: string; readonly answer: 'agree' | 'reject'; readonly expectedDeliveryGeneration?: number }
export class ProposalResponseExpiredError extends EventError {}
export type RescheduleEventInput = { readonly commandId: string; readonly eventId: string; readonly proposalId: string; readonly startAt: string }
type Proposal = { readonly id: string; readonly eventId: string; readonly sourceRoundId: string; readonly startsAt: Date; readonly endsAt: Date; readonly deadlineAt: Date; readonly status: string }
type RangeRow = { readonly participationId: string; readonly startAt: Date; readonly endAt: Date }

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function read<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const value = pool(); const client = await value.connect(); try { await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ'); const result = await operation(client); await client.query('COMMIT'); return result } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error } finally { client.release(); await value.end() } }
function iso(value: string): Date { try { return parseOffsetIso(value) } catch { throw new EventError('Proposal time is invalid.') } }
function result(proposal: Proposal, phase: 'proposed' | 'final'): ProposalCommandResult { return proposalResult(proposal, phase) }

async function currentParticipants(client: PoolClient, eventId: string): Promise<readonly string[]> { return (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND left_at IS NULL ORDER BY id', [eventId])).rows.map((row) => row.id) }
async function submittedWindows(client: PoolClient, eventId: string, roundId: string, durationMinutes: number): Promise<{ readonly complete: boolean; readonly windows: readonly AvailabilityRange[] }> {
  const people = await currentParticipants(client, eventId)
  const submitted = await client.query<{ readonly participationId: string }>(`SELECT a.participation_id AS "participationId" FROM availability_responses a JOIN event_participations p ON p.id=a.participation_id AND p.event_id=$1 AND p.left_at IS NULL WHERE a.round_id=$2 AND a.submitted_at IS NOT NULL`, [eventId, roundId])
  if (!people.length || submitted.rows.length !== people.length || submitted.rows.some((row) => !people.includes(row.participationId))) return { complete: false, windows: [] }
  const ranges = await client.query<RangeRow>(`SELECT a.participation_id AS "participationId",r.starts_at AS "startAt",r.ends_at AS "endAt" FROM availability_responses a JOIN availability_ranges r ON r.response_id=a.id AND r.kind='submitted' WHERE a.round_id=$1`, [roundId])
  return { complete: true, windows: commonAvailabilityWindows({ ranges: ranges.rows, participationIds: people, durationMinutes }) }
}
async function enqueueProposalRequests(client: PoolClient, proposal: Proposal): Promise<void> {
  const people = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL WHERE p.event_id=$1 AND p.left_at IS NULL AND p.id <> (SELECT proposer_participation_id FROM event_schedule_proposals WHERE id=$2)`, [proposal.eventId, proposal.id])
  for (const person of people.rows) await enqueueNotification(client, { kind: 'proposal-request.v1', payloadVersion: 1, payload: { eventId: proposal.eventId, proposalId: proposal.id, participationId: person.participationId }, semanticKey: `proposal:${proposal.id}:participation:${person.participationId}`, recipientKey: `member:${person.memberId}`, recipientMemberId: person.memberId, deliveryGeneration: person.generation, scheduledAt: new Date(), expiresAt: proposal.deadlineAt })
}

export async function proposeSchedule(input: ProposalInput, context: EventCommandContext): Promise<ProposalCommandResult> { return withEventTransaction(context, async (client) => {
  await activeMember(client, context.actorMemberId); const event = await lockedEvent(client, input.eventId, context.actorMemberId); const start = iso(input.startAt)
  const replay = await existingCommand<ProposalCommandResult>(client, context, input.commandId, 'proposal-create', stablePayload({ eventId: input.eventId, roundId: input.roundId, startAt: start.toISOString() })); if (replay) return replay
  if (event.hostMemberId !== context.actorMemberId || event.phase !== 'availability' || event.currentRoundId !== input.roundId) throw new EventError('Proposal is unavailable.')
  const host = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.id, context.actorMemberId]); if (!host.rowCount || start <= new Date() || start.getTime() % slot !== 0) throw new EventError('Proposal time is invalid.')
  const state = await submittedWindows(client, event.id, input.roundId, event.durationMinutes); const ends = new Date(start.getTime() + event.durationMinutes * 60_000)
  if (!state.complete || !state.windows.some((window) => new Date(window.startAt) <= start && new Date(window.endAt) >= ends)) throw new EventError('Proposal time is unavailable.')
  const deadlineAt = new Date(Math.min(Date.now() + day, start.getTime()))
  const created = await client.query<Proposal>(`INSERT INTO event_schedule_proposals (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,event_id AS "eventId",source_round_id AS "sourceRoundId",starts_at AS "startsAt",ends_at AS "endsAt",deadline_at AS "deadlineAt",status`, [event.id, input.roundId, host.rows[0]!.id, start, ends, deadlineAt])
  const proposal = created.rows[0]!; await client.query('INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,\'agree\')', [proposal.id, host.rows[0]!.id]); await client.query('UPDATE availability_rounds SET closed_at=now() WHERE id=$1', [input.roundId]); await client.query("UPDATE events SET phase='proposed',recruitment_status='closed',current_proposal_id=$2,updated_at=now() WHERE id=$1", [event.id, proposal.id]); await enqueueProposalRequests(client, proposal)
  const final = await finalizeProposalIfUnanimous(client, event.id); const value = final ?? result(proposal, 'proposed'); await saveResult(client, context.actorMemberId, input.commandId, value); return value
}) }

export async function rescheduleEvent(input: RescheduleEventInput, context: EventCommandContext): Promise<ProposalCommandResult> { return withEventTransaction(context, async (client) => {
  const event = await lockedEvent(client, input.eventId, context.actorMemberId)
  await activeMember(client, context.actorMemberId)
  let start: Date
  try { start = parseOffsetIso(input.startAt) } catch { throw new EventError('Reschedule time is invalid.') }
  const replay = await existingCommand<ProposalCommandResult>(client, context, input.commandId, 'event-reschedule', stablePayload({ eventId: input.eventId, proposalId: input.proposalId, startAt: start.toISOString() }))
  if (replay) return replay
  const oldRow = await client.query<Proposal>(`SELECT id,event_id AS "eventId",source_round_id AS "sourceRoundId",starts_at AS "startsAt",ends_at AS "endsAt",deadline_at AS "deadlineAt",status
    FROM event_schedule_proposals WHERE id=$1 FOR UPDATE`, [input.proposalId])
  const old = oldRow.rows[0]
  const period = await client.query<{ readonly startsAt: Date; readonly endsAt: Date }>('SELECT period_starts_at AS "startsAt",period_ends_at AS "endsAt" FROM events WHERE id=$1', [event.id])
  const ends = new Date(start.getTime() + event.durationMinutes * 60_000)
  const now = new Date()
  if (event.hostMemberId !== context.actorMemberId) throw new EventError('Proposal is unavailable.')
  if (!old || old.eventId !== event.id || event.phase !== 'final' || event.currentProposalId !== input.proposalId || old.status !== 'final') throw new EventError('Final schedule is no longer current.')
  if (start <= now || start.getTime() % slot !== 0 || start.getTime() === old.startsAt.getTime() || start < period.rows[0]!.startsAt || ends > period.rows[0]!.endsAt) throw new EventError('Reschedule time is invalid.')
  const host = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.id, context.actorMemberId])
  if (!host.rowCount) throw new EventError('Proposal is unavailable.')
  const deadlineAt = new Date(Math.min(now.getTime() + day, start.getTime()))
  await recordPublicationCleanupIntent(client, { eventId: event.id, reason: 'event_rescheduled' })
  await cancelProposalNotifications(client, old.id, 'event_rescheduled')
  const created = await client.query<Proposal>(`INSERT INTO event_schedule_proposals (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,event_id AS "eventId",source_round_id AS "sourceRoundId",starts_at AS "startsAt",ends_at AS "endsAt",deadline_at AS "deadlineAt",status`, [event.id, old.sourceRoundId, host.rows[0]!.id, start, ends, deadlineAt])
  const proposal = created.rows[0]!
  await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [proposal.id, host.rows[0]!.id])
  await client.query("UPDATE events SET phase='proposed',recruitment_status='closed',current_proposal_id=$2,updated_at=now() WHERE id=$1", [event.id, proposal.id])
  await enqueueProposalRequests(client, proposal)
  const final = await finalizeProposalIfUnanimous(client, event.id)
  const value = final ?? result(proposal, 'proposed')
  await saveResult(client, context.actorMemberId, input.commandId, value)
  return value
}) }

async function reopen(client: PoolClient, proposal: Proposal): Promise<ProposalCommandResult> {
  const deadline = new Date(Date.now() + day); const round = await client.query<{ readonly id: string }>('INSERT INTO availability_rounds (event_id,deadline_at) VALUES ($1,$2) RETURNING id', [proposal.eventId, deadline]); const roundId = round.rows[0]!.id
  const oldDrafts = await client.query<RangeRow>(`SELECT a.participation_id AS "participationId",r.starts_at AS "startAt",r.ends_at AS "endAt" FROM availability_responses a JOIN availability_ranges r ON r.response_id=a.id AND r.kind='draft' JOIN event_participations p ON p.id=a.participation_id AND p.left_at IS NULL WHERE a.round_id=$1`, [proposal.sourceRoundId])
  for (const personId of await currentParticipants(client, proposal.eventId)) { const response = await client.query<{ readonly id: string }>('INSERT INTO availability_responses (round_id,participation_id) VALUES ($1,$2) RETURNING id', [roundId, personId]); for (const range of oldDrafts.rows.filter((row) => row.participationId === personId)) await client.query("INSERT INTO availability_ranges (response_id,kind,starts_at,ends_at) VALUES ($1,'draft',$2,$3)", [response.rows[0]!.id, range.startAt, range.endAt]) }
  await client.query("UPDATE event_schedule_proposals SET status='rejected',resolved_at=now() WHERE id=$1 AND status='pending'", [proposal.id]); await cancelProposalRequests(client, proposal.id, 'proposal_rejected'); await client.query("UPDATE events SET phase='availability',current_round_id=$2,current_proposal_id=NULL,updated_at=now() WHERE id=$1", [proposal.eventId, roundId]); await enqueueAvailability(client, roundId, deadline)
  return { eventId: proposal.eventId, phase: 'availability', recruitmentStatus: 'closed', roundId, deadlineAt: deadline.toISOString() }
}

export async function answerProposal(input: ProposalAnswerInput, context: EventCommandContext): Promise<ProposalCommandResult> { return withEventTransaction(context, async (client) => {
  await activeMember(client, context.actorMemberId); const event = await lockedEvent(client, input.eventId, context.actorMemberId)
  if (input.expectedDeliveryGeneration !== undefined) {
    const preference = await client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id=$1 AND consent_at IS NOT NULL FOR SHARE', [context.actorMemberId])
    if (preference.rows[0]?.generation !== input.expectedDeliveryGeneration) throw new EventError('Proposal is no longer current.')
  }
  const replay = await existingCommand<ProposalCommandResult>(client, context, input.commandId, 'proposal-answer', stablePayload({ answer: input.answer, eventId: input.eventId, participationId: input.participationId, proposalId: input.proposalId, ...(input.expectedDeliveryGeneration === undefined ? {} : { expectedDeliveryGeneration: input.expectedDeliveryGeneration }) })); if (replay) return replay
  const proposalRow = await client.query<Proposal>(`SELECT id,event_id AS "eventId",source_round_id AS "sourceRoundId",starts_at AS "startsAt",ends_at AS "endsAt",deadline_at AS "deadlineAt",status FROM event_schedule_proposals WHERE id=$1 FOR UPDATE`, [input.proposalId]); const proposal = proposalRow.rows[0]
  const own = await client.query('SELECT 1 FROM event_participations WHERE id=$1 AND event_id=$2 AND member_id=$3 AND left_at IS NULL', [input.participationId, input.eventId, context.actorMemberId])
  if (!proposal || proposal.eventId !== event.id || event.phase !== 'proposed' || event.currentProposalId !== proposal.id || proposal.status !== 'pending' || !own.rowCount) throw new EventError('Proposal is no longer current.')
  const now = new Date()
  const fromDiscord = input.expectedDeliveryGeneration !== undefined
  if ((fromDiscord || input.answer === 'agree') && (proposal.deadlineAt <= now || proposal.startsAt <= now)) {
    throw new ProposalResponseExpiredError('Proposal is no longer current.')
  }
  if (input.answer === 'agree') {
    await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree') ON CONFLICT (proposal_id,participation_id) DO NOTHING", [proposal.id, input.participationId])
    const final = await finalizeProposalIfUnanimous(client, event.id)
    const value = final ?? result(proposal, 'proposed')
    await saveResult(client, context.actorMemberId, input.commandId, value)
    return value
  }
  await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'reject') ON CONFLICT (proposal_id,participation_id) DO UPDATE SET answer='reject',responded_at=now()", [proposal.id, input.participationId]); const value = await reopen(client, proposal); await saveResult(client, context.actorMemberId, input.commandId, value); return value
}) }

export async function setProposalDeadline(input: { readonly commandId: string; readonly eventId: string; readonly proposalId: string; readonly deadlineAt: string }, context: EventCommandContext): Promise<ProposalCommandResult> { return withEventTransaction(context, async (client) => {
  await activeMember(client, context.actorMemberId); const event = await lockedEvent(client, input.eventId, context.actorMemberId); const deadline = iso(input.deadlineAt); const replay = await existingCommand<ProposalCommandResult>(client, context, input.commandId, 'proposal-deadline', stablePayload({ deadlineAt: deadline.toISOString(), eventId: input.eventId, proposalId: input.proposalId })); if (replay) return replay
  const row = await client.query<Proposal>(`SELECT id,event_id AS "eventId",source_round_id AS "sourceRoundId",starts_at AS "startsAt",ends_at AS "endsAt",deadline_at AS "deadlineAt",status FROM event_schedule_proposals WHERE id=$1 FOR UPDATE`, [input.proposalId]); const proposal = row.rows[0]
  if (!proposal || event.hostMemberId !== context.actorMemberId || event.phase !== 'proposed' || event.currentProposalId !== proposal.id || proposal.status !== 'pending' || deadline <= new Date() || deadline > proposal.startsAt) throw new EventError('Proposal deadline cannot be changed.')
  await client.query('UPDATE event_schedule_proposals SET deadline_at=$2 WHERE id=$1', [proposal.id, deadline]); const updated = { ...proposal, deadlineAt: deadline }
  await client.query(`UPDATE notification_outbox n SET expires_at=$2,updated_at=now() FROM event_participations p LEFT JOIN proposal_responses r ON r.proposal_id=$3 AND r.participation_id=p.id WHERE n.kind='proposal-request.v1' AND n.semantic_key='proposal:' || $3::text || ':participation:' || p.id::text AND p.event_id=$1 AND p.left_at IS NULL AND r.answer IS NULL AND n.state IN ('scheduled','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind','leased')`, [event.id, deadline, proposal.id])
  await client.query(`UPDATE notification_outbox n SET state='scheduled',failure_code=NULL,next_attempt_at=now(),expires_at=$2,updated_at=now() FROM event_participations p LEFT JOIN proposal_responses r ON r.proposal_id=$3 AND r.participation_id=p.id WHERE n.kind='proposal-request.v1' AND n.semantic_key='proposal:' || $3::text || ':participation:' || p.id::text AND p.event_id=$1 AND p.left_at IS NULL AND r.answer IS NULL AND n.state='cancelled' AND n.failure_code='expired'`, [event.id, deadline, proposal.id])
  const final = await finalizeProposalIfUnanimous(client, event.id); const value = final ?? result(updated, 'proposed'); await saveResult(client, context.actorMemberId, input.commandId, value); return value
}) }

type ProposalParticipant = {
  readonly participationId: string
  readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }
  readonly answer: 'agree' | 'reject' | null
}

type ProposalRoster = {
  readonly participationId: string
  readonly participants: readonly ProposalParticipant[]
  readonly startsAt: string
  readonly endsAt: string
  readonly durationMinutes: number
}

export type ProposalView = { readonly eventId: string; readonly proposalId: string } & (
  | (ProposalRoster & {
      readonly status: 'current'
      readonly game: { readonly appId: number; readonly name: string | null; readonly imageUrl: string | null }
      readonly deadlineAt: string
      readonly phase: 'proposed' | 'final'
      readonly agreedCount: number
      readonly requiredCount: number
      readonly actions: { readonly canAgree: boolean; readonly canReject: boolean; readonly canChangeDeadline: boolean }
    })
  | (ProposalRoster & { readonly status: 'rejected'; readonly gameName: string | null; readonly currentProposalId: string | null })
  | { readonly status: 'stale'; readonly currentProposalId: string | null; readonly reason: 'not-current' | 'terminal' }
  | { readonly status: 'forbidden'; readonly currentProposalId: string | null }
)

async function proposalParticipants(client: PoolClient, eventId: string, proposalId: string, atRejection: boolean): Promise<ProposalParticipant[]> {
  const result = await client.query<ProposalParticipant>(`
    SELECT p.id AS "participationId",
           json_build_object('id', m.id, 'displayName', m.display_name, 'profileImageUrl', m.profile_image_url) AS member,
           r.answer
    FROM event_participations p
    JOIN members m ON m.id = p.member_id
    JOIN event_schedule_proposals proposal ON proposal.id = $2 AND proposal.event_id = p.event_id
    LEFT JOIN proposal_responses r ON r.proposal_id = proposal.id AND r.participation_id = p.id
    WHERE p.event_id = $1 AND CASE WHEN $3::boolean
      THEN p.joined_at <= proposal.resolved_at AND (p.left_at IS NULL OR p.left_at > proposal.resolved_at)
      ELSE p.left_at IS NULL END
    ORDER BY p.joined_at, p.id`, [eventId, proposalId, atRejection])
  return result.rows
}
export async function getProposalWith(client: PoolClient, actorMemberId: string, input: { readonly eventId: string; readonly proposalId: string }): Promise<ProposalView | undefined> {
  await activeMember(client, actorMemberId)
  const q = await client.query<any>(`SELECT e.id,e.current_proposal_id AS "currentProposalId",e.phase,e.host_member_id AS "hostMemberId",e.duration_minutes AS "durationMinutes",g.app_id AS "appId",g.name AS "gameName",g.image_url AS "imageUrl",p.starts_at AS "startsAt",p.ends_at AS "endsAt",p.deadline_at AS "deadlineAt",p.status AS "proposalStatus" FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id LEFT JOIN event_schedule_proposals p ON p.id=$2 AND p.event_id=e.id WHERE e.id=$1 AND e.removed_at IS NULL AND e.workspace_id=(SELECT workspace_id FROM members WHERE id=$3)`, [input.eventId, input.proposalId, actorMemberId])
  const event = q.rows[0]
  if (!event || !event.startsAt) return undefined
  const mine = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [input.eventId, actorMemberId])
  if (!mine.rowCount) return { status: 'forbidden', eventId: input.eventId, proposalId: input.proposalId, currentProposalId: event.currentProposalId }
  const valid = event.currentProposalId === input.proposalId && ((event.phase === 'proposed' && event.proposalStatus === 'pending') || (event.phase === 'final' && event.proposalStatus === 'final'))
  if (!valid) {
    if (event.phase !== 'cancelled' && event.proposalStatus === 'rejected') {
      const participants = await proposalParticipants(client, input.eventId, input.proposalId, true)
      const participationId = mine.rows[0]!.id
      if (participants.some(person => person.participationId === participationId))
        return {
          status: 'rejected', ...input, currentProposalId: event.currentProposalId, participationId, participants,
          gameName: event.gameName, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString(), durationMinutes: event.durationMinutes,
        }
    }
    return { status: 'stale', ...input, currentProposalId: event.currentProposalId, reason: event.phase === 'cancelled' ? 'terminal' : 'not-current' }
  }
  const participants = await proposalParticipants(client, input.eventId, input.proposalId, false)
  const now = new Date()
  return { status: 'current', eventId: input.eventId, proposalId: input.proposalId, game: { appId: event.appId, name: event.gameName, imageUrl: event.imageUrl }, durationMinutes: event.durationMinutes, startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString(), deadlineAt: event.deadlineAt.toISOString(), phase: event.phase, participationId: mine.rows[0]!.id, participants, agreedCount: participants.filter(p => p.answer === 'agree').length, requiredCount: participants.length, actions: { canAgree: event.phase === 'proposed' && event.deadlineAt > now && event.startsAt > now && !participants.find(p => p.participationId === mine.rows[0]!.id)?.answer, canReject: event.phase === 'proposed', canChangeDeadline: event.phase === 'proposed' && event.hostMemberId === actorMemberId && event.startsAt > now } }
}

export async function getProposal(actorMemberId: string, input: { readonly eventId: string; readonly proposalId: string }): Promise<ProposalView | undefined> {
  return read((client) => getProposalWith(client, actorMemberId, input))
}
export async function listProposalRequests(actorMemberId: string): Promise<readonly { readonly eventId: string; readonly proposalId: string; readonly deadlineAt: string }[]> { return read(async (client) => { await activeMember(client, actorMemberId); const rows = await client.query<{ readonly eventId: string; readonly proposalId: string; readonly deadlineAt: Date }>(`SELECT e.id AS "eventId",p.id AS "proposalId",p.deadline_at AS "deadlineAt" FROM events e JOIN event_schedule_proposals p ON p.id=e.current_proposal_id JOIN event_participations ep ON ep.event_id=e.id AND ep.member_id=$1 AND ep.left_at IS NULL LEFT JOIN proposal_responses r ON r.proposal_id=p.id AND r.participation_id=ep.id WHERE e.phase='proposed' AND p.status='pending' AND r.answer IS NULL`, [actorMemberId]); return rows.rows.map((row) => ({ ...row, deadlineAt: row.deadlineAt.toISOString() })) }) }
