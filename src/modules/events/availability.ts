import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { enqueueAvailability } from './service.js'
import { lockedEvent } from './service.js'
import { hasSufficientAvailabilityDuration } from './availability-duration.js'
import { EventError, activeMember, existingCommand, saveResult, stablePayload, withEventTransaction, type EventCommandContext } from './internal/command.server.js'
import { periodFor, type EventPeriodInput, type Period } from './period.js'

const slotMilliseconds = 30 * 60 * 1000
const roundLifetimeMilliseconds = 24 * 60 * 60 * 1000

export type AvailabilityRangeInput = { readonly startAt: string; readonly endAt: string }
export type AvailabilityPeriod = Pick<Period, 'startsAt' | 'endsAt'>
export type AvailabilityMutationInput = { readonly commandId: string; readonly eventId: string; readonly roundId: string; readonly participationId: string; readonly ranges: readonly AvailabilityRangeInput[] }
export type AvailabilityCommandResult = { readonly eventId: string; readonly roundId: string; readonly submittedAt?: string }
export type AvailabilityDeadlineResult = { readonly eventId: string; readonly roundId: string; readonly deadlineAt: string }
export type AvailabilityRange = { readonly startAt: string; readonly endAt: string }
export type AvailabilityParticipantStatus = { readonly participationId: string; readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly isHost: boolean; readonly submitted: boolean }
type AvailabilityEventSummary = { readonly eventId: string; readonly game: { readonly appId: number; readonly name: string | null; readonly imageUrl: string | null }; readonly period: { readonly kind: 'day' | 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }; readonly durationMinutes: number; readonly isHost: boolean }
export type AvailabilityCurrentView = AvailabilityEventSummary & { readonly status: 'current'; readonly roundId: string; readonly deadlineAt: string; readonly participationId: string; readonly participant: true; readonly submittedAt: string | null; readonly draftRanges: readonly AvailabilityRange[]; readonly submittedRanges: readonly AvailabilityRange[]; readonly participants: readonly AvailabilityParticipantStatus[]; readonly respondedCount: number; readonly requiredCount: number; readonly commonWindows: readonly AvailabilityRange[]; readonly actions: { readonly canSave: boolean; readonly canSubmit: boolean; readonly canCancel: boolean; readonly canChangeDeadline: boolean; readonly canChangePeriod: boolean; readonly canPropose: boolean } }
export type AvailabilityStaleView = AvailabilityEventSummary & { readonly status: 'stale'; readonly requestedRoundId: string; readonly currentRoundId: string; readonly participant: false }
export type AvailabilityForbiddenView = AvailabilityEventSummary & { readonly status: 'forbidden'; readonly currentRoundId: string; readonly participant: false }
export type AvailabilityView = AvailabilityCurrentView | AvailabilityStaleView | AvailabilityForbiddenView
export type AvailabilityRequest = {
  readonly eventId: string
  readonly roundId: string
  readonly deadlineAt: string
  readonly gameName: string | null
  readonly hostName: string
  readonly period: AvailabilityEventSummary['period']
  readonly showReference: boolean
}

type Current = { readonly participationId: string; readonly deadlineAt: Date; readonly closedAt: Date | null; readonly eventId: string; readonly hostMemberId: string; readonly periodStartsAt: Date; readonly periodEndsAt: Date; readonly durationMinutes: number; readonly phase: string; readonly currentRoundId: string | null }

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function read<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const instance = pool(); const client = await instance.connect(); try { await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ'); const result = await operation(client); await client.query('COMMIT'); return result } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error } finally { client.release(); await instance.end() } }
export function parseOffsetIso(value: string): Date {
  const matched = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{3}))?(Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!matched) throw new EventError('Availability time must include an offset.')
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset] = matched
  const year = Number(yearText); const month = Number(monthText); const day = Number(dayText)
  const hour = Number(hourText); const minute = Number(minuteText); const second = Number(secondText)
  const local = new Date(Date.UTC(year, month - 1, day))
  if (local.getUTCFullYear() !== year || local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) throw new EventError('Availability time is invalid.')
  if (offset !== 'Z' && (Number(offset!.slice(1, 3)) > 23 || Number(offset!.slice(4, 6)) > 59)) throw new EventError('Availability time is invalid.')
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new EventError('Availability time is invalid.')
  return date
}

function normalizeRanges(ranges: readonly AvailabilityRangeInput[]): readonly AvailabilityRange[] {
  if (!Array.isArray(ranges)) throw new EventError('Availability ranges are invalid.')
  const normalized = ranges.map((range) => {
    const startAt = parseOffsetIso(range.startAt); const endAt = parseOffsetIso(range.endAt)
    if (startAt >= endAt || startAt.getTime() % slotMilliseconds !== 0 || endAt.getTime() % slotMilliseconds !== 0) throw new EventError('Availability range is invalid.')
    return { startAt, endAt }
  }).sort((left, right) => left.startAt.getTime() - right.startAt.getTime())
  const result: { startAt: Date; endAt: Date }[] = []
  for (const range of normalized) {
    const previous = result.at(-1)
    if (previous && range.startAt <= previous.endAt) previous.endAt = new Date(Math.max(previous.endAt.getTime(), range.endAt.getTime()))
    else result.push({ ...range })
  }
  return result.map((range) => ({ startAt: range.startAt.toISOString(), endAt: range.endAt.toISOString() }))
}
export function normalizeAvailabilityRanges(ranges: readonly AvailabilityRangeInput[], period: AvailabilityPeriod): readonly AvailabilityRange[] {
  const normalized = normalizeRanges(ranges)
  if (normalized.some((range) => new Date(range.startAt) < period.startsAt || new Date(range.endAt) > period.endsAt)) throw new EventError('Availability range is invalid.')
  return normalized
}

async function current(client: PoolClient, eventId: string, actorMemberId: string): Promise<Current> {
  const result = await client.query<Current>(`SELECT p.id AS "participationId",r.deadline_at AS "deadlineAt",r.closed_at AS "closedAt",e.id AS "eventId",e.host_member_id AS "hostMemberId",e.period_starts_at AS "periodStartsAt",e.period_ends_at AS "periodEndsAt",e.duration_minutes AS "durationMinutes",e.phase,e.current_round_id AS "currentRoundId"
    FROM events e JOIN availability_rounds r ON r.id=e.current_round_id JOIN event_participations p ON p.event_id=e.id AND p.member_id=$2 AND p.left_at IS NULL
    WHERE e.id=$1 FOR UPDATE`, [eventId, actorMemberId])
  const row = result.rows[0]
  if (!row || row.phase !== 'availability') throw new EventError('Availability is unavailable.')
  return row
}
async function response(client: PoolClient, roundId: string, participationId: string): Promise<{ readonly id: string; readonly submittedAt: Date | null }> {
  const result = await client.query<{ readonly id: string; readonly submittedAt: Date | null }>(`INSERT INTO availability_responses (round_id,participation_id) VALUES ($1,$2)
    ON CONFLICT (round_id,participation_id) DO UPDATE SET draft_updated_at=now() RETURNING id,submitted_at AS "submittedAt"`, [roundId, participationId])
  return result.rows[0]!
}
async function replaceRanges(client: PoolClient, responseId: string, kind: 'draft' | 'submitted', ranges: readonly AvailabilityRange[]): Promise<void> {
  await client.query('DELETE FROM availability_ranges WHERE response_id=$1 AND kind=$2', [responseId, kind])
  for (const range of ranges) await client.query('INSERT INTO availability_ranges (response_id,kind,starts_at,ends_at) VALUES ($1,$2,$3,$4)', [responseId, kind, range.startAt, range.endAt])
}
function payload(input: Record<string, unknown>): string { return stablePayload(input) }
async function ensureCurrent(value: Current, roundId: string): Promise<void> { if (value.currentRoundId !== roundId || value.closedAt || value.deadlineAt <= new Date()) throw new EventError('Availability request is no longer current.') }

export async function saveAvailabilityDraft(input: AvailabilityMutationInput, context: EventCommandContext): Promise<AvailabilityCommandResult> {
  return withEventTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId); await lockedEvent(client, input.eventId, context.actorMemberId)
    const normalized = normalizeRanges(input.ranges)
    const replay = await existingCommand<AvailabilityCommandResult>(client, context, input.commandId, 'availability-draft', payload({ eventId: input.eventId, participationId: input.participationId, ranges: normalized, roundId: input.roundId })); if (replay) return replay
    const value = await current(client, input.eventId, context.actorMemberId); await ensureCurrent(value, input.roundId); if (value.participationId !== input.participationId) throw new EventError('Current participation is unavailable.'); normalizeAvailabilityRanges(normalized, { startsAt: value.periodStartsAt, endsAt: value.periodEndsAt })
    const saved = await response(client, input.roundId, value.participationId); await replaceRanges(client, saved.id, 'draft', normalized)
    const result = { eventId: input.eventId, roundId: input.roundId }; await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}

export async function submitAvailability(input: AvailabilityMutationInput, context: EventCommandContext): Promise<AvailabilityCommandResult> {
  return withEventTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId); await lockedEvent(client, input.eventId, context.actorMemberId)
    const normalized = normalizeRanges(input.ranges)
    const replay = await existingCommand<AvailabilityCommandResult>(client, context, input.commandId, 'availability-submit', payload({ eventId: input.eventId, participationId: input.participationId, ranges: normalized, roundId: input.roundId })); if (replay) return replay
    const value = await current(client, input.eventId, context.actorMemberId); await ensureCurrent(value, input.roundId); if (value.participationId !== input.participationId) throw new EventError('Current participation is unavailable.'); normalizeAvailabilityRanges(normalized, { startsAt: value.periodStartsAt, endsAt: value.periodEndsAt })
    if (normalized.length > 0 && !hasSufficientAvailabilityDuration(normalized, value.durationMinutes, new Date())) throw new EventError('Availability is shorter than the play duration.')
    const saved = await response(client, input.roundId, value.participationId); await replaceRanges(client, saved.id, 'draft', normalized); await replaceRanges(client, saved.id, 'submitted', normalized)
    await client.query('UPDATE availability_responses SET submitted_at=now(),draft_updated_at=now() WHERE id=$1', [saved.id])
    const result = { eventId: input.eventId, roundId: input.roundId, submittedAt: new Date().toISOString() }; await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}

type SubmittedRange = { readonly participationId: string; readonly startAt: Date; readonly endAt: Date }
export function commonAvailabilityWindows(input: { readonly ranges: readonly SubmittedRange[]; readonly participationIds: readonly string[]; readonly durationMinutes: number; readonly now?: Date }): readonly AvailabilityRange[] {
  if (input.participationIds.length === 0 || input.durationMinutes <= 0) return []
  const requestedNow = input.now ?? new Date(); const now = new Date(Math.ceil(requestedNow.getTime() / slotMilliseconds) * slotMilliseconds); const byPerson = new Map<string, SubmittedRange[]>()
  for (const id of input.participationIds) byPerson.set(id, [])
  for (const range of input.ranges) byPerson.get(range.participationId)?.push(range)
  if ([...byPerson.values()].some((ranges) => ranges.length === 0)) return []
  let windows = [...byPerson.values()][0]!.map((range) => ({ startAt: new Date(Math.max(range.startAt.getTime(), now.getTime())), endAt: range.endAt })).filter((range) => range.startAt < range.endAt)
  for (const ranges of [...byPerson.values()].slice(1)) {
    const next: { startAt: Date; endAt: Date }[] = []
    for (const left of windows) for (const right of ranges) { const startAt = new Date(Math.max(left.startAt.getTime(), right.startAt.getTime())); const endAt = new Date(Math.min(left.endAt.getTime(), right.endAt.getTime())); if (endAt.getTime() - startAt.getTime() >= input.durationMinutes * 60_000) next.push({ startAt, endAt }) }
    windows = next
  }
  return windows.filter((range) => range.endAt.getTime() - range.startAt.getTime() >= input.durationMinutes * 60_000).map((range) => ({ startAt: range.startAt.toISOString(), endAt: range.endAt.toISOString() }))
}

async function submittedState(client: PoolClient, eventId: string, roundId: string, durationMinutes: number): Promise<{ readonly participationIds: readonly string[]; readonly submittedCount: number; readonly complete: boolean; readonly windows: readonly AvailabilityRange[] }> {
  const participants = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND left_at IS NULL ORDER BY id', [eventId])
  const ids = participants.rows.map((row) => row.id)
  const ranges = await client.query<SubmittedRange>(`SELECT ar.participation_id AS "participationId",a.starts_at AS "startAt",a.ends_at AS "endAt" FROM availability_responses ar
    JOIN availability_ranges a ON a.response_id=ar.id AND a.kind='submitted' WHERE ar.round_id=$1`, [roundId])
  const submitted = await client.query<{ readonly participationId: string }>(`SELECT a.participation_id AS "participationId" FROM availability_responses a
    JOIN event_participations p ON p.id=a.participation_id AND p.event_id=$1 AND p.left_at IS NULL
    WHERE a.round_id=$2 AND a.submitted_at IS NOT NULL`, [eventId, roundId])
  const complete = submitted.rows.length === ids.length && submitted.rows.every((row) => ids.includes(row.participationId))
  if (!complete) return { participationIds: ids, submittedCount: submitted.rows.length, complete: false, windows: [] }
  return { participationIds: ids, submittedCount: submitted.rows.length, complete: true, windows: commonAvailabilityWindows({ ranges: ranges.rows, participationIds: ids, durationMinutes }) }
}

export async function setAvailabilityDeadline(input: { readonly commandId: string; readonly eventId: string; readonly roundId: string; readonly deadlineAt: string }, context: EventCommandContext): Promise<AvailabilityDeadlineResult> {
  return withEventTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId); const event = await lockedEvent(client, input.eventId, context.actorMemberId); const deadlineAt = parseOffsetIso(input.deadlineAt)
    const replay = await existingCommand<AvailabilityDeadlineResult>(client, context, input.commandId, 'availability-deadline', payload({ deadlineAt: deadlineAt.toISOString(), eventId: input.eventId, roundId: input.roundId })); if (replay) return replay
    if (event.hostMemberId !== context.actorMemberId || event.currentRoundId !== input.roundId || event.phase !== 'availability' || deadlineAt <= new Date()) throw new EventError('Availability deadline cannot be changed.')
    await client.query('UPDATE availability_rounds SET deadline_at=$2 WHERE id=$1', [input.roundId, deadlineAt])
    await client.query(`UPDATE notification_outbox n SET expires_at=$2,updated_at=now()
      FROM event_participations p LEFT JOIN availability_responses a ON a.round_id=$3 AND a.participation_id=p.id
      WHERE n.kind='availability-request.v1' AND n.semantic_key='round:' || $3::text || ':participation:' || p.id::text AND p.event_id=$1 AND p.left_at IS NULL AND a.submitted_at IS NULL AND n.state IN ('scheduled','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind','leased')`, [input.eventId, deadlineAt, input.roundId])
    await client.query(`UPDATE notification_outbox n SET state='scheduled',failure_code=NULL,next_attempt_at=now(),expires_at=$2,updated_at=now()
      FROM event_participations p LEFT JOIN availability_responses a ON a.round_id=$3 AND a.participation_id=p.id
      WHERE n.kind='availability-request.v1' AND n.semantic_key='round:' || $3::text || ':participation:' || p.id::text AND p.event_id=$1 AND p.left_at IS NULL AND a.submitted_at IS NULL AND n.state='cancelled' AND n.failure_code='expired'`, [input.eventId, deadlineAt, input.roundId])
    const result = { eventId: input.eventId, roundId: input.roundId, deadlineAt: deadlineAt.toISOString() }; await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}

export async function changeAvailabilityPeriod(input: { readonly commandId: string; readonly eventId: string; readonly roundId: string; readonly period: EventPeriodInput }, context: EventCommandContext): Promise<AvailabilityDeadlineResult> {
  const nextPeriod = periodFor(input.period)
  return withEventTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId); const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const replay = await existingCommand<AvailabilityDeadlineResult>(client, context, input.commandId, 'availability-period', payload({ eventId: input.eventId, period: { endsAt: nextPeriod.endsAt.toISOString(), kind: nextPeriod.kind, startsAt: nextPeriod.startsAt.toISOString() }, roundId: input.roundId })); if (replay) return replay
    if (event.hostMemberId !== context.actorMemberId || event.currentRoundId !== input.roundId || event.phase !== 'availability' || nextPeriod.endsAt <= new Date()) throw new EventError('Availability period cannot be changed.')
    const value = await current(client, input.eventId, context.actorMemberId); if (event.durationMinutes > (nextPeriod.endsAt.getTime() - nextPeriod.startsAt.getTime()) / 60_000) throw new EventError('Event period is unavailable.')
    if (value.periodStartsAt.getTime() === nextPeriod.startsAt.getTime() && value.periodEndsAt.getTime() === nextPeriod.endsAt.getTime()) throw new EventError('Availability period is unchanged.')
    const state = await submittedState(client, input.eventId, input.roundId, value.durationMinutes); if (state.participationIds.length === 0 || !state.complete || state.windows.length > 0) throw new EventError('Availability period cannot be changed.')
    const prior = await client.query<{ readonly participationId: string; readonly startAt: Date; readonly endAt: Date }>(`SELECT ar.participation_id AS "participationId",r.starts_at AS "startAt",r.ends_at AS "endAt" FROM availability_responses ar JOIN availability_ranges r ON r.response_id=ar.id AND r.kind='draft' WHERE ar.round_id=$1`, [input.roundId])
    const deadlineAt = new Date(Date.now() + roundLifetimeMilliseconds); const created = await client.query<{ readonly id: string }>('INSERT INTO availability_rounds (event_id,deadline_at) VALUES ($1,$2) RETURNING id', [input.eventId, deadlineAt]); const nextRoundId = created.rows[0]!.id
    await client.query('UPDATE availability_rounds SET closed_at=now() WHERE id=$1', [input.roundId]); await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code='round_replaced',lease_token=NULL,lease_expires_at=NULL,updated_at=now()
      WHERE kind='availability-request.v1' AND semantic_key LIKE 'round:' || $1::text || ':%' AND state NOT IN ('delivered','cancelled')`, [input.roundId]); await client.query('UPDATE events SET period_kind=$2,period_starts_at=$3,period_ends_at=$4,current_round_id=$5,updated_at=now() WHERE id=$1', [input.eventId, nextPeriod.kind, nextPeriod.startsAt, nextPeriod.endsAt, nextRoundId])
    for (const participationId of state.participationIds) { const saved = await response(client, nextRoundId, participationId); const clipped = prior.rows.filter((range) => range.participationId === participationId).map((range) => ({ startAt: new Date(Math.max(range.startAt.getTime(), nextPeriod.startsAt.getTime())).toISOString(), endAt: new Date(Math.min(range.endAt.getTime(), nextPeriod.endsAt.getTime())).toISOString() })).filter((range) => range.startAt < range.endAt); await replaceRanges(client, saved.id, 'draft', clipped) }
    await enqueueAvailability(client, nextRoundId, deadlineAt); const result = { eventId: input.eventId, roundId: nextRoundId, deadlineAt: deadlineAt.toISOString() }; await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}

async function submissionRoster(client: PoolClient, eventId: string, roundId: string, hostId: string) {
  const { rows } = await client.query<AvailabilityParticipantStatus>(`
    SELECT p.id AS "participationId", p.member_id=$3 AS "isHost", a.submitted_at IS NOT NULL AS submitted,
      json_build_object('id', m.id, 'displayName', m.display_name, 'profileImageUrl', m.profile_image_url) AS member
    FROM event_participations p JOIN members m ON m.id=p.member_id
    LEFT JOIN availability_responses a ON a.participation_id=p.id AND a.round_id=$2
    WHERE p.event_id=$1 AND p.left_at IS NULL ORDER BY p.joined_at, p.id`, [eventId, roundId, hostId])
  return rows
}

export async function getAvailability(actorMemberId: string, input: { readonly eventId: string; readonly roundId?: string }): Promise<AvailabilityView | undefined> {
  return read(async (client) => {
    await activeMember(client, actorMemberId)
    const event = await client.query<{ readonly id: string; readonly appId: number; readonly gameName: string | null; readonly imageUrl: string | null; readonly hostMemberId: string; readonly phase: string; readonly roundId: string | null; readonly deadlineAt: Date | null; readonly closedAt: Date | null; readonly durationMinutes: number; readonly periodKind: 'day' | 'week' | 'month' | 'undecided'; readonly periodStartsAt: Date | null; readonly periodEndsAt: Date | null }>(`SELECT e.id,e.game_app_id AS "appId",g.name AS "gameName",g.image_url AS "imageUrl",e.host_member_id AS "hostMemberId",e.phase,e.current_round_id AS "roundId",r.deadline_at AS "deadlineAt",r.closed_at AS "closedAt",e.duration_minutes AS "durationMinutes",e.period_kind AS "periodKind",e.period_starts_at AS "periodStartsAt",e.period_ends_at AS "periodEndsAt" FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id LEFT JOIN availability_rounds r ON r.id=e.current_round_id WHERE e.id=$1 AND e.removed_at IS NULL AND e.workspace_id=(SELECT workspace_id FROM members WHERE id=$2)`, [input.eventId, actorMemberId])
    const value = event.rows[0]
    if (!value || value.periodKind === 'undecided' || !value.periodStartsAt || !value.periodEndsAt || !value.roundId || !value.deadlineAt) return undefined
    const summary: AvailabilityEventSummary = { eventId: value.id, game: { appId: value.appId, name: value.gameName, imageUrl: value.imageUrl }, period: { kind: value.periodKind, startsAt: value.periodStartsAt.toISOString(), endsAt: value.periodEndsAt.toISOString() }, durationMinutes: value.durationMinutes, isHost: value.hostMemberId === actorMemberId }
    if (value.phase !== 'availability' || value.closedAt) return undefined
    if (input.roundId && input.roundId !== value.roundId) return { ...summary, status: 'stale', requestedRoundId: input.roundId, currentRoundId: value.roundId, participant: false }
    const mine = await client.query<{ readonly participationId: string; readonly submittedAt: Date | null }>('SELECT p.id AS "participationId",a.submitted_at AS "submittedAt" FROM event_participations p LEFT JOIN availability_responses a ON a.participation_id=p.id AND a.round_id=$2 WHERE p.event_id=$1 AND p.member_id=$3 AND p.left_at IS NULL', [input.eventId, value.roundId, actorMemberId])
    if (!mine.rows[0]) return { ...summary, status: 'forbidden', currentRoundId: value.roundId, participant: false }
    const ranges = await client.query<{ readonly kind: string; readonly startAt: Date; readonly endAt: Date }>('SELECT r.kind,r.starts_at AS "startAt",r.ends_at AS "endAt" FROM availability_responses a JOIN availability_ranges r ON r.response_id=a.id WHERE a.round_id=$1 AND a.participation_id=$2 ORDER BY r.starts_at', [value.roundId, mine.rows[0].participationId])
    const state = await submittedState(client, input.eventId, value.roundId, value.durationMinutes)
    const allSubmittedWithoutCandidate = state.complete && state.windows.length === 0
    const participants = summary.isHost ? await submissionRoster(client, input.eventId, value.roundId, actorMemberId) : []
    const requestOpen = value.deadlineAt > new Date()
    return { ...summary, status: 'current', roundId: value.roundId, deadlineAt: value.deadlineAt.toISOString(), participationId: mine.rows[0].participationId, participant: true, submittedAt: mine.rows[0].submittedAt?.toISOString() ?? null, draftRanges: ranges.rows.filter((row) => row.kind === 'draft').map((row) => ({ startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() })), submittedRanges: ranges.rows.filter((row) => row.kind === 'submitted').map((row) => ({ startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() })), participants, respondedCount: state.submittedCount, requiredCount: state.participationIds.length, commonWindows: state.complete ? state.windows : [], actions: { canSave: requestOpen, canSubmit: requestOpen, canCancel: summary.isHost, canChangeDeadline: summary.isHost, canChangePeriod: summary.isHost && allSubmittedWithoutCandidate, canPropose: summary.isHost && state.complete && state.windows.length > 0 } }
  })
}
export async function listAvailabilityRequests(actorMemberId: string): Promise<readonly AvailabilityRequest[]> {
  return read(async (client) => {
    await activeMember(client, actorMemberId)
    const result = await client.query<Omit<AvailabilityRequest, 'deadlineAt' | 'period'> & {
      deadlineAt: Date; periodKind: Period['kind']; startsAt: Date; endsAt: Date
    }>(`SELECT e.id AS "eventId", r.id AS "roundId", r.deadline_at AS "deadlineAt",
        g.name AS "gameName", host.display_name AS "hostName",
        e.period_kind AS "periodKind", e.period_starts_at AS "startsAt", e.period_ends_at AS "endsAt",
        count(*) OVER (PARTITION BY g.name, host.display_name, e.period_kind, e.period_starts_at, e.period_ends_at) > 1 AS "showReference"
      FROM events e
      JOIN availability_rounds r ON r.id = e.current_round_id AND r.event_id = e.id
      JOIN event_participations p ON p.event_id = e.id AND p.member_id = $1 AND p.left_at IS NULL
      JOIN members host ON host.id = e.host_member_id
      JOIN game_catalog g ON g.app_id = e.game_app_id
      WHERE e.phase = 'availability' AND r.closed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM availability_responses a
          WHERE a.round_id = r.id AND a.participation_id = p.id AND a.submitted_at IS NOT NULL)
      ORDER BY r.deadline_at, e.id`, [actorMemberId])
    return result.rows.map(({ deadlineAt, periodKind, startsAt, endsAt, ...request }) => ({
      ...request,
      deadlineAt: deadlineAt.toISOString(),
      period: { kind: periodKind, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
    }))
  })
}
