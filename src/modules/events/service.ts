import { lockCatalogGame } from '../games/catalog-lock.server.js'
import { canonicalGameId, isCatalogGameId } from '../games/catalog-id.js'
import { offerDiscordConsent } from '../identity/discord-delivery.js'
import { Pool, type PoolClient } from 'pg'
import { freshSteamPrice, type SteamPrice } from '../games/store-price.js'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { enqueueNotification } from '../notifications/service.js'
import { EventError, activeMember, existingCommand, requireCommandId, saveResult, stablePayload, withEventTransaction, type EventCommandContext } from './internal/command.server.js'
import { periodFor, type EventPeriodInput, type Period } from './period.js'
import { finalizeProposalIfUnanimous } from './internal/proposal-transitions.server.js'
import { cancelScheduleReminders, enqueueScheduleReminders } from './internal/reminders.server.js'
import { cancelPendingHostTransfers, cancelPendingHostTransfersForParticipation } from './internal/transfer-transitions.server.js'
import { recordPublicationCleanupIntent } from '../discord-events/transitions.server.js'
import { memberActions, withMemberActionFacts, type PartyAction, type MemberActionFacts } from './member-actions.js'
import { maximumWebRecruitmentPeople, minimumRecruitmentPeople } from './recruitment-size.js'
import { isRecruitmentHourPreset } from './availability-duration.js'
import { normalizeDescription } from './description.js'

import type { RecruitmentMode } from './recruitment-mode.js'

const roundLifetimeMilliseconds = 24 * 60 * 60 * 1000
const noticeLifetimeMilliseconds = 24 * 60 * 60 * 1000
const maximumPostgresInteger = 2_147_483_647
const maximumUndecidedDurationMinutes = 31 * 24 * 60

export type EventPhase = 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'
export type RecruitmentPeriodInput = EventPeriodInput | { readonly kind: 'undecided' }
export type RecruitmentPeriod = { readonly kind: 'undecided' } | { readonly kind: 'day' | 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }
export type CreateEventInput = { readonly recruitmentMode?: RecruitmentMode; readonly commandId: string; readonly gameAppId: number; readonly period: RecruitmentPeriodInput; readonly description?: string | null; readonly minimum: number; readonly capacity: number; readonly durationMinutes: number }
export type EventCommandResult = { readonly dmNudge?: true; readonly eventId: string; readonly phase: EventPhase; readonly recruitmentStatus: 'open' | 'closed' }
export type EventSummary = { readonly recruitmentMode: RecruitmentMode; readonly invitationRequired: boolean; readonly id: string; readonly game: { readonly appId: number; readonly name: string | null; readonly imageUrl: string | null; readonly officialUrl?: string; readonly price: SteamPrice | null }; readonly host: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly period: RecruitmentPeriod; readonly description: string | null; readonly minimum: number; readonly capacity: number; readonly durationMinutes: number; readonly recruitmentStatus: 'open' | 'closed'; readonly phase: EventPhase; readonly participantCount: number; readonly joined: boolean; readonly canJoin: boolean; readonly canLeave: boolean; readonly canClose: boolean; readonly canCancel: boolean; readonly canReopen: boolean; readonly canSetPeriod: boolean; readonly canAcceptFinalTime: boolean; readonly finalSchedule: { readonly proposalId: string; readonly startsAt: string; readonly endsAt: string } | null; readonly currentRoundId: string | null; readonly currentProposalId: string | null; readonly createdAt: string; readonly cancelledAt: string | null }
export type EventDetail = EventSummary & { readonly shareDescription: boolean; readonly editVersion: string; readonly nextActions: readonly PartyAction[]; readonly previousEventId: string | null; readonly nextEventId: string | null; readonly participants: readonly { readonly id: string; readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly joinedAt: string; readonly isHost: boolean }[]; readonly pendingHostTransfer: { readonly transferId: string; readonly targetParticipationId: string; readonly targetMemberId: string; readonly targetDisplayName: string; readonly createdAt: string } | null }

export type EventRow = { readonly recruitmentMode: RecruitmentMode; readonly id: string; readonly hostMemberId: string; readonly recruitmentStatus: 'open' | 'closed'; readonly phase: EventPhase; readonly capacity: number; readonly durationMinutes: number; readonly periodKind: 'day' | 'week' | 'month' | 'undecided'; readonly currentRoundId: string | null; readonly currentProposalId: string | null }

export { EventError, activeMember, existingCommand, saveResult, stablePayload, withEventTransaction, type EventCommandContext }
export { periodFor, type EventPeriodInput, type Period }

function appPool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = appPool(); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function useTransaction<T>(context: EventCommandContext, operation: (client: PoolClient) => Promise<T>): Promise<T> { return withEventTransaction(context, operation) }

export function validateEventPeriod(input: EventPeriodInput): { readonly kind: 'day' | 'week' | 'month'; readonly startsAt: string; readonly endsAt: string } {
  const period = periodFor(input)
  return { kind: period.kind, startsAt: period.startsAt.toISOString(), endsAt: period.endsAt.toISOString() }
}
function validateCreate(input: CreateEventInput): Period | undefined {
  requireCommandId(input.commandId)
  if (input.recruitmentMode !== undefined && input.recruitmentMode !== 'open' && input.recruitmentMode !== 'invite') throw new EventError('Invalid recruitment mode.')
  if (!isCatalogGameId(input.gameAppId) || !Number.isSafeInteger(input.minimum) || input.minimum <= 0 || input.minimum > maximumPostgresInteger || !Number.isSafeInteger(input.capacity) || input.capacity < input.minimum || input.capacity > maximumPostgresInteger || !Number.isSafeInteger(input.durationMinutes) || input.durationMinutes <= 0 || input.durationMinutes > maximumPostgresInteger || input.durationMinutes % 30 !== 0) throw new EventError('Event input is invalid.')
  const period = input.period.kind === 'undecided' ? undefined : periodFor(input.period)
  if (!period && input.durationMinutes > maximumUndecidedDurationMinutes) throw new EventError('Event period is unavailable.')
  normalizeDescription(input.description)
  if (!period) return undefined
  if (input.durationMinutes * 60_000 > period.endsAt.getTime() - period.startsAt.getTime()) throw new EventError('Event period is unavailable.')
  return period
}

type RecruitmentOptions = Pick<CreateEventInput, 'minimum' | 'capacity' | 'durationMinutes'>

function validateWebRecruitmentOptions(input: RecruitmentOptions, previous?: RecruitmentOptions): void {
  const sizeChanged = input.minimum !== previous?.minimum || input.capacity !== previous?.capacity
  if (sizeChanged && (input.minimum < minimumRecruitmentPeople || input.capacity > maximumWebRecruitmentPeople)) {
    throw new EventError('Invalid web recruitment size.')
  }
  if (input.durationMinutes !== previous?.durationMinutes && !isRecruitmentHourPreset(input.durationMinutes / 60)) {
    throw new EventError('Invalid web recruitment duration.')
  }
}

function assertPeriodAvailable(period: Period): void { if (period.endsAt <= new Date()) throw new EventError('Event period is unavailable.') }
function stableCreatePayload(input: CreateEventInput, period: Period | undefined, description: string | null): string { return JSON.stringify({ capacity: input.capacity, durationMinutes: input.durationMinutes, gameAppId: input.gameAppId, minimum: input.minimum, period: period ? { endsAt: period.endsAt.toISOString(), kind: period.kind, startsAt: period.startsAt.toISOString() } : { kind: 'undecided' }, ...(description === null ? {} : { description }), ...(input.recruitmentMode === 'invite' ? { recruitmentMode: 'invite' } : {}) }) }
export async function lockedEvent(client: PoolClient, eventId: string, actorMemberId: string): Promise<EventRow> { const result = await client.query<EventRow>('SELECT id,recruitment_mode AS "recruitmentMode",host_member_id AS "hostMemberId",recruitment_status AS "recruitmentStatus",phase,capacity,duration_minutes AS "durationMinutes",period_kind AS "periodKind",current_round_id AS "currentRoundId",current_proposal_id AS "currentProposalId" FROM events WHERE id=$1 AND removed_at IS NULL AND workspace_id=(SELECT workspace_id FROM members WHERE id=$2) FOR UPDATE', [eventId, actorMemberId]); if (result.rowCount !== 1) throw new EventError('Event is unavailable.'); return result.rows[0]! }
export async function enqueueAvailability(client: PoolClient, roundId: string, deadlineAt: Date): Promise<void> {
  const members = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p
    JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL WHERE p.event_id=(SELECT event_id FROM availability_rounds WHERE id=$1) AND p.left_at IS NULL`, [roundId])
  for (const row of members.rows) await enqueueNotification(client, { kind: 'availability-request.v1', payloadVersion: 1, payload: { roundId, participationId: row.participationId }, semanticKey: `round:${roundId}:participation:${row.participationId}`, recipientKey: `member:${row.memberId}`, recipientMemberId: row.memberId, deliveryGeneration: row.generation, scheduledAt: new Date(), expiresAt: deadlineAt })
}
async function beginAvailabilityRound(client: PoolClient, event: EventRow): Promise<EventCommandResult> {
  if (event.recruitmentStatus === 'closed' && event.phase === 'availability' && event.currentRoundId) return { eventId: event.id, phase: 'availability', recruitmentStatus: 'closed' }
  if ((event.recruitmentStatus !== 'open' && event.recruitmentStatus !== 'closed') || event.phase !== 'uncoordinated' || event.periodKind === 'undecided') throw new EventError('Event cannot be closed.')
  const deadlineAt = new Date(Date.now() + roundLifetimeMilliseconds)
  const round = await client.query<{ readonly id: string }>('INSERT INTO availability_rounds (event_id,deadline_at) VALUES ($1,$2) RETURNING id', [event.id, deadlineAt])
  const roundId = round.rows[0]!.id
  if (event.currentRoundId) await client.query(`INSERT INTO availability_responses (round_id,participation_id)
    SELECT $1,p.id FROM event_participations p WHERE p.event_id=$2 AND p.left_at IS NULL`, [roundId, event.id])
  if (event.currentRoundId) await client.query(`INSERT INTO availability_ranges (response_id,kind,starts_at,ends_at)
    SELECT target.id,'draft',greatest(ranges.starts_at,e.period_starts_at),least(ranges.ends_at,e.period_ends_at) FROM availability_responses target
    JOIN events e ON e.id=$2
    JOIN event_participations current_participation ON current_participation.id=target.participation_id AND current_participation.event_id=$2 AND current_participation.left_at IS NULL
    JOIN availability_responses source ON source.round_id=$3 AND source.participation_id=target.participation_id
    JOIN availability_ranges ranges ON ranges.response_id=source.id AND ranges.kind='draft'
    WHERE target.round_id=$1 AND ranges.starts_at<e.period_ends_at AND ranges.ends_at>e.period_starts_at`, [roundId, event.id, event.currentRoundId])
  await client.query("UPDATE events SET recruitment_status='closed',phase='availability',current_round_id=$2,updated_at=now() WHERE id=$1", [event.id, roundId])
  await enqueueAvailability(client, roundId, deadlineAt)
  return { eventId: event.id, phase: 'availability', recruitmentStatus: 'closed' }
}

async function saveParticipationReceipt(client: PoolClient, context: EventCommandContext, commandId: string, result: EventCommandResult): Promise<EventCommandResult> {
  const receipt = { ...result, ...await offerDiscordConsent(client, context.actorMemberId) }
  await saveResult(client, context.actorMemberId, commandId, receipt)
  return receipt
}

export async function createEvent(input: CreateEventInput, context: EventCommandContext, source: 'web' | 'discord' = 'web'): Promise<EventCommandResult> {
  const period = validateCreate(input); const description = normalizeDescription(input.description); const payload = stableCreatePayload(input, period, description)
  return useTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId)
    const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'create', payload); if (replay) return replay
    if (input.minimum < minimumRecruitmentPeople) throw new EventError('Recruitment needs at least two people.')
    if (source !== 'discord') validateWebRecruitmentOptions(input)
    if (period) assertPeriodAvailable(period)
    const gameId = canonicalGameId(input.gameAppId)
    if (!(await lockCatalogGame(client, gameId))) throw new EventError('Game is unavailable.')
    const created = await client.query<{ readonly id: string }>(`INSERT INTO events (game_app_id,host_member_id,period_kind,period_starts_at,period_ends_at,description,minimum,capacity,duration_minutes,recruitment_mode)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [gameId, context.actorMemberId, period?.kind ?? 'undecided', period?.startsAt ?? null, period?.endsAt ?? null, description, input.minimum, input.capacity, input.durationMinutes, input.recruitmentMode ?? 'open'])
    const eventId = created.rows[0]!.id
    await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, context.actorMemberId])
    await client.query(`INSERT INTO discord_recruitment_announcements(event_id,guild_id,channel_id,share_description)
      SELECT e.id,w.guild_id,w.channel_id,true FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id
      WHERE e.id=$1 AND w.guild_id IS NOT NULL AND w.channel_id IS NOT NULL`, [eventId])
    const result = { eventId, phase: 'uncoordinated' as const, recruitmentStatus: 'open' as const }
    return saveParticipationReceipt(client, context, input.commandId, result)
  })
}

export type EditEventInput = CreateEventInput & { readonly eventId: string; readonly expectedVersion: string }

export async function editEvent(input: EditEventInput, context: EventCommandContext): Promise<EventCommandResult> {
  const period = validateCreate(input)
  const description = normalizeDescription(input.description)
  const gameId = canonicalGameId(input.gameAppId)
  const mode = input.recruitmentMode ?? 'open'
  const payload = stablePayload({ eventId: input.eventId, version: input.expectedVersion, fields: stableCreatePayload(input, period, description) })

  return useTransaction(context, async client => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can edit the event.')
    const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'edit', payload)
    if (replay) return replay
    if (event.recruitmentStatus !== 'open' || event.phase !== 'uncoordinated') throw new EventError('Event is closed.')

    const current = (await client.query<{ version: string; gameId: number; minimum: number; start: Date | null; participants: number }>(
      `SELECT xmin::text AS version,game_app_id AS "gameId",minimum,period_starts_at AS start,
        (SELECT count(*)::int FROM event_participations WHERE event_id=$1 AND left_at IS NULL) AS participants
       FROM events WHERE id=$1`, [event.id])).rows[0]!
    if (current.version !== input.expectedVersion) throw new EventError('Recruitment edit is stale.')
    if (input.capacity < current.participants) throw new EventError('Capacity is below current attendance.')
    validateWebRecruitmentOptions(input, { minimum: current.minimum, capacity: event.capacity, durationMinutes: event.durationMinutes })
    if (period && (period.kind !== event.periodKind || period.startsAt.getTime() !== current.start?.getTime() || input.durationMinutes !== event.durationMinutes)) assertPeriodAvailable(period)
    if (gameId !== current.gameId && !(await lockCatalogGame(client, gameId))) throw new EventError('Game is unavailable.')

    if (event.recruitmentMode === 'open' && mode === 'invite') {
      // Older open recruitments only recorded these invitations in their delivery history.
      await client.query(`INSERT INTO event_recruitment_invitations(event_id,member_id)
        SELECT e.id,m.id FROM events e JOIN members m ON m.workspace_id=e.workspace_id
        JOIN notification_outbox n ON n.resolved_recipient_member_id=m.id
          AND n.kind='recruitment-invitation.v1' AND n.semantic_key='event:'||e.id::text
        WHERE e.id=$1
        UNION
        SELECT e.id,m.id FROM events e JOIN guild_recruitment_invites g ON g.event_id=e.id
        JOIN invitations i ON i.id=g.invitation_id AND i.workspace_id=e.workspace_id
        JOIN members m ON m.workspace_id=e.workspace_id AND m.discord_subject=g.subject AND m.auth_user_id=i.consumed_by_user_id
        WHERE e.id=$1 AND i.consumed_at IS NOT NULL AND i.revoked_at IS NULL
        ON CONFLICT DO NOTHING`, [event.id])
    }
    const kind = input.period.kind
    await client.query(`UPDATE events SET game_app_id=$2,recruitment_mode=$3,description=$4,minimum=$5,capacity=$6,
      duration_minutes=$7,period_kind=$8,period_starts_at=$9,period_ends_at=$10,
      current_round_id=CASE WHEN $8='undecided' THEN NULL ELSE current_round_id END,updated_at=now() WHERE id=$1`,
      [event.id,gameId,mode,description,input.minimum,input.capacity,input.durationMinutes,kind,period?.startsAt ?? null,period?.endsAt ?? null])
    let result: EventCommandResult = { eventId: event.id, phase: 'uncoordinated', recruitmentStatus: 'open' }
    if (input.capacity !== event.capacity && input.capacity === current.participants) {
      const updated = { ...event, capacity: input.capacity, periodKind: kind, durationMinutes: input.durationMinutes }
      result = kind === 'undecided' ? await closeUndecidedEvent(client, updated) : await beginAvailabilityRound(client, updated)
    }
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}

export async function createFollowUpEvent(input: { commandId: string; eventId: string }, context: EventCommandContext): Promise<{ eventId: string; dmNudge?: true }> {
  return withEventTransaction(context, async client => {
    const source = await lockedEvent(client, input.eventId, context.actorMemberId)
    if (source.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can create a follow-up.')
    const replay = await existingCommand<{ eventId: string }>(client, context, input.commandId, 'follow-up', stablePayload({ eventId: source.id }))
    if (replay) return replay
    if (source.phase !== 'final' || !source.currentProposalId) throw new EventError('A final schedule is required.')
    const confirmed = await client.query("SELECT 1 FROM event_schedule_proposals WHERE id=$1 AND event_id=$2 AND status='final'", [source.currentProposalId, source.id])
    if (!confirmed.rowCount) throw new EventError('A final schedule is required.')

    const existing = await client.query<{ eventId: string }>("SELECT id AS \"eventId\" FROM events WHERE previous_event_id=$1 AND phase<>'cancelled' FOR SHARE", [source.id])
    let result = existing.rows[0]
    if (!result) {
      const created = await client.query<{ eventId: string }>(`INSERT INTO events
        (previous_event_id,game_app_id,host_member_id,minimum,capacity,duration_minutes,description,recruitment_mode,recruitment_status,period_kind)
        SELECT id,game_app_id,host_member_id,minimum,capacity,duration_minutes,description,recruitment_mode,'closed','undecided'
        FROM events WHERE id=$1 RETURNING id AS "eventId"`, [source.id])
      result = { ...created.rows[0]!, ...await offerDiscordConsent(client, context.actorMemberId) }
      const roster = await client.query<{ memberId: string }>(`INSERT INTO event_participations (event_id,member_id)
        SELECT $2,p.member_id FROM event_participations p JOIN members m ON m.id=p.member_id
        WHERE p.event_id=$1 AND p.left_at IS NULL AND m.status='active' ORDER BY m.id FOR SHARE OF m
        RETURNING member_id AS "memberId"`, [source.id, result.eventId])
      if (!roster.rows.some(member => member.memberId === source.hostMemberId)) throw new EventError('An active member is required.')
      if (source.recruitmentMode === 'invite') {
        await client.query(`INSERT INTO event_recruitment_invitations (event_id,member_id)
          SELECT event_id,member_id FROM event_participations WHERE event_id=$1`, [result.eventId])
      }
    }
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}

async function closeUndecidedEvent(client: PoolClient, event: EventRow): Promise<EventCommandResult> { if (event.recruitmentStatus !== 'open' || event.phase !== 'uncoordinated' || event.periodKind !== 'undecided') throw new EventError('Event cannot be closed.'); await client.query("UPDATE events SET recruitment_status='closed',updated_at=now() WHERE id=$1", [event.id]); return { eventId: event.id, phase: 'uncoordinated', recruitmentStatus: 'closed' } }
async function requireRecruitmentInvitation(client: PoolClient, event: EventRow, memberId: string): Promise<void> {
  if (event.recruitmentMode === 'open') return
  const invitation = await client.query('SELECT 1 FROM event_recruitment_invitations WHERE event_id=$1 AND member_id=$2', [event.id, memberId])
  if (!invitation.rowCount) throw new EventError('Recruitment invitation required.')
}

export async function joinEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId, context.actorMemberId); const payload = stablePayload({ eventId: input.eventId }); const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'join', payload); if (replay) return replay; await requireRecruitmentInvitation(client, event, context.actorMemberId); if (event.recruitmentStatus !== 'open' || event.phase !== 'uncoordinated') throw new EventError('Event is closed.'); const current = await client.query<{ readonly count: string }>('SELECT count(*) FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [event.id]); if (Number(current.rows[0]!.count) >= event.capacity) throw new EventError('Event is full.'); await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [event.id, context.actorMemberId]); await client.query('UPDATE events SET participant_version=participant_version+1,updated_at=now() WHERE id=$1', [event.id]); const count = Number(current.rows[0]!.count) + 1; const result = count === event.capacity ? event.periodKind === 'undecided' ? await closeUndecidedEvent(client, event) : await beginAvailabilityRound(client, event) : { eventId: event.id, phase: 'uncoordinated' as const, recruitmentStatus: 'open' as const }; return saveParticipationReceipt(client, context, input.commandId, result) }) }
export async function closeEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId, context.actorMemberId); const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'close', stablePayload({ eventId: input.eventId })); if (replay) return replay; if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can close the event.'); const result = event.phase === 'final' && event.recruitmentStatus === 'open' ? { eventId: event.id, phase: 'final' as const, recruitmentStatus: 'closed' as const } : event.periodKind === 'undecided' ? await closeUndecidedEvent(client, event) : await beginAvailabilityRound(client, event); if (event.phase === 'final' && event.recruitmentStatus === 'open') await client.query("UPDATE events SET recruitment_status='closed',updated_at=now() WHERE id=$1", [event.id]); await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }
export async function setEventPeriod(input: { readonly commandId: string; readonly eventId: string; readonly period: EventPeriodInput }, context: EventCommandContext): Promise<EventCommandResult> {
  const period = periodFor(input.period)
  return useTransaction(context, async (client) => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const payload = stablePayload({ eventId: input.eventId, period: { endsAt: period.endsAt.toISOString(), kind: period.kind, startsAt: period.startsAt.toISOString() } })
    const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'set-period', payload); if (replay) return replay
    if (period.endsAt <= new Date() || period.endsAt.getTime() - period.startsAt.getTime() < 1_800_000) throw new EventError('Event period is unavailable.')
    if (event.hostMemberId !== context.actorMemberId || event.phase !== 'uncoordinated' || event.periodKind !== 'undecided') throw new EventError('Event period is unavailable.')
    if (event.durationMinutes * 60_000 > period.endsAt.getTime() - period.startsAt.getTime()) throw new EventError('Event period is unavailable.')
    await client.query('UPDATE events SET period_kind=$2,period_starts_at=$3,period_ends_at=$4,updated_at=now() WHERE id=$1', [event.id, period.kind, period.startsAt, period.endsAt])
    const updated = { ...event, periodKind: period.kind }
    const result = event.recruitmentStatus === 'closed' ? await beginAvailabilityRound(client, updated) : { eventId: event.id, phase: 'uncoordinated' as const, recruitmentStatus: 'open' as const }
    await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}
export async function reopenRecruitment(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => {
  const event = await lockedEvent(client, input.eventId, context.actorMemberId); const payload = stablePayload({ eventId: input.eventId }); const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'reopen', payload); if (replay) return replay
  if (event.hostMemberId !== context.actorMemberId || event.recruitmentStatus !== 'closed' || event.phase === 'cancelled') throw new EventError('Event cannot be reopened.')
  const state = await client.query<{ readonly endsAt: Date | null; readonly startsAt: Date | null }>(`SELECT e.period_ends_at AS "endsAt",p.starts_at AS "startsAt" FROM events e LEFT JOIN event_schedule_proposals p ON p.id=e.current_proposal_id WHERE e.id=$1`, [event.id]); const now = new Date()
  if (!state.rowCount || (state.rows[0]!.endsAt && state.rows[0]!.endsAt <= now) || (state.rows[0]!.startsAt && state.rows[0]!.startsAt <= now)) throw new EventError('Event cannot be reopened.')
  const count = await client.query<{ readonly value: string }>('SELECT count(*) AS value FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [event.id]); if (Number(count.rows[0]!.value) >= event.capacity) throw new EventError('Event cannot be reopened.')
  if (event.phase === 'final') await client.query("UPDATE events SET recruitment_status='open',updated_at=now() WHERE id=$1", [event.id])
  else {
    if (event.currentRoundId) { await client.query('UPDATE availability_rounds SET closed_at=COALESCE(closed_at,now()) WHERE id=$1', [event.currentRoundId]); await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code='recruitment_reopened',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE kind='availability-request.v1' AND semantic_key LIKE 'round:' || $1::text || ':%' AND state IN ('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')`, [event.currentRoundId]) }
    if (event.currentProposalId) { await client.query("UPDATE event_schedule_proposals SET status='cancelled',resolved_at=now() WHERE id=$1 AND status='pending'", [event.currentProposalId]); await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code='recruitment_reopened',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE kind='proposal-request.v1' AND semantic_key LIKE 'proposal:' || $1::text || ':%' AND state IN ('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')`, [event.currentProposalId]) }
    await client.query("UPDATE events SET recruitment_status='open',phase='uncoordinated',current_proposal_id=NULL,updated_at=now() WHERE id=$1", [event.id])
  }
  const result = { eventId: event.id, phase: event.phase === 'final' ? 'final' as const : 'uncoordinated' as const, recruitmentStatus: 'open' as const }; await saveResult(client, context.actorMemberId, input.commandId, result); return result
}) }
export async function acceptFinalTime(input: { readonly commandId: string; readonly eventId: string; readonly proposalId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => {
  const event = await lockedEvent(client, input.eventId, context.actorMemberId); const payload = stablePayload({ eventId: input.eventId, proposalId: input.proposalId }); const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'accept-final-time', payload); if (replay) return replay
  await requireRecruitmentInvitation(client, event, context.actorMemberId)
  if (event.recruitmentStatus !== 'open' || event.phase !== 'final' || event.currentProposalId !== input.proposalId) throw new EventError('Final time is no longer current.')
  const now = new Date(); const proposal = await client.query<{ readonly startsAt: Date }>("SELECT starts_at AS \"startsAt\" FROM event_schedule_proposals WHERE id=$1 AND event_id=$2 AND status='final'", [input.proposalId, event.id]); if (!proposal.rowCount || proposal.rows[0]!.startsAt <= now) throw new EventError('Final time is no longer current.')
  const alreadyJoined = await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.id, context.actorMemberId]); if (alreadyJoined.rowCount) throw new EventError('Already participating in this event.')
  const current = await client.query<{ readonly value: string }>('SELECT count(*) AS value FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [event.id]); if (Number(current.rows[0]!.value) >= event.capacity) throw new EventError('Event is full.')
  const participation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [event.id, context.actorMemberId]); const participationId = participation.rows[0]!.id
  await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [input.proposalId, participationId]); await client.query('UPDATE events SET participant_version=participant_version+1,recruitment_status=$2,updated_at=now() WHERE id=$1', [event.id, Number(current.rows[0]!.value) + 1 >= event.capacity ? 'closed' : 'open'])
  await enqueueScheduleReminders(client, { eventId: event.id, proposalId: input.proposalId, now, participationIds: [participationId] })
  const preference = (await client.query<{ generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id=$1 AND consent_at IS NOT NULL FOR SHARE', [context.actorMemberId])).rows[0]
  if (preference) await enqueueNotification(client, { kind: 'event-confirmed.v1', payloadVersion: 1, payload: { eventId: event.id, proposalId: input.proposalId, participationId }, semanticKey: `proposal:${input.proposalId}:participation:${participationId}`, recipientKey: `member:${context.actorMemberId}`, recipientMemberId: context.actorMemberId, deliveryGeneration: preference.generation, scheduledAt: now, expiresAt: new Date(Math.min(proposal.rows[0]!.startsAt.getTime(), now.getTime() + noticeLifetimeMilliseconds)) })
  const result = { eventId: event.id, phase: 'final' as const, recruitmentStatus: Number(current.rows[0]!.value) + 1 >= event.capacity ? 'closed' as const : 'open' as const }; return saveParticipationReceipt(client, context, input.commandId, result)
}) }
export async function leaveEvent(input: { readonly commandId: string; readonly eventId: string; readonly expectedParticipationId?: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId, context.actorMemberId); const payload = stablePayload({ eventId: input.eventId, ...(input.expectedParticipationId ? { expectedParticipationId: input.expectedParticipationId } : {}) }); const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'leave', payload); if (replay) return replay; if (event.phase === 'cancelled') throw new EventError('Cancelled events cannot be left.'); if (event.hostMemberId === context.actorMemberId) throw new EventError('Host transfer is required before leaving.'); const participation = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL FOR UPDATE', [event.id, context.actorMemberId]); if (participation.rowCount !== 1) throw new EventError('Current participation is unavailable.'); const participationId = participation.rows[0]!.id; if (input.expectedParticipationId && participationId !== input.expectedParticipationId) throw new EventError('Current participation is unavailable.'); await cancelPendingHostTransfersForParticipation(client, { eventId: event.id, participationId, reason: 'transfer_target_left' }); await client.query('UPDATE event_participations SET left_at=now() WHERE id=$1', [participationId]); await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='participation_left',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE kind IN ('availability-request.v1','proposal-request.v1') AND payload LIKE $1 AND state NOT IN ('delivered','cancelled','failed_terminal')", [`%${participationId}%`]); await cancelScheduleReminders(client, { participationId, reason: 'participation_left' }); await client.query('UPDATE events SET participant_version=participant_version+1,updated_at=now() WHERE id=$1', [event.id]); const final = event.phase === 'proposed' ? await finalizeProposalIfUnanimous(client, event.id) : undefined; const host = await client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id=$1 AND consent_at IS NOT NULL', [event.hostMemberId]); if (host.rowCount) await enqueueNotification(client, { kind: 'participant-left.v1', payloadVersion: 1, payload: { eventId: event.id, participationId }, semanticKey: `participation:${participationId}`, recipientKey: `current-host:${event.id}`, recipientMemberId: event.hostMemberId, deliveryGeneration: host.rows[0]!.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) }); const result = { eventId: event.id, phase: final ? 'final' as const : event.phase, recruitmentStatus: event.recruitmentStatus }; await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }
export async function applyEventCancellation(client: PoolClient, event: Pick<EventRow, 'id' | 'currentProposalId'>, actorMemberId: string) {
  await recordPublicationCleanupIntent(client, { eventId: event.id, reason: 'event_cancelled' })
  await cancelPendingHostTransfers(client, event.id, 'event_cancelled')
  const cancellation = await client.query<{ readonly id: string }>('INSERT INTO event_cancellations (event_id,cancelled_by_member_id) VALUES ($1,$2) RETURNING id', [event.id, actorMemberId])
  const cancellationId = cancellation.rows[0]!.id
  const recipients = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL WHERE p.event_id=$1 AND p.left_at IS NULL`, [event.id])
  for (const recipient of recipients.rows) {
    await client.query('INSERT INTO event_cancellation_recipients (cancellation_id,participation_id,member_id) VALUES ($1,$2,$3)', [cancellationId, recipient.participationId, recipient.memberId])
    await enqueueNotification(client, { kind: 'event-cancelled.v1', payloadVersion: 1, payload: { cancellationId, participationId: recipient.participationId }, semanticKey: `cancellation:${cancellationId}:participation:${recipient.participationId}`, recipientKey: `member:${recipient.memberId}`, recipientMemberId: recipient.memberId, deliveryGeneration: recipient.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) })
  }
  await client.query(`UPDATE notification_outbox n SET state='cancelled',failure_code='event_cancelled',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE state IN ('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind') AND kind <> 'event-cancelled.v1' AND (payload LIKE $1 OR EXISTS (SELECT 1 FROM availability_rounds r WHERE r.event_id=$2 AND n.semantic_key LIKE 'round:' || r.id::text || ':%'))`, [`%${event.id}%`, event.id])
  if (event.currentProposalId) await client.query("UPDATE event_schedule_proposals SET status='cancelled',resolved_at=now() WHERE id=$1 AND status='pending'", [event.currentProposalId])
  await client.query("UPDATE events SET recruitment_status='closed',phase='cancelled',cancelled_at=now() WHERE id=$1", [event.id])
}

export async function cancelEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> {
  return useTransaction(context, async client => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const replay = await existingCommand<EventCommandResult>(client, context, input.commandId, 'cancel', stablePayload({ eventId: input.eventId }))
    if (replay) return replay
    if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can cancel the event.')
    if (event.phase === 'cancelled') throw new EventError('Event is already cancelled.')
    await applyEventCancellation(client, event, context.actorMemberId)
    const result = { eventId: event.id, phase: 'cancelled' as const, recruitmentStatus: 'closed' as const }
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}

function eventDto(row: Record<string, unknown>): EventSummary { const participantCount = Number(row.participantCount); const actorMemberId = row.actorMemberId as string | null; const hostMemberId = row.hostMemberId as string; const phase = row.phase as EventPhase; const recruitmentStatus = row.recruitmentStatus as 'open' | 'closed'; const joined = Boolean(row.joined); const recruitmentMode = row.recruitmentMode as RecruitmentMode; const invitationRequired = recruitmentMode === 'invite' && !joined && !row.invited; const now = new Date(); const startsAt = row.finalStartsAt as Date | null; const currentStartsAt = row.currentStartsAt as Date | null; const periodKind = row.periodKind as 'day' | 'week' | 'month' | 'undecided'; const period = periodKind === 'undecided' ? { kind: 'undecided' as const } : { kind: periodKind, startsAt: (row.periodStartsAt as Date).toISOString(), endsAt: (row.periodEndsAt as Date).toISOString() }; const finalSchedule = phase === 'final' && row.currentProposalId && startsAt ? { proposalId: row.currentProposalId as string, startsAt: startsAt.toISOString(), endsAt: (row.finalEndsAt as Date).toISOString() } : null; const periodEndsAt = row.periodEndsAt as Date | null; const reopenable = actorMemberId === hostMemberId && recruitmentStatus === 'closed' && phase !== 'cancelled' && participantCount < (row.capacity as number) && (!periodEndsAt || periodEndsAt > now) && (!currentStartsAt || currentStartsAt > now); return { recruitmentMode, invitationRequired, id: row.id as string, game: { appId: row.gameAppId as number, name: row.gameName as string | null, ...(typeof row.officialUrl === 'string' ? { officialUrl: row.officialUrl } : {}), imageUrl: row.imageUrl as string | null, price: freshSteamPrice(row.storedPrice as SteamPrice | null, row.priceCheckedAt as Date | null, now) }, host: { id: hostMemberId, displayName: row.hostName as string, profileImageUrl: row.hostImageUrl as string | null }, period, description: row.description as string | null, minimum: row.minimum as number, capacity: row.capacity as number, durationMinutes: row.durationMinutes as number, recruitmentStatus, phase, participantCount, joined, canJoin: !invitationRequired && recruitmentStatus === 'open' && phase === 'uncoordinated' && !joined && participantCount < (row.capacity as number), canLeave: joined && actorMemberId !== hostMemberId && phase !== 'cancelled', canClose: actorMemberId === hostMemberId && recruitmentStatus === 'open' && (phase === 'uncoordinated' || phase === 'final'), canCancel: actorMemberId === hostMemberId && phase !== 'cancelled', canReopen: reopenable, canSetPeriod: actorMemberId === hostMemberId && phase === 'uncoordinated' && periodKind === 'undecided', canAcceptFinalTime: !invitationRequired && recruitmentStatus === 'open' && phase === 'final' && !joined && participantCount < (row.capacity as number) && Boolean(finalSchedule) && startsAt! > now, finalSchedule, currentRoundId: row.currentRoundId as string | null, currentProposalId: row.currentProposalId as string | null, createdAt: (row.createdAt as Date).toISOString(), cancelledAt: (row.cancelledAt as Date | null)?.toISOString() ?? null } }
type PreviewMember = EventSummary['host']
type ListedEvent = EventSummary & { readonly nextActions: readonly PartyAction[]; readonly participantPreview: readonly PreviewMember[] }

const previewColumn = `(SELECT coalesce(json_agg(visible), '[]'::json)
  FROM (SELECT m.id,m.display_name AS "displayName",m.profile_image_url AS "profileImageUrl"
    FROM event_participations ep JOIN members m ON m.id=ep.member_id AND m.workspace_id=e.workspace_id
    WHERE ep.event_id=e.id AND ep.left_at IS NULL AND ep.member_id<>e.host_member_id
    ORDER BY ep.joined_at,ep.id LIMIT 3) visible) AS "participantPreview",`
const eventSelect = (includePreview = false) => `SELECT ${includePreview ? previewColumn : ''}e.id,e.recruitment_mode AS "recruitmentMode",EXISTS (SELECT 1 FROM event_recruitment_invitations i WHERE i.event_id=e.id AND i.member_id=$1) AS invited,e.game_app_id AS "gameAppId",g.name AS "gameName",g.image_url AS "imageUrl",g.official_url AS "officialUrl",g.kr_price AS "storedPrice",g.kr_price_checked_at AS "priceCheckedAt",e.host_member_id AS "hostMemberId",h.display_name AS "hostName",h.profile_image_url AS "hostImageUrl",e.period_kind AS "periodKind",e.period_starts_at AS "periodStartsAt",e.period_ends_at AS "periodEndsAt",e.description,e.minimum,e.capacity,e.duration_minutes AS "durationMinutes",e.recruitment_status AS "recruitmentStatus",e.phase,e.current_round_id AS "currentRoundId",e.current_proposal_id AS "currentProposalId",current.starts_at AS "currentStartsAt",final.starts_at AS "finalStartsAt",final.ends_at AS "finalEndsAt",e.created_at AS "createdAt",e.cancelled_at AS "cancelledAt",$1::uuid AS "actorMemberId",count(p.id) FILTER (WHERE p.left_at IS NULL) AS "participantCount",bool_or(p.member_id=$1 AND p.left_at IS NULL) AS joined,max(p.id::text) FILTER (WHERE p.member_id=$1 AND p.left_at IS NULL) AS "actorParticipationId" FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id JOIN members h ON h.id=e.host_member_id AND e.removed_at IS NULL AND e.workspace_id=(SELECT workspace_id FROM members WHERE id=$1) LEFT JOIN event_schedule_proposals current ON current.id=e.current_proposal_id LEFT JOIN event_schedule_proposals final ON final.id=e.current_proposal_id AND final.status='final' LEFT JOIN event_participations p ON p.event_id=e.id`
async function listWith(client: PoolClient, actorMemberId: string, suffix: string, values: unknown[] = [], includeActions = false): Promise<readonly ListedEvent[]> {
  await activeMember(client, actorMemberId)
  const query = `${eventSelect(true)} ${suffix} GROUP BY e.id,g.app_id,g.name,g.image_url,g.official_url,g.kr_price,g.kr_price_checked_at,h.id,current.starts_at,final.starts_at,final.ends_at`
  const sql = includeActions ? withMemberActionFacts(query) : `${query} ORDER BY e.created_at DESC`
  const { rows } = await client.query<MemberActionFacts & Record<string, unknown>>(sql, [actorMemberId, ...values])
  const now = new Date()
  return rows.map(row => {
    const event = eventDto(row)
    return { ...event, nextActions: includeActions ? memberActions(event, row, actorMemberId, now) : [], participantPreview: row.participantPreview as PreviewMember[] }
  })
}
export async function listEvents(actorMemberId: string, options: { openOnly?: boolean } = {}): Promise<readonly ListedEvent[]> {
  const filter = options.openOnly
    ? "WHERE e.recruitment_status='open' AND (e.phase='uncoordinated' OR (e.phase='final' AND final.starts_at > now()))"
    : "WHERE e.phase <> 'cancelled'"
  return withPool(client => listWith(client, actorMemberId, filter))
}
export async function listMyEvents(actorMemberId: string): Promise<readonly ListedEvent[]> { return withPool((client) => listWith(client, actorMemberId, 'WHERE EXISTS (SELECT 1 FROM event_participations mine WHERE mine.event_id=e.id AND mine.member_id=$1 AND mine.left_at IS NULL)', [], true)) }
export type EventPageMode = 'all' | 'mine' | 'host-closeable'
export type EventPage = { readonly events: readonly (EventSummary & { readonly actorParticipationId: string | null })[]; readonly nextCursor: { readonly createdAt: string; readonly id: string } | null }
export async function listEventPage(client: PoolClient, input: { readonly actorMemberId: string; readonly mode: EventPageMode; readonly cursor?: { readonly createdAt: string; readonly id: string } }): Promise<EventPage> {
  await activeMember(client, input.actorMemberId)
  const where = input.mode === 'mine' ? "EXISTS (SELECT 1 FROM event_participations mine WHERE mine.event_id=e.id AND mine.member_id=$1 AND mine.left_at IS NULL)" : input.mode === 'host-closeable' ? "e.host_member_id=$1 AND e.recruitment_status='open' AND e.phase IN ('uncoordinated','final')" : "e.phase <> 'cancelled'"
  const cursor = input.cursor ? ' AND (e.created_at,e.id) < ($2::timestamptz,$3::uuid)' : ''
  const values = input.cursor ? [input.actorMemberId, input.cursor.createdAt, input.cursor.id] : [input.actorMemberId]
  const rows = (await client.query(`${eventSelect()} WHERE ${where}${cursor} GROUP BY e.id,g.app_id,g.name,g.image_url,g.official_url,g.kr_price,g.kr_price_checked_at,h.id,current.starts_at,final.starts_at,final.ends_at ORDER BY e.created_at DESC,e.id DESC LIMIT 5`, values)).rows
  const page = rows.slice(0, 4).map((row) => ({ ...eventDto(row), actorParticipationId: row.actorParticipationId as string | null }))
  const tail = page.at(-1)
  return { events: page, nextCursor: rows.length > 4 && tail ? { createdAt: tail.createdAt, id: tail.id } : null }
}
export async function getEventDetail(actorMemberId: string, eventId: string): Promise<EventDetail | undefined> { return withPool(async (client) => { await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ'); try { const summary = (await listWith(client, actorMemberId, 'WHERE e.id=$2', [eventId], true))[0]; if (!summary) { await client.query('COMMIT'); return undefined } const people = await client.query<{ readonly id: string; readonly memberId: string; readonly displayName: string; readonly profileImageUrl: string | null; readonly joinedAt: Date }>('SELECT p.id,p.member_id AS "memberId",m.display_name AS "displayName",m.profile_image_url AS "profileImageUrl",p.joined_at AS "joinedAt" FROM event_participations p JOIN members m ON m.id=p.member_id WHERE p.event_id=$1 AND p.left_at IS NULL ORDER BY p.joined_at', [eventId]); const pending = await client.query<{ readonly transferId: string; readonly targetParticipationId: string; readonly targetMemberId: string; readonly targetDisplayName: string; readonly createdAt: Date }>(`SELECT t.id AS "transferId",t.to_participation_id AS "targetParticipationId",p.member_id AS "targetMemberId",m.display_name AS "targetDisplayName",t.created_at AS "createdAt"
      FROM event_host_transfers t JOIN event_participations p ON p.id=t.to_participation_id JOIN members m ON m.id=p.member_id
      WHERE t.event_id=$1 AND t.status='pending' AND (t.from_member_id=$2 OR p.member_id=$2)`, [eventId, actorMemberId])
    const links = await client.query<{ shareDescription: boolean; editVersion: string; previousEventId: string | null; nextEventId: string | null }>(`SELECT e.xmin::text AS "editVersion",EXISTS (SELECT 1 FROM discord_recruitment_announcements a WHERE a.event_id=e.id AND a.share_description) AS "shareDescription",previous.id AS "previousEventId",n.id AS "nextEventId"
      FROM events e LEFT JOIN events previous ON previous.id=e.previous_event_id AND previous.removed_at IS NULL LEFT JOIN events n ON n.previous_event_id=e.id AND n.phase<>'cancelled' WHERE e.id=$1`, [eventId])
    await client.query('COMMIT'); const transfer = pending.rows[0]; return { ...summary, ...links.rows[0]!, participants: people.rows.map((person) => ({ id: person.id, member: { id: person.memberId, displayName: person.displayName, profileImageUrl: person.profileImageUrl }, joinedAt: person.joinedAt.toISOString(), isHost: person.memberId === summary.host.id })), pendingHostTransfer: transfer ? { transferId: transfer.transferId, targetParticipationId: transfer.targetParticipationId, targetMemberId: transfer.targetMemberId, targetDisplayName: transfer.targetDisplayName, createdAt: transfer.createdAt.toISOString() } : null } } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error } }) }
