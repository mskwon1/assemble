import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { getAvailability, submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, getProposal, proposeSchedule, setProposalDeadline } from '../src/modules/events/proposals.js'
import { EventError, cancelEvent, closeEvent, createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
type Member = { readonly id: string }
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }]

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await withClient(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Proposal fixture')") }) }
async function member(name: string): Promise<Member> { return withClient(async (client) => { const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, name, `${user}@fixture.invalid`]); const row = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,\'active\') RETURNING id', [user, `subject-${user}`, name]); await client.query("INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())", [row.rows[0]!.id]); return { id: row.rows[0]!.id } }) }
async function id(eventId: string, memberId: string): Promise<string> { return withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).rows[0]!.id) }
async function fixture(people = 2) { const host = await member('host'); const guests = await Promise.all([...Array(people - 1)].map((_, i) => member(`guest-${i}`))); const made = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: Math.max(2, people), durationMinutes: 60 }, { actorMemberId: host.id }); for (const guest of guests) await joinEvent({ commandId: `join:${randomUUID()}`, eventId: made.eventId }, { actorMemberId: guest.id });
  if (people === 1) await closeEvent({ commandId: 'close-solo', eventId: made.eventId }, { actorMemberId: host.id })
  const roundId = await withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [made.eventId])).rows[0]!.id); const all = [host, ...guests]; const participation = await Promise.all(all.map((person) => id(made.eventId, person.id))); return { eventId: made.eventId, roundId, host, guests, all, participation } }
async function submitAll(value: Awaited<ReturnType<typeof fixture>>) { await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `submit:${index}:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participation[index]!, ranges: range }, { actorMemberId: person.id }))) }
async function proposal(value: Awaited<ReturnType<typeof fixture>>) { return proposeSchedule({ commandId: `propose:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, startAt: '2099-01-06T01:00:00+00:00' }, { actorMemberId: value.host.id }) }

describe('proposal commands (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('proposes only complete current-roster common future slots, including after an expired input deadline', async () => {
    const value = await fixture(); await submitAll(value); await withClient((client) => client.query("UPDATE availability_rounds SET deadline_at=now()-interval '1 minute' WHERE id=$1", [value.roundId]))
    const first = await proposal(value); expect(first).toMatchObject({ phase: 'proposed', eventId: value.eventId });
    const incomplete = await fixture(); await submitAvailability({ commandId: 'only-host', eventId: incomplete.eventId, roundId: incomplete.roundId, participationId: incomplete.participation[0]!, ranges: range }, { actorMemberId: incomplete.host.id }); await expect(proposal(incomplete)).rejects.toBeInstanceOf(EventError)
  })

  it('rejects malformed calendar values for proposal starts and deadlines', async () => {
    const value = await fixture(); await submitAll(value); await expect(proposeSchedule({ commandId: 'bad-start', eventId: value.eventId, roundId: value.roundId, startAt: '2099-02-30T01:00:00Z' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError); const pending = await proposal(value); if (!('proposalId' in pending)) throw new Error('expected proposal'); await expect(setProposalDeadline({ commandId: 'bad-deadline', eventId: value.eventId, proposalId: pending.proposalId, deadlineAt: '2099-02-30T01:00:00Z' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
  })

  it('finalizes one member immediately and records exact command receipts across later transitions', async () => {
    const solo = await fixture(1); await submitAll(solo); const proposed = await proposal(solo); expect(proposed).toMatchObject({ phase: 'final' })
    const value = await fixture(); await submitAll(value); const input = { commandId: 'exact-propose', eventId: value.eventId, roundId: value.roundId, startAt: '2099-01-06T01:00:00+00:00' }; const pending = await proposeSchedule(input, { actorMemberId: value.host.id }); const proposalId = 'proposalId' in pending ? pending.proposalId : ''; const rejected = await answerProposal({ commandId: 'reject', eventId: value.eventId, proposalId, participationId: value.participation[1]!, answer: 'reject' }, { actorMemberId: value.guests[0]!.id }); expect(rejected).toMatchObject({ phase: 'availability' }); await expect(proposeSchedule(input, { actorMemberId: value.host.id })).resolves.toEqual(pending); await expect(proposeSchedule({ ...input, startAt: '2099-01-06T01:30:00+00:00' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
  })

  it('reject reopens a usable draft-only round and stale proposal cannot be answered', async () => {
    const value = await fixture(); await submitAll(value); const pending = await proposal(value); if (!('proposalId' in pending)) throw new Error('expected proposal'); const reopened = await answerProposal({ commandId: 'reject-open', eventId: value.eventId, proposalId: pending.proposalId, participationId: value.participation[1]!, answer: 'reject' }, { actorMemberId: value.guests[0]!.id }); if (reopened.phase !== 'availability') throw new Error('expected availability'); const availability = await getAvailability(value.host.id, { eventId: value.eventId, roundId: reopened.roundId }); expect(availability).toMatchObject({ status: 'current', submittedAt: null, draftRanges: [{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T03:00:00.000Z' }], submittedRanges: [] }); await expect(answerProposal({ commandId: 'stale-answer', eventId: value.eventId, proposalId: pending.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id })).rejects.toBeInstanceOf(EventError)
  })

  it('finalizes after a leave and replays the final leave receipt', async () => {
    const value = await fixture(3); await submitAll(value); const pending = await proposal(value); if (!('proposalId' in pending)) throw new Error('expected proposal'); await answerProposal({ commandId: 'agree-one', eventId: value.eventId, proposalId: pending.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id }); const leave = { commandId: 'final-leave', eventId: value.eventId }; const final = await leaveEvent(leave, { actorMemberId: value.guests[1]!.id }); expect(final.phase).toBe('final'); await expect(leaveEvent(leave, { actorMemberId: value.guests[1]!.id })).resolves.toEqual(final)
  })

  it('updates scheduled and retry-wait request expiry without resetting delivery cycles', async () => {
    const value = await fixture(3); await submitAll(value); const pending = await proposal(value); if (!('proposalId' in pending)) throw new Error('expected proposal'); const jobs = await withClient(async (client) => (await client.query<{ readonly id: string }>("SELECT id FROM notification_outbox WHERE kind='proposal-request.v1' ORDER BY id")).rows); const states = ['scheduled', 'retry_wait'] as const; for (const [index, state] of states.entries()) await withClient((client) => client.query("UPDATE notification_outbox SET state=$2,delivery_cycle_count=$3,lease_token=CASE WHEN $2='leased' THEN gen_random_uuid() ELSE NULL END WHERE id=$1", [jobs[index]!.id, state, index + 3])); const next = new Date(Date.now() + 60 * 60 * 1000).toISOString(); await setProposalDeadline({ commandId: 'extend', eventId: value.eventId, proposalId: pending.proposalId, deadlineAt: next }, { actorMemberId: value.host.id }); const rows = await withClient((client) => client.query<{ readonly state: string; readonly cycles: number; readonly expiresAt: Date }>('SELECT state,delivery_cycle_count AS cycles,expires_at AS "expiresAt" FROM notification_outbox WHERE id=ANY($1::uuid[]) ORDER BY delivery_cycle_count', [jobs.map((job) => job.id)])); expect(rows.rows).toEqual([{ state: 'scheduled', cycles: 3, expiresAt: new Date(next) }, { state: 'retry_wait', cycles: 4, expiresAt: new Date(next) }])
  })

  it('rolls proposal domain, outbox, and receipt back with a caller transaction', async () => {
    const value = await fixture(); await submitAll(value); await withClient(async (client) => { await client.query('BEGIN'); await proposalIn(value, client); await client.query('ROLLBACK') }); await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1', [value.eventId])).rows[0]!.count))).resolves.toBe(0); await expect(proposal(value)).resolves.toMatchObject({ phase: 'proposed' })
  })

  it('scopes the rejected roster to the same participation at resolution and today', async () => {
    const group = await fixture(3)
    await submitAll(group)
    const pending = await proposal(group)
    if (!('proposalId' in pending)) throw new Error('expected pending proposal')
    const input = { eventId: group.eventId, proposalId: pending.proposalId }
    const guest = group.guests[0]!
    await answerProposal({ ...input, commandId: 'reject-history', participationId: group.participation[1]!, answer: 'reject' }, { actorMemberId: guest.id })
    await expect(getProposal(guest.id, input)).resolves.toMatchObject({ status: 'rejected' })
    const outsider = await member('later participant')
    await expect(getProposal(outsider.id, input)).resolves.not.toHaveProperty('participants')
    await withClient(async client => {
      await client.query('UPDATE event_participations SET left_at = now() WHERE id=$1', [group.participation[1]])
    })
    await expect(getProposal(guest.id, input)).resolves.not.toHaveProperty('participants')
    await withClient(async client => {
      for (const actor of [guest, outsider]) await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [group.eventId, actor.id])
    })
    for (const actor of [guest, outsider]) await expect(getProposal(actor.id, input)).resolves.not.toHaveProperty('participants')
    const history = await getProposal(group.host.id, input)
    if (history?.status !== 'rejected') throw new Error('expected rejected proposal')
    expect(history.participants.map(p => [p.participationId, p.answer])).toEqual([
      [group.participation[0], 'agree'], [group.participation[1], 'reject'], [group.participation[2], null],
    ])
    await cancelEvent({ commandId: 'cancel-history', eventId: group.eventId }, { actorMemberId: group.host.id })
    await expect(getProposal(group.host.id, input)).resolves.not.toHaveProperty('participants')
  })

  it('does not expose cancelled pending or final proposals as current', async () => {
    const pendingFixture = await fixture(); await submitAll(pendingFixture); const pending = await proposal(pendingFixture); if (!('proposalId' in pending)) throw new Error('expected pending'); await cancelEvent({ commandId: 'cancel-pending', eventId: pendingFixture.eventId }, { actorMemberId: pendingFixture.host.id }); await expect(getProposal(pendingFixture.host.id, { eventId: pendingFixture.eventId, proposalId: pending.proposalId })).resolves.toMatchObject({ status: 'stale', reason: 'terminal' })
    const finalFixture = await fixture(1); await submitAll(finalFixture); const final = await proposal(finalFixture); if (!('proposalId' in final)) throw new Error('expected final'); await cancelEvent({ commandId: 'cancel-final', eventId: finalFixture.eventId }, { actorMemberId: finalFixture.host.id }); await expect(getProposal(finalFixture.host.id, { eventId: finalFixture.eventId, proposalId: final.proposalId })).resolves.toMatchObject({ status: 'stale', reason: 'terminal' })
  })
})

async function proposalIn(value: Awaited<ReturnType<typeof fixture>>, client: PoolClient) { return proposeSchedule({ commandId: 'rollback-propose', eventId: value.eventId, roundId: value.roundId, startAt: '2099-01-06T01:00:00+00:00' }, { actorMemberId: value.host.id, client }) }
