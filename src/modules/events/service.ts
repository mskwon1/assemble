import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { enqueueNotification } from '../notifications/service.js'

const commandIdPattern = /^[A-Za-z0-9_:-]{1,128}$/
const kstOffsetMilliseconds = 9 * 60 * 60 * 1000
const roundLifetimeMilliseconds = 24 * 60 * 60 * 1000
const noticeLifetimeMilliseconds = 24 * 60 * 60 * 1000
const maximumPostgresInteger = 2_147_483_647

export class EventError extends Error {}
export type EventPhase = 'uncoordinated' | 'availability' | 'cancelled'
export type EventPeriodInput = { readonly kind: 'week'; readonly monday: string } | { readonly kind: 'month'; readonly year: number; readonly month: number }
export type CreateEventInput = { readonly commandId: string; readonly gameAppId: number; readonly period: EventPeriodInput; readonly minimum: number; readonly capacity: number; readonly durationMinutes: number }
export type EventCommandContext = { readonly actorMemberId: string; readonly client?: PoolClient }
export type EventCommandResult = { readonly eventId: string; readonly phase: EventPhase; readonly recruitmentStatus: 'open' | 'closed' }
export type EventSummary = { readonly id: string; readonly game: { readonly appId: number; readonly name: string | null; readonly imageUrl: string | null }; readonly host: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly period: { readonly kind: 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }; readonly minimum: number; readonly capacity: number; readonly durationMinutes: number; readonly recruitmentStatus: 'open' | 'closed'; readonly phase: EventPhase; readonly participantCount: number; readonly joined: boolean; readonly canJoin: boolean; readonly canLeave: boolean; readonly canClose: boolean; readonly canCancel: boolean; readonly currentRoundId: string | null; readonly createdAt: string; readonly cancelledAt: string | null }
export type EventDetail = EventSummary & { readonly participants: readonly { readonly id: string; readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly joinedAt: string; readonly isHost: boolean }[] }

type Period = { readonly kind: 'week' | 'month'; readonly startsAt: Date; readonly endsAt: Date }
type EventRow = { readonly id: string; readonly hostMemberId: string; readonly recruitmentStatus: 'open' | 'closed'; readonly phase: EventPhase; readonly capacity: number; readonly currentRoundId: string | null }

function appPool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = appPool(); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function transaction<T>(client: PoolClient, operation: () => Promise<T>): Promise<T> { await client.query('BEGIN'); try { const result = await operation(); await client.query('COMMIT'); return result } catch (error) { await client.query('ROLLBACK'); throw error } }
async function useTransaction<T>(context: EventCommandContext, operation: (client: PoolClient) => Promise<T>): Promise<T> { return context.client ? operation(context.client) : withPool((client) => transaction(client, () => operation(client))) }

function requireCommandId(commandId: string): void { if (!commandIdPattern.test(commandId)) throw new EventError('Command ID is invalid.') }
function dateAtKstMidnight(year: number, monthIndex: number, day: number): Date {
  const date = new Date(Date.UTC(year, monthIndex, day) - kstOffsetMilliseconds)
  if (Number.isNaN(date.getTime())) throw new EventError('Period date is invalid.')
  return date
}
function validDate(year: number, monthIndex: number, day: number): boolean { const date = new Date(Date.UTC(year, monthIndex, day)); return date.getUTCFullYear() === year && date.getUTCMonth() === monthIndex && date.getUTCDate() === day }
function periodFor(input: EventPeriodInput): Period {
  const candidate = input as { readonly kind?: unknown; readonly monday?: unknown; readonly year?: unknown; readonly month?: unknown }
  if (candidate.kind === 'week') {
    if (typeof candidate.monday !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.monday)) throw new EventError('Week must be an ISO Monday.')
    const [year, month, day] = candidate.monday.split('-').map(Number)
    if (!validDate(year!, month! - 1, day!)) throw new EventError('Week date is invalid.')
    const startsAt = dateAtKstMidnight(year!, month! - 1, day!)
    if (new Date(startsAt.getTime() + kstOffsetMilliseconds).getUTCDay() !== 1) throw new EventError('Week must start on Monday.')
    return { kind: 'week', startsAt, endsAt: new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1000) }
  }
  if (candidate.kind !== 'month' || typeof candidate.year !== 'number' || typeof candidate.month !== 'number' || !Number.isInteger(candidate.year) || !Number.isInteger(candidate.month) || candidate.year < 1 || candidate.year > 9999 || candidate.month < 1 || candidate.month > 12) throw new EventError('Month is invalid.')
  const startsAt = dateAtKstMidnight(candidate.year, candidate.month - 1, 1)
  return { kind: 'month', startsAt, endsAt: dateAtKstMidnight(candidate.year, candidate.month, 1) }
}
export function validateEventPeriod(input: EventPeriodInput): { readonly kind: 'week' | 'month'; readonly startsAt: string; readonly endsAt: string } {
  const period = periodFor(input)
  return { kind: period.kind, startsAt: period.startsAt.toISOString(), endsAt: period.endsAt.toISOString() }
}
function validateCreate(input: CreateEventInput): Period {
  requireCommandId(input.commandId)
  if (!Number.isSafeInteger(input.gameAppId) || input.gameAppId <= 0 || input.gameAppId > maximumPostgresInteger || !Number.isSafeInteger(input.minimum) || input.minimum <= 0 || input.minimum > maximumPostgresInteger || !Number.isSafeInteger(input.capacity) || input.capacity < input.minimum || input.capacity > maximumPostgresInteger || !Number.isSafeInteger(input.durationMinutes) || input.durationMinutes <= 0 || input.durationMinutes > maximumPostgresInteger || input.durationMinutes % 30 !== 0) throw new EventError('Event input is invalid.')
  const period = periodFor(input.period)
  if (input.durationMinutes * 60_000 > period.endsAt.getTime() - period.startsAt.getTime()) throw new EventError('Event period is unavailable.')
  return period
}
function assertPeriodAvailable(period: Period): void { if (period.endsAt <= new Date()) throw new EventError('Event period is unavailable.') }
function stableCreatePayload(input: CreateEventInput, period: Period): string { return JSON.stringify({ capacity: input.capacity, durationMinutes: input.durationMinutes, gameAppId: input.gameAppId, minimum: input.minimum, period: { endsAt: period.endsAt.toISOString(), kind: period.kind, startsAt: period.startsAt.toISOString() } }) }
function stablePayload(value: Record<string, string>): string { return JSON.stringify(value) }
async function assertReady(client: PoolClient, memberId: string): Promise<{ readonly generation: number }> {
  const result = await client.query<{ readonly generation: number }>(`SELECT p.generation FROM members m JOIN discord_delivery_preferences p ON p.member_id=m.id
    WHERE m.id=$1 AND m.status='active' AND p.consent_at IS NOT NULL AND p.confirmed_at IS NOT NULL FOR NO KEY UPDATE OF p`, [memberId])
  if (result.rowCount !== 1) throw new EventError('Discord delivery readiness is required.')
  return result.rows[0]!
}
async function activeMember(client: PoolClient, memberId: string): Promise<void> { const row = await client.query("SELECT 1 FROM members WHERE id=$1 AND status='active' FOR KEY SHARE", [memberId]); if (row.rowCount !== 1) throw new EventError('An active member is required.') }
async function replayOrClaim(client: PoolClient, actorMemberId: string, commandId: string, kind: string, payload: string): Promise<EventCommandResult | undefined> {
  const existing = await client.query<{ readonly kind: string; readonly normalizedPayload: string; readonly result: string }>('SELECT kind, normalized_payload AS "normalizedPayload", result FROM event_commands WHERE actor_member_id=$1 AND command_id=$2 FOR UPDATE', [actorMemberId, commandId])
  if (existing.rowCount) { const row = existing.rows[0]!; if (row.kind !== kind || row.normalizedPayload !== payload) throw new EventError('Command ID was reused with different input.'); return JSON.parse(row.result) as EventCommandResult }
  const claimed = await client.query('INSERT INTO event_commands (actor_member_id,command_id,kind,normalized_payload,result) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (actor_member_id,command_id) DO NOTHING', [actorMemberId, commandId, kind, payload, '{}'])
  if (claimed.rowCount === 0) {
    const concurrent = await client.query<{ readonly kind: string; readonly normalizedPayload: string; readonly result: string }>('SELECT kind, normalized_payload AS "normalizedPayload", result FROM event_commands WHERE actor_member_id=$1 AND command_id=$2 FOR UPDATE', [actorMemberId, commandId])
    const row = concurrent.rows[0]
    if (!row || row.kind !== kind || row.normalizedPayload !== payload) throw new EventError('Command ID was reused with different input.')
    return JSON.parse(row.result) as EventCommandResult
  }
  return undefined
}
async function saveResult(client: PoolClient, actorMemberId: string, commandId: string, result: EventCommandResult): Promise<void> { await client.query('UPDATE event_commands SET result=$3 WHERE actor_member_id=$1 AND command_id=$2', [actorMemberId, commandId, JSON.stringify(result)]) }
async function lockedEvent(client: PoolClient, eventId: string): Promise<EventRow> { const result = await client.query<EventRow>('SELECT id,host_member_id AS "hostMemberId",recruitment_status AS "recruitmentStatus",phase,capacity,current_round_id AS "currentRoundId" FROM events WHERE id=$1 FOR UPDATE', [eventId]); if (result.rowCount !== 1) throw new EventError('Event is unavailable.'); return result.rows[0]! }
async function enqueueAvailability(client: PoolClient, roundId: string, deadlineAt: Date): Promise<void> {
  const members = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p
    JOIN discord_delivery_preferences d ON d.member_id=p.member_id WHERE p.event_id=(SELECT event_id FROM availability_rounds WHERE id=$1) AND p.left_at IS NULL`, [roundId])
  for (const row of members.rows) await enqueueNotification(client, { kind: 'availability-request.v1', payloadVersion: 1, payload: { roundId, participationId: row.participationId }, semanticKey: `round:${roundId}:participation:${row.participationId}`, recipientKey: `member:${row.memberId}`, recipientMemberId: row.memberId, deliveryGeneration: row.generation, scheduledAt: new Date(), expiresAt: deadlineAt })
}
async function beginAvailabilityRound(client: PoolClient, event: EventRow): Promise<EventCommandResult> {
  if (event.recruitmentStatus === 'closed' && event.phase === 'availability' && event.currentRoundId) return { eventId: event.id, phase: 'availability', recruitmentStatus: 'closed' }
  if (event.recruitmentStatus !== 'open' || event.phase !== 'uncoordinated') throw new EventError('Event cannot be closed.')
  const deadlineAt = new Date(Date.now() + roundLifetimeMilliseconds)
  const round = await client.query<{ readonly id: string }>('INSERT INTO availability_rounds (event_id,deadline_at) VALUES ($1,$2) RETURNING id', [event.id, deadlineAt])
  const roundId = round.rows[0]!.id
  await client.query("UPDATE events SET recruitment_status='closed',phase='availability',current_round_id=$2,updated_at=now() WHERE id=$1", [event.id, roundId])
  await enqueueAvailability(client, roundId, deadlineAt)
  return { eventId: event.id, phase: 'availability', recruitmentStatus: 'closed' }
}

export async function createEvent(input: CreateEventInput, context: EventCommandContext): Promise<EventCommandResult> {
  const period = validateCreate(input); const payload = stableCreatePayload(input, period)
  return useTransaction(context, async (client) => {
    await activeMember(client, context.actorMemberId)
    const replay = await replayOrClaim(client, context.actorMemberId, input.commandId, 'create', payload); if (replay) return replay
    assertPeriodAvailable(period)
    await assertReady(client, context.actorMemberId)
    const game = await client.query('SELECT 1 FROM steam_games WHERE app_id=$1 FOR KEY SHARE', [input.gameAppId]); if (game.rowCount !== 1) throw new EventError('Game is unavailable.')
    const created = await client.query<{ readonly id: string }>(`INSERT INTO events (game_app_id,host_member_id,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [input.gameAppId, context.actorMemberId, period.kind, period.startsAt, period.endsAt, input.minimum, input.capacity, input.durationMinutes])
    const eventId = created.rows[0]!.id
    await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, context.actorMemberId])
    const result = input.capacity === 1 ? await beginAvailabilityRound(client, { id: eventId, hostMemberId: context.actorMemberId, recruitmentStatus: 'open', phase: 'uncoordinated', capacity: input.capacity, currentRoundId: null }) : { eventId, phase: 'uncoordinated' as const, recruitmentStatus: 'open' as const }
    await saveResult(client, context.actorMemberId, input.commandId, result); return result
  })
}

async function existingCommand(client: PoolClient, context: EventCommandContext, commandId: string, kind: string, payload: string): Promise<EventCommandResult | undefined> { requireCommandId(commandId); await activeMember(client, context.actorMemberId); const replay = await replayOrClaim(client, context.actorMemberId, commandId, kind, payload); return replay }
export async function joinEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId); const payload = stablePayload({ eventId: input.eventId }); const replay = await existingCommand(client, context, input.commandId, 'join', payload); if (replay) return replay; await assertReady(client, context.actorMemberId); if (event.recruitmentStatus !== 'open' || event.phase !== 'uncoordinated') throw new EventError('Event is closed.'); const current = await client.query<{ readonly count: string }>('SELECT count(*) FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [event.id]); if (Number(current.rows[0]!.count) >= event.capacity) throw new EventError('Event is full.'); await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [event.id, context.actorMemberId]); await client.query('UPDATE events SET participant_version=participant_version+1,updated_at=now() WHERE id=$1', [event.id]); const count = Number(current.rows[0]!.count) + 1; const result = count === event.capacity ? await beginAvailabilityRound(client, event) : { eventId: event.id, phase: 'uncoordinated' as const, recruitmentStatus: 'open' as const }; await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }
export async function closeEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId); const replay = await existingCommand(client, context, input.commandId, 'close', stablePayload({ eventId: input.eventId })); if (replay) return replay; if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can close the event.'); const result = await beginAvailabilityRound(client, event); await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }
export async function leaveEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId); const replay = await existingCommand(client, context, input.commandId, 'leave', stablePayload({ eventId: input.eventId })); if (replay) return replay; if (event.phase === 'cancelled') throw new EventError('Cancelled events cannot be left.'); if (event.hostMemberId === context.actorMemberId) throw new EventError('Host transfer is required before leaving.'); const participation = await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL FOR UPDATE', [event.id, context.actorMemberId]); if (participation.rowCount !== 1) throw new EventError('Current participation is unavailable.'); const participationId = participation.rows[0]!.id; await client.query('UPDATE event_participations SET left_at=now() WHERE id=$1', [participationId]); await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='participation_left',updated_at=now() WHERE state IN ('scheduled','retry_wait','paused_readiness') AND kind='availability-request.v1' AND payload LIKE $1", [`%${participationId}%`]); await client.query('UPDATE events SET participant_version=participant_version+1,updated_at=now() WHERE id=$1', [event.id]); const host = await client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id=$1', [event.hostMemberId]); if (host.rowCount) await enqueueNotification(client, { kind: 'participant-left.v1', payloadVersion: 1, payload: { eventId: event.id, participationId }, semanticKey: `participation:${participationId}`, recipientKey: `current-host:${event.id}`, recipientMemberId: event.hostMemberId, deliveryGeneration: host.rows[0]!.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) }); const result = { eventId: event.id, phase: event.phase, recruitmentStatus: event.recruitmentStatus }; await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }
export async function cancelEvent(input: { readonly commandId: string; readonly eventId: string }, context: EventCommandContext): Promise<EventCommandResult> { return useTransaction(context, async (client) => { const event = await lockedEvent(client, input.eventId); const replay = await existingCommand(client, context, input.commandId, 'cancel', stablePayload({ eventId: input.eventId })); if (replay) return replay; if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can cancel the event.'); if (event.phase === 'cancelled') throw new EventError('Event is already cancelled.'); const cancellation = await client.query<{ readonly id: string }>('INSERT INTO event_cancellations (event_id,cancelled_by_member_id) VALUES ($1,$2) RETURNING id', [event.id, context.actorMemberId]); const cancellationId = cancellation.rows[0]!.id; const recipients = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p JOIN discord_delivery_preferences d ON d.member_id=p.member_id WHERE p.event_id=$1 AND p.left_at IS NULL`, [event.id]); for (const recipient of recipients.rows) { await client.query('INSERT INTO event_cancellation_recipients (cancellation_id,participation_id,member_id) VALUES ($1,$2,$3)', [cancellationId, recipient.participationId, recipient.memberId]); await enqueueNotification(client, { kind: 'event-cancelled.v1', payloadVersion: 1, payload: { cancellationId, participationId: recipient.participationId }, semanticKey: `cancellation:${cancellationId}:participation:${recipient.participationId}`, recipientKey: `member:${recipient.memberId}`, recipientMemberId: recipient.memberId, deliveryGeneration: recipient.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) }) } await client.query(`UPDATE notification_outbox n SET state='cancelled',failure_code='event_cancelled',updated_at=now() WHERE state IN ('scheduled','retry_wait','paused_readiness') AND kind <> 'event-cancelled.v1' AND (payload LIKE $1 OR EXISTS (SELECT 1 FROM availability_rounds r WHERE r.event_id=$2 AND n.semantic_key LIKE 'round:' || r.id::text || ':%'))`, [`%${event.id}%`, event.id]); await client.query("UPDATE events SET recruitment_status='closed',phase='cancelled',cancelled_at=now() WHERE id=$1", [event.id]); const result = { eventId: event.id, phase: 'cancelled' as const, recruitmentStatus: 'closed' as const }; await saveResult(client, context.actorMemberId, input.commandId, result); return result }) }

function eventDto(row: Record<string, unknown>): EventSummary { const participantCount = Number(row.participantCount); const actorMemberId = row.actorMemberId as string | null; const hostMemberId = row.hostMemberId as string; const phase = row.phase as EventPhase; const recruitmentStatus = row.recruitmentStatus as 'open' | 'closed'; const joined = Boolean(row.joined); return { id: row.id as string, game: { appId: row.gameAppId as number, name: row.gameName as string | null, imageUrl: row.imageUrl as string | null }, host: { id: hostMemberId, displayName: row.hostName as string, profileImageUrl: row.hostImageUrl as string | null }, period: { kind: row.periodKind as 'week' | 'month', startsAt: (row.periodStartsAt as Date).toISOString(), endsAt: (row.periodEndsAt as Date).toISOString() }, minimum: row.minimum as number, capacity: row.capacity as number, durationMinutes: row.durationMinutes as number, recruitmentStatus, phase, participantCount, joined, canJoin: recruitmentStatus === 'open' && phase === 'uncoordinated' && !joined && participantCount < (row.capacity as number), canLeave: joined && actorMemberId !== hostMemberId && phase !== 'cancelled', canClose: actorMemberId === hostMemberId && recruitmentStatus === 'open' && phase === 'uncoordinated', canCancel: actorMemberId === hostMemberId && phase !== 'cancelled', currentRoundId: row.currentRoundId as string | null, createdAt: (row.createdAt as Date).toISOString(), cancelledAt: (row.cancelledAt as Date | null)?.toISOString() ?? null } }
const eventSelect = `SELECT e.id,e.game_app_id AS "gameAppId",g.name AS "gameName",g.image_url AS "imageUrl",e.host_member_id AS "hostMemberId",h.display_name AS "hostName",h.profile_image_url AS "hostImageUrl",e.period_kind AS "periodKind",e.period_starts_at AS "periodStartsAt",e.period_ends_at AS "periodEndsAt",e.minimum,e.capacity,e.duration_minutes AS "durationMinutes",e.recruitment_status AS "recruitmentStatus",e.phase,e.current_round_id AS "currentRoundId",e.created_at AS "createdAt",e.cancelled_at AS "cancelledAt",$1::uuid AS "actorMemberId",count(p.id) FILTER (WHERE p.left_at IS NULL) AS "participantCount",bool_or(p.member_id=$1 AND p.left_at IS NULL) AS joined FROM events e JOIN steam_games g ON g.app_id=e.game_app_id JOIN members h ON h.id=e.host_member_id LEFT JOIN event_participations p ON p.event_id=e.id`
async function listWith(client: PoolClient, actorMemberId: string, suffix: string, values: unknown[] = []): Promise<readonly EventSummary[]> { await activeMember(client, actorMemberId); const query = `${eventSelect} ${suffix} GROUP BY e.id,g.app_id,h.id ORDER BY e.created_at DESC`; return (await client.query(query, [actorMemberId, ...values])).rows.map((row) => eventDto(row)) }
export async function listEvents(actorMemberId: string): Promise<readonly EventSummary[]> { return withPool((client) => listWith(client, actorMemberId, 'WHERE e.phase <> \'cancelled\'')) }
export async function listMyEvents(actorMemberId: string): Promise<readonly EventSummary[]> { return withPool((client) => listWith(client, actorMemberId, 'WHERE EXISTS (SELECT 1 FROM event_participations mine WHERE mine.event_id=e.id AND mine.member_id=$1 AND mine.left_at IS NULL)')) }
export async function getEventDetail(actorMemberId: string, eventId: string): Promise<EventDetail | undefined> { return withPool(async (client) => { const summary = (await listWith(client, actorMemberId, 'WHERE e.id=$2', [eventId]))[0]; if (!summary) return undefined; const people = await client.query<{ readonly id: string; readonly memberId: string; readonly displayName: string; readonly profileImageUrl: string | null; readonly joinedAt: Date }>('SELECT p.id,p.member_id AS "memberId",m.display_name AS "displayName",m.profile_image_url AS "profileImageUrl",p.joined_at AS "joinedAt" FROM event_participations p JOIN members m ON m.id=p.member_id WHERE p.event_id=$1 AND p.left_at IS NULL ORDER BY p.joined_at', [eventId]); return { ...summary, participants: people.rows.map((person) => ({ id: person.id, member: { id: person.memberId, displayName: person.displayName, profileImageUrl: person.profileImageUrl }, joinedAt: person.joinedAt.toISOString(), isHost: person.memberId === summary.host.id })) } }) }
