import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule } from '../src/modules/events/proposals.js'
import { cancelEvent, closeEvent, createEvent, joinEvent, leaveEvent, reopenRecruitment } from '../src/modules/events/service.js'
import { getHostTransfer, listHostTransferRequests, requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T04:00:00+00:00' }]

type Person = { readonly id: string }
type Fixture = { readonly eventId: string; readonly host: Person; readonly target: Person; readonly other: Person; readonly participations: readonly string[] }

async function db<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString }); const client = await pool.connect()
  try { return await fn(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Host transfer fixture')")
  })
}

async function person(name: string): Promise<Person> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `subject-${userId}`, name])
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id])
    return result.rows[0]!
  })
}

async function fixture(people = 3): Promise<Fixture> {
  const host = await person('host'); const target = await person('target'); const other = people === 3 ? await person('other') : target
  const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: people, durationMinutes: 60 }, { actorMemberId: host.id })
  await joinEvent({ commandId: `join-target:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: target.id })
  if (people === 3) await joinEvent({ commandId: `join-other:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: other.id })
  const participations = await db(async (client) => Promise.all([host, target, other].slice(0, people).map(async (member) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, member.id])).rows[0]!.id)))
  return { eventId: event.eventId, host, target, other, participations }
}

async function openFixture(): Promise<Fixture> {
  const host = await person('open-host'); const target = await person('open-target'); const other = await person('open-other')
  const event = await createEvent({ commandId: `create-open:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host.id })
  await joinEvent({ commandId: `join-open-target:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: target.id })
  const participations = await db(async (client) => Promise.all([host, target].map(async (member) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, member.id])).rows[0]!.id)))
  return { eventId: event.eventId, host, target, other, participations }
}

async function snapshot(eventId: string): Promise<{ readonly state: unknown; readonly rounds: unknown; readonly proposals: unknown; readonly votes: unknown; readonly reminders: unknown }> {
  return db(async (client) => (await client.query<{ readonly state: unknown; readonly rounds: unknown; readonly proposals: unknown; readonly votes: unknown; readonly reminders: unknown }>(`SELECT jsonb_build_object('phase',e.phase,'recruitment',e.recruitment_status,'round',e.current_round_id,'proposal',e.current_proposal_id,'participantVersion',e.participant_version) AS state, (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM availability_rounds r WHERE r.event_id=e.id) AS rounds, (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM event_schedule_proposals p WHERE p.event_id=e.id) AS proposals, (SELECT jsonb_agg(to_jsonb(v) ORDER BY v.id) FROM proposal_responses v JOIN event_schedule_proposals p ON p.id=v.proposal_id WHERE p.event_id=e.id) AS votes, (SELECT jsonb_agg(to_jsonb(n) ORDER BY n.id) FROM notification_outbox n WHERE n.kind='schedule-reminder.v1' AND n.payload::jsonb ->> 'eventId'=e.id::text) AS reminders FROM events e WHERE e.id=$1`, [eventId])).rows[0]!)
}

async function proposalFixture(value: Fixture) {
  await closeEvent({ commandId: `close:${randomUUID()}`, eventId: value.eventId }, { actorMemberId: value.host.id })
  const round = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [value.eventId])).rows[0]!.id)
  await submitAvailability({ commandId: `host-availability:${randomUUID()}`, eventId: value.eventId, roundId: round, participationId: value.participations[0]!, ranges: range }, { actorMemberId: value.host.id })
  await submitAvailability({ commandId: `target-availability:${randomUUID()}`, eventId: value.eventId, roundId: round, participationId: value.participations[1]!, ranges: range }, { actorMemberId: value.target.id })
  const proposal = await proposeSchedule({ commandId: `propose:${randomUUID()}`, eventId: value.eventId, roundId: round, startAt: range[0]!.startAt }, { actorMemberId: value.host.id })
  if (!('proposalId' in proposal)) throw new Error('pending proposal expected')
  return { round, proposal }
}

describe('host transfer commands (real PostgreSQL)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterEach(() => vi.useRealTimers())
  afterAll(reset)

  it('keeps the old host authoritative while pending, transfers exactly once on exact target acceptance, then permits the former host to leave', async () => {
    const value = await fixture()
    const pending = await requestHostTransfer({ commandId: 'request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await expect(closeEvent({ commandId: 'old-close', eventId: value.eventId }, { actorMemberId: value.target.id })).rejects.toThrow('Only the host')
    await expect(leaveEvent({ commandId: 'old-leave-before', eventId: value.eventId }, { actorMemberId: value.host.id })).rejects.toThrow('Host transfer')
    const accepted = await respondHostTransfer({ commandId: 'accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })
    expect(accepted).toEqual({ eventId: value.eventId, transferId: pending.transferId, status: 'accepted' })
    await expect(closeEvent({ commandId: 'former-host-close', eventId: value.eventId }, { actorMemberId: value.host.id })).rejects.toThrow('Only the host')
    await expect(closeEvent({ commandId: 'new-host-close', eventId: value.eventId }, { actorMemberId: value.target.id })).resolves.toMatchObject({ phase: 'availability', recruitmentStatus: 'closed' })
    await expect(leaveEvent({ commandId: 'former-host-leave', eventId: value.eventId }, { actorMemberId: value.host.id })).resolves.toMatchObject({ eventId: value.eventId })
    await expect(db(async (client) => (await client.query<{ readonly host: string; readonly current: string; readonly oldLeft: boolean }>(`SELECT e.host_member_id AS host,(SELECT count(*)::text FROM event_participations p WHERE p.event_id=e.id AND p.left_at IS NULL AND p.member_id=e.host_member_id) AS current,(SELECT left_at IS NOT NULL FROM event_participations WHERE event_id=e.id AND member_id=$2) AS "oldLeft" FROM events e WHERE e.id=$1`, [value.eventId, value.host.id])).rows[0]!)).resolves.toEqual({ host: value.target.id, current: '1', oldLeft: true })
  })

  it('rejects self, nonparticipant, other-actor, replaced, rejected, and cancelled requests without changing host', async () => {
    const value = await fixture(); const outsider = await person('outsider')
    await expect(requestHostTransfer({ commandId: 'self', eventId: value.eventId, targetParticipationId: value.participations[0]! }, { actorMemberId: value.host.id })).rejects.toThrow('Transfer target')
    await expect(requestHostTransfer({ commandId: 'outsider-target', eventId: value.eventId, targetParticipationId: randomUUID() }, { actorMemberId: value.host.id })).rejects.toThrow('Transfer target')
    await expect(requestHostTransfer({ commandId: 'other-actor', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.other.id })).rejects.toThrow('Only the host')
    const first = await requestHostTransfer({ commandId: 'first', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    const replacement = await requestHostTransfer({ commandId: 'replacement', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id })
    await expect(respondHostTransfer({ commandId: 'old-accept', eventId: value.eventId, transferId: first.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('no longer available')
    await expect(respondHostTransfer({ commandId: 'wrong-target', eventId: value.eventId, transferId: replacement.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('no longer available')
    await expect(respondHostTransfer({ commandId: 'reject', eventId: value.eventId, transferId: replacement.transferId, answer: 'reject' }, { actorMemberId: value.other.id })).resolves.toMatchObject({ status: 'rejected' })
    expect((await db(async (client) => client.query<{ readonly host: string; readonly states: string }>(`SELECT host_member_id AS host,(SELECT string_agg(status,',' ORDER BY created_at) FROM event_host_transfers WHERE event_id=$1) AS states FROM events WHERE id=$1`, [value.eventId]))).rows[0]).toEqual({ host: value.host.id, states: 'superseded,rejected' })
    await expect(getHostTransfer(outsider.id, { eventId: value.eventId, transferId: first.transferId })).resolves.toEqual({ status: 'forbidden' })
  })

  it('rejects an inactive target and exposes detail only to the current host or the exact stored target', async () => {
    const value = await fixture()
    await db((client) => client.query("UPDATE members SET status='inactive' WHERE id=$1", [value.target.id]))
    await expect(requestHostTransfer({ commandId: 'inactive-target', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })).rejects.toThrow('Transfer target')
    await db((client) => client.query("UPDATE members SET status='active' WHERE id=$1", [value.target.id]))
    const pending = await requestHostTransfer({ commandId: 'acl-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await respondHostTransfer({ commandId: 'acl-accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })
    await expect(getHostTransfer(value.host.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toEqual({ status: 'forbidden' })
    await expect(getHostTransfer(value.target.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toMatchObject({ status: 'stale', canRespond: false })
    await expect(getHostTransfer(value.other.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toEqual({ status: 'forbidden' })
  })

  it('cancels a pending request when the current host cancels the event without changing the host beforehand', async () => {
    const value = await fixture(); const pending = await requestHostTransfer({ commandId: 'cancel-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await cancelEvent({ commandId: 'cancel-event', eventId: value.eventId }, { actorMemberId: value.host.id })
    await expect(respondHostTransfer({ commandId: 'accept-cancelled', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('no longer available')
    await expect(db(async (client) => (await client.query<{ readonly phase: string; readonly host: string; readonly status: string }>('SELECT e.phase,e.host_member_id AS host,(SELECT status FROM event_host_transfers WHERE id=$2) AS status FROM events e WHERE e.id=$1', [value.eventId, pending.transferId])).rows[0]!)).resolves.toEqual({ phase: 'cancelled', host: value.host.id, status: 'cancelled' })
  })

  it('replays an exact request and response after later state changes, but rejects changed payload reuse and stale IDs', async () => {
    const value = await fixture(); const request = { commandId: 'stable-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }
    const first = await requestHostTransfer(request, { actorMemberId: value.host.id })
    await expect(requestHostTransfer(request, { actorMemberId: value.host.id })).resolves.toEqual(first)
    await expect(requestHostTransfer({ ...request, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id })).rejects.toThrow('reused')
    const response = { commandId: 'stable-answer', eventId: value.eventId, transferId: first.transferId, answer: 'accept' as const }
    const accepted = await respondHostTransfer(response, { actorMemberId: value.target.id })
    await closeEvent({ commandId: 'advance', eventId: value.eventId }, { actorMemberId: value.target.id })
    await expect(respondHostTransfer(response, { actorMemberId: value.target.id })).resolves.toEqual(accepted)
    await expect(respondHostTransfer({ ...response, answer: 'reject' }, { actorMemberId: value.target.id })).rejects.toThrow('reused')
    await expect(respondHostTransfer({ commandId: 'new-command-old-id', eventId: value.eventId, transferId: first.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('no longer available')
  })

  it('does not let request-DM TTL expire the pending web request or prevent a readiness-withdrawn target from responding', async () => {
    await vi.useFakeTimers({ now: new Date('2099-01-05T00:00:00Z'), toFake: ['Date'] })
    const value = await fixture(); const pending = await requestHostTransfer({ commandId: 'ttl', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await db((client) => client.query('UPDATE notification_outbox SET expires_at=$2 WHERE kind=\'host-transfer-request.v1\' AND payload::jsonb ->> \'transferId\'=$1', [pending.transferId, '2099-01-05T01:00:00Z']))
    vi.setSystemTime(new Date('2099-01-06T02:00:00Z'))
    await db((client) => client.query('UPDATE discord_delivery_preferences SET consent_at=NULL,confirmed_at=NULL WHERE member_id=$1', [value.target.id]))
    await expect(getHostTransfer(value.target.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toMatchObject({ status: 'current', canRespond: true })
    await expect(listHostTransferRequests(value.target.id)).resolves.toEqual([expect.objectContaining({ transferId: pending.transferId })])
    await expect(respondHostTransfer({ commandId: 'web-after-ttl', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).resolves.toMatchObject({ status: 'accepted' })
  })

  it('rolls back request and acceptance atomically when their outbox inserts fail, leaving no transfer, host change, job, or receipt', async () => {
    const value = await fixture()
    await db(async (client) => { await client.query("CREATE FUNCTION fail_transfer_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind IN ('host-transfer-request.v1','host-changed.v1') THEN RAISE EXCEPTION 'transfer outbox failure'; END IF; RETURN NEW; END $$"); await client.query('CREATE TRIGGER fail_transfer_outbox BEFORE INSERT ON notification_outbox FOR EACH ROW EXECUTE FUNCTION fail_transfer_outbox()') })
    try {
      await expect(requestHostTransfer({ commandId: 'request-rollback', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })).rejects.toThrow('transfer outbox failure')
      await expect(db(async (client) => (await client.query<{ readonly transfers: string; readonly receipts: string; readonly jobs: string }>(`SELECT (SELECT count(*)::text FROM event_host_transfers WHERE event_id=$1) AS transfers,(SELECT count(*)::text FROM event_commands WHERE command_id='request-rollback') AS receipts,(SELECT count(*)::text FROM notification_outbox WHERE kind='host-transfer-request.v1' AND payload::jsonb ->> 'eventId'=$1::text) AS jobs`, [value.eventId])).rows[0]!)).resolves.toEqual({ transfers: '0', receipts: '0', jobs: '0' })
    } finally { await db(async (client) => { await client.query('DROP TRIGGER IF EXISTS fail_transfer_outbox ON notification_outbox'); await client.query('DROP FUNCTION IF EXISTS fail_transfer_outbox()') }) }
    const pending = await requestHostTransfer({ commandId: 'request-after-trigger', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await db(async (client) => { await client.query("CREATE FUNCTION fail_host_changed_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='host-changed.v1' THEN RAISE EXCEPTION 'host changed outbox failure'; END IF; RETURN NEW; END $$"); await client.query('CREATE TRIGGER fail_host_changed_outbox BEFORE INSERT ON notification_outbox FOR EACH ROW EXECUTE FUNCTION fail_host_changed_outbox()') })
    try {
      await expect(respondHostTransfer({ commandId: 'accept-rollback', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('host changed outbox failure')
    } finally { await db(async (client) => { await client.query('DROP TRIGGER IF EXISTS fail_host_changed_outbox ON notification_outbox'); await client.query('DROP FUNCTION IF EXISTS fail_host_changed_outbox()') }) }
    await expect(db(async (client) => (await client.query<{ readonly host: string; readonly status: string; readonly responseReceipt: string; readonly changes: string }>(`SELECT e.host_member_id AS host,(SELECT status FROM event_host_transfers WHERE id=$2) AS status,(SELECT count(*)::text FROM event_commands WHERE command_id='accept-rollback') AS "responseReceipt",(SELECT count(*)::text FROM notification_outbox WHERE kind='host-changed.v1' AND payload::jsonb ->> 'transferId'=$2::text) AS changes FROM events e WHERE e.id=$1`, [value.eventId, pending.transferId])).rows[0]!)).resolves.toEqual({ host: value.host.id, status: 'pending', responseReceipt: '0', changes: '0' })
  })

  it('makes a target-leave request stale after rejoin and exposes transfer detail only to stored host or target', async () => {
    const value = await openFixture(); const pending = await requestHostTransfer({ commandId: 'leave-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await leaveEvent({ commandId: 'target-leave', eventId: value.eventId }, { actorMemberId: value.target.id })
    await joinEvent({ commandId: 'target-rejoin', eventId: value.eventId }, { actorMemberId: value.target.id })
    await expect(getHostTransfer(value.target.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toMatchObject({ status: 'stale', canRespond: false, transferStatus: 'cancelled' })
    await expect(respondHostTransfer({ commandId: 'old-rejoin-accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })).rejects.toThrow('no longer available')
    await expect(getHostTransfer(value.other.id, { eventId: value.eventId, transferId: pending.transferId })).resolves.toEqual({ status: 'forbidden' })
  })

  it('preserves a proposed schedule, votes, deadline, roster version, and reminder rows while accepting transfer', async () => {
    const value = await openFixture()
    const { round, proposal } = await proposalFixture(value)
    const before = await snapshot(value.eventId)
    const pending = await requestHostTransfer({ commandId: 'preserve-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
    await respondHostTransfer({ commandId: 'preserve-accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })
    const after = await snapshot(value.eventId)
    expect(before.state).toMatchObject({ round, proposal: proposal.proposalId, participantVersion: expect.any(Number), phase: 'proposed', recruitment: 'closed' })
    expect(after).toEqual(before)
    expect((await db(async (client) => (await client.query<{ readonly host: string }>('SELECT host_member_id AS host FROM events WHERE id=$1', [value.eventId])).rows[0]!)).host).toBe(value.target.id)
  })

  it('preserves all business scheduling fields across uncoordinated/open, availability/closed, proposed/closed, final/closed, and final/open transfer shapes', async () => {
    const uncoordinated = await openFixture()
    const availability = await fixture(2)
    const proposed = await openFixture(); const proposedState = await proposalFixture(proposed)
    const finalClosed = await openFixture(); const finalClosedState = await proposalFixture(finalClosed)
    await answerProposal({ commandId: 'final-agree', eventId: finalClosed.eventId, proposalId: finalClosedState.proposal.proposalId, participationId: finalClosed.participations[1]!, answer: 'agree' }, { actorMemberId: finalClosed.target.id })
    const finalOpen = await openFixture(); const finalOpenState = await proposalFixture(finalOpen)
    await answerProposal({ commandId: 'final-open-agree', eventId: finalOpen.eventId, proposalId: finalOpenState.proposal.proposalId, participationId: finalOpen.participations[1]!, answer: 'agree' }, { actorMemberId: finalOpen.target.id })
    await reopenRecruitment({ commandId: 'reopen-final', eventId: finalOpen.eventId }, { actorMemberId: finalOpen.host.id })
    for (const [index, value] of [uncoordinated, availability, proposed, finalClosed, finalOpen].entries()) {
      const before = await snapshot(value.eventId)
      const pending = await requestHostTransfer({ commandId: `shape-request:${index}`, eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
      await respondHostTransfer({ commandId: `shape-accept:${index}`, eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id })
      expect(await snapshot(value.eventId)).toEqual(before)
      expect((await db(async (client) => (await client.query<{ readonly host: string }>('SELECT host_member_id AS host FROM events WHERE id=$1', [value.eventId])).rows[0]!)).host).toBe(value.target.id)
    }
    expect(proposedState.proposal.phase).toBe('proposed')
  })
})
