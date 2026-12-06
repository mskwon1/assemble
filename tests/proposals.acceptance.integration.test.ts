import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule, setProposalDeadline } from '../src/modules/events/proposals.js'
import { EventError, cancelEvent, createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const slot = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }]
type Member = { readonly id: string }
type Fixture = Awaited<ReturnType<typeof fixture>>

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await withClient(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Acceptance fixture')") }) }
async function member(name: string): Promise<Member> { return withClient(async (client) => { const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, name, `${user}@fixture.invalid`]); const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, `subject-${user}`, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id]); return result.rows[0]! }) }
async function fixture(people = 2) { const host = await member('host'); const guests = await Promise.all([...Array(people - 1)].map((_, index) => member(`guest-${index}`))); const made = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: people, durationMinutes: 60 }, { actorMemberId: host.id }); for (const guest of guests) await joinEvent({ commandId: `join:${randomUUID()}`, eventId: made.eventId }, { actorMemberId: guest.id }); const roundId = await withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [made.eventId])).rows[0]!.id); const all = [host, ...guests]; const participation = await Promise.all(all.map((person) => withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2', [made.eventId, person.id])).rows[0]!.id))); return { eventId: made.eventId, roundId, host, guests, all, participation } }
async function pending(value: Fixture) { await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `submit:${index}:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participation[index]!, ranges: slot }, { actorMemberId: person.id }))); const result = await proposeSchedule({ commandId: `propose:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id }); if (!('proposalId' in result) || result.phase !== 'proposed') throw new Error('fixture did not create pending proposal'); return result }
async function proposalJobs(proposalId: string) { return withClient(async (client) => (await client.query<{ readonly id: string }>("SELECT id FROM notification_outbox WHERE kind='proposal-request.v1' AND semantic_key LIKE $1 ORDER BY id", [`proposal:${proposalId}:%`])).rows) }

describe('proposal acceptance contracts (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('updates every recoverable request state without resetting attempt, cycle, or lease, and revives only expired cancellation', async () => {
    const value = await fixture(13); const proposed = await pending(value); const jobs = await proposalJobs(proposed.proposalId)
    const recoverable = ['scheduled', 'retry_wait', 'paused_readiness', 'paused_provider', 'blocked_unsupported_kind', 'leased'] as const
    for (const [index, state] of recoverable.entries()) await withClient((client) => client.query(`UPDATE notification_outbox SET state=$2,delivery_cycle_count=$3,next_attempt_at=now()+interval '5 minutes',first_attempted_at=now()-interval '2 hours',last_attempted_at=now()-interval '1 hour',lease_token=CASE WHEN $2='leased' THEN gen_random_uuid() ELSE NULL END,lease_expires_at=CASE WHEN $2='leased' THEN now()+interval '10 minutes' ELSE NULL END WHERE id=$1`, [jobs[index]!.id, state, index + 2]))
    await withClient((client) => client.query("UPDATE notification_outbox SET state='cancelled',failure_code='expired',delivery_cycle_count=9 WHERE id=$1", [jobs[6]!.id]))
    await withClient(async (client) => { await client.query("UPDATE notification_outbox SET state='delivered',failure_code='done' WHERE id=$1", [jobs[7]!.id]); await client.query("UPDATE notification_outbox SET state='failed_terminal',failure_code='permanent' WHERE id=$1", [jobs[8]!.id]); await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='proposal_rejected' WHERE id=$1", [jobs[9]!.id]) })
    const before = await withClient(async (client) => (await client.query<{ readonly id: string; readonly state: string; readonly cycles: number; readonly next: Date; readonly first: Date | null; readonly last: Date | null; readonly token: string | null; readonly leaseExpiry: Date | null }>('SELECT id,state,delivery_cycle_count AS cycles,next_attempt_at AS next,first_attempted_at AS first,last_attempted_at AS last,lease_token AS token,lease_expires_at AS "leaseExpiry" FROM notification_outbox WHERE id=ANY($1::uuid[]) ORDER BY id', [jobs.slice(0, 6).map((job) => job.id)])).rows)
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); await setProposalDeadline({ commandId: 'extend-all-states', eventId: value.eventId, proposalId: proposed.proposalId, deadlineAt: deadline }, { actorMemberId: value.host.id })
    const rows = await withClient(async (client) => (await client.query<{ readonly id: string; readonly state: string; readonly cycles: number; readonly next: Date; readonly first: Date | null; readonly last: Date | null; readonly token: string | null; readonly leaseExpiry: Date | null; readonly expires: Date; readonly failure: string | null }>('SELECT id,state,delivery_cycle_count AS cycles,next_attempt_at AS next,first_attempted_at AS first,last_attempted_at AS last,lease_token AS token,lease_expires_at AS "leaseExpiry",expires_at AS expires,failure_code AS failure FROM notification_outbox WHERE id=ANY($1::uuid[]) ORDER BY id', [jobs.map((job) => job.id)])).rows)
    for (const row of rows.filter((row) => before.some((old) => old.id === row.id))) { const old = before.find((entry) => entry.id === row.id)!; expect({ ...row, expires: old.next }).toEqual({ ...old, expires: old.next, failure: null }) }
    expect(rows.filter((row) => before.some((old) => old.id === row.id)).every((row) => row.expires.getTime() === new Date(deadline).getTime())).toBe(true)
    expect(rows.find((row) => row.id === jobs[6]!.id)).toMatchObject({ state: 'scheduled', cycles: 9, failure: null, expires: new Date(deadline) })
    expect(rows.filter((row) => [jobs[7]!.id, jobs[8]!.id, jobs[9]!.id].includes(row.id)).map((row) => row.state)).toEqual(['delivered', 'failed_terminal', 'cancelled'])
  })

  it('rejects an agree which waits behind the event lock until the deadline expires', async () => {
    const value = await fixture(); const proposed = await pending(value); const locker = new Pool({ connectionString }); const client = await locker.connect()
    try { await client.query('BEGIN'); await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [value.eventId]); const call = answerProposal({ commandId: 'late-after-lock', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id }); await withClient((other) => other.query('UPDATE event_schedule_proposals SET deadline_at=now()-interval \'1 second\' WHERE id=$1', [proposed.proposalId])); await client.query('COMMIT'); await expect(call).rejects.toBeInstanceOf(EventError) } finally { await client.query('ROLLBACK').catch(() => undefined); client.release(); await locker.end() }
  })

  it('uses the current roster for a post-leave candidate and enforces host, slot, and deadline boundaries', async () => {
    const value = await fixture(3)
    await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `roster-submit:${index}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participation[index]!, ranges: index === 2 ? [{ startAt: '2099-01-06T02:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }] : slot }, { actorMemberId: person.id })))
    await expect(proposeSchedule({ commandId: 'blocked-by-current-guest', eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
    await leaveEvent({ commandId: 'leave-before-propose', eventId: value.eventId }, { actorMemberId: value.guests[1]!.id })
    await expect(proposeSchedule({ commandId: 'nonhost-propose', eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.guests[0]!.id })).rejects.toBeInstanceOf(EventError)
    await expect(proposeSchedule({ commandId: 'off-slot-propose', eventId: value.eventId, roundId: value.roundId, startAt: '2099-01-06T01:15:00+00:00' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
    const proposed = await proposeSchedule({ commandId: 'current-roster-propose', eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id })
    if (!('proposalId' in proposed)) throw new Error('expected pending proposal')
    await expect(setProposalDeadline({ commandId: 'past-deadline', eventId: value.eventId, proposalId: proposed.proposalId, deadlineAt: new Date(Date.now() - 1_000).toISOString() }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
    await expect(setProposalDeadline({ commandId: 'after-start', eventId: value.eventId, proposalId: proposed.proposalId, deadlineAt: '2099-01-06T01:00:01+00:00' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
  })

  it('serializes agree, reject, leave, and cancel races with at most one final transition and one receipt per command', async () => {
    const value = await fixture(3); const proposed = await pending(value)
    const outcomes = await Promise.allSettled([
      answerProposal({ commandId: 'race-agree', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id }),
      answerProposal({ commandId: 'race-reject', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participation[2]!, answer: 'reject' }, { actorMemberId: value.guests[1]!.id }),
      leaveEvent({ commandId: 'race-leave', eventId: value.eventId }, { actorMemberId: value.guests[1]!.id }),
      cancelEvent({ commandId: 'race-cancel', eventId: value.eventId }, { actorMemberId: value.host.id }),
    ])
    expect(outcomes.some((result) => result.status === 'fulfilled')).toBe(true)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1 AND status='final'", [value.eventId])).rows[0]!.count))).resolves.toBeLessThanOrEqual(1)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM event_commands WHERE command_id = ANY($1::text[])", [['race-agree', 'race-reject', 'race-leave', 'race-cancel']])).rows[0]!.count))).resolves.toBeLessThanOrEqual(4)
  })

  it('replays exact agree and reject receipts after later transitions but rejects changed payload reuse', async () => {
    const value = await fixture(2); const proposed = await pending(value); const agree = { commandId: 'exact-agree', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participation[1]!, answer: 'agree' as const }; const final = await answerProposal(agree, { actorMemberId: value.guests[0]!.id }); expect(final.phase).toBe('final'); await expect(answerProposal(agree, { actorMemberId: value.guests[0]!.id })).resolves.toEqual(final); await expect(answerProposal({ ...agree, answer: 'reject' }, { actorMemberId: value.guests[0]!.id })).rejects.toBeInstanceOf(EventError)
    const another = await fixture(2); const next = await pending(another); const reject = { commandId: 'exact-reject', eventId: another.eventId, proposalId: next.proposalId, participationId: another.participation[1]!, answer: 'reject' as const }; const reopened = await answerProposal(reject, { actorMemberId: another.guests[0]!.id }); await expect(answerProposal(reject, { actorMemberId: another.guests[0]!.id })).resolves.toEqual(reopened); await expect(answerProposal({ ...reject, answer: 'agree' }, { actorMemberId: another.guests[0]!.id })).rejects.toBeInstanceOf(EventError)
  })

  it('rolls back proposal, host vote, request jobs, and command receipt, without HTTP during the domain command', async () => {
    const value = await fixture(); await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `rollback-submit:${index}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participation[index]!, ranges: slot }, { actorMemberId: person.id })))
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    try { await withClient(async (client) => { await client.query('BEGIN'); await proposeSchedule({ commandId: 'rollback-proposal', eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id, client }); await client.query('ROLLBACK') }) } finally { expect(fetchSpy).not.toHaveBeenCalled(); fetchSpy.mockRestore() }
    await expect(withClient(async (client) => (await client.query("SELECT (SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1) AS proposals,(SELECT count(*) FROM proposal_responses r JOIN event_schedule_proposals p ON p.id=r.proposal_id WHERE p.event_id=$1) AS votes,(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1') AS jobs,(SELECT count(*) FROM event_commands WHERE command_id='rollback-proposal') AS receipts", [value.eventId])).rows[0]!)).resolves.toEqual({ proposals: '0', votes: '0', jobs: '0', receipts: '0' })
  })

  it('cancels a late-invalid proposal job before send after the proposal is rejected', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'; process.env.BETTER_AUTH_URL = 'https://schedule.example.test'
    const value = await fixture(); const proposed = await pending(value); const job = (await proposalJobs(proposed.proposalId))[0]!
    await answerProposal({ commandId: 'reject-before-worker', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participation[1]!, answer: 'reject' }, { actorMemberId: value.guests[0]!.id })
    const proposalHandler = productionNotificationRegistry.get('proposal-request.v1:1')!
    let sends = 0; await withClient((client) => runNotificationBatch({ client, registry: new Map([['proposal-request.v1:1', proposalHandler]]), discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'unexpected', messageId: 'unexpected' } } } }))
    expect(sends).toBe(0); await expect(withClient(async (client) => (await client.query<{ readonly state: string; readonly failure: string }>('SELECT state,failure_code AS failure FROM notification_outbox WHERE id=$1', [job.id])).rows[0]!)).resolves.toEqual({ state: 'cancelled', failure: 'proposal_rejected' })
  })
})
