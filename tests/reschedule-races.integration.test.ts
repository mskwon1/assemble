import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule, rescheduleEvent } from '../src/modules/events/proposals.js'
import { acceptFinalTime, closeEvent, createEvent, joinEvent, reopenRecruitment } from '../src/modules/events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T04:00:00+00:00' }]
type Person = { readonly id: string }
type Locked = { readonly pool: Pool; readonly client: PoolClient; readonly pid: number }
type Final = { readonly eventId: string; readonly proposalId: string; readonly host: Person; readonly guest: Person }

async function db<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await fn(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Race fixture')") }) }
async function person(name: string): Promise<Person> { return db(async (client) => { const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, name, `${user}@fixture.invalid`]); const row = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, `subject-${user}`, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [row.rows[0]!.id]); return row.rows[0]! }) }
async function participation(eventId: string, memberId: string): Promise<string> { return db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).rows[0]!.id) }
async function finalFixture(): Promise<Final> {
  const host = await person('host'); const guest = await person('guest'); const created = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host.id }); await joinEvent({ commandId: `join:${randomUUID()}`, eventId: created.eventId }, { actorMemberId: guest.id }); await closeEvent({ commandId: 'close', eventId: created.eventId }, { actorMemberId: host.id })
  const round = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [created.eventId])).rows[0]!.id); const hostParticipation = await participation(created.eventId, host.id); const guestParticipation = await participation(created.eventId, guest.id)
  await Promise.all([
    submitAvailability({ commandId: 'host-availability', eventId: created.eventId, roundId: round, participationId: hostParticipation, ranges: range }, { actorMemberId: host.id }),
    submitAvailability({ commandId: 'guest-availability', eventId: created.eventId, roundId: round, participationId: guestParticipation, ranges: range }, { actorMemberId: guest.id }),
  ])
  const pending = await proposeSchedule({ commandId: 'proposal', eventId: created.eventId, roundId: round, startAt: range[0]!.startAt }, { actorMemberId: host.id }); if (!('proposalId' in pending)) throw new Error('fixture proposal missing'); await answerProposal({ commandId: 'guest-agree', eventId: created.eventId, proposalId: pending.proposalId, participationId: guestParticipation, answer: 'agree' }, { actorMemberId: guest.id }); return { eventId: created.eventId, proposalId: pending.proposalId, host, guest }
}
async function transaction(): Promise<Locked> { const pool = new Pool({ connectionString }); const client = await pool.connect(); await client.query('BEGIN'); const pid = Number((await client.query<{ readonly pid: string }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid); return { pool, client, pid } }
async function lock(eventId: string): Promise<Locked> { const held = await transaction(); await held.client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [eventId]); return held }
async function release(value: Locked, commit = true): Promise<void> { try { await value.client.query(commit ? 'COMMIT' : 'ROLLBACK') } finally { value.client.release(); await value.pool.end() } }
async function expectBlocked(waiter: Locked, holder: Locked): Promise<void> { for (let attempt = 0; attempt < 200; attempt += 1) { const blockers = await db(async (client) => (await client.query<{ readonly pids: readonly number[] }>('SELECT pg_blocking_pids($1) AS pids', [waiter.pid])).rows[0]!.pids); if (blockers.includes(holder.pid)) return; await new Promise<void>((resolve) => setImmediate(resolve)) } throw new Error(`backend ${waiter.pid} did not block on ${holder.pid}`) }

describe('reschedule causal races (real PostgreSQL)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterAll(reset)

  it('includes a committed final-refill participant when refill wins the event lock before the change', async () => {
    const value = await finalFixture(); const newcomer = await person('newcomer'); await reopenRecruitment({ commandId: 'open', eventId: value.eventId }, { actorMemberId: value.host.id })
    const winner = await lock(value.eventId); const contender = await transaction()
    try {
      await acceptFinalTime({ commandId: 'join-first', eventId: value.eventId, proposalId: value.proposalId }, { actorMemberId: newcomer.id, client: winner.client })
      const change = rescheduleEvent({ commandId: 'change-after-join', eventId: value.eventId, proposalId: value.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); const result = await change; await release(contender)
      if (!('proposalId' in result)) throw new Error('reschedule proposal missing')
      const state = await db(async (client) => (await client.query<{ readonly members: string; readonly votes: string; readonly newcomerVote: string | null }>(`SELECT (SELECT count(*)::text FROM event_participations WHERE event_id=$1 AND left_at IS NULL) AS members,(SELECT count(*)::text FROM proposal_responses WHERE proposal_id=$2) AS votes,(SELECT answer FROM proposal_responses pr JOIN event_participations ep ON ep.id=pr.participation_id WHERE pr.proposal_id=$2 AND ep.member_id=$3) AS "newcomerVote"`, [value.eventId, result.proposalId, newcomer.id])).rows[0]!)
      expect(state).toEqual({ members: '3', votes: '1', newcomerVote: null })
      const guestParticipation = await participation(value.eventId, value.guest.id)
      const rejected = await answerProposal({ commandId: 'reject-replacement-with-refill', eventId: value.eventId, proposalId: result.proposalId, participationId: guestParticipation, answer: 'reject' }, { actorMemberId: value.guest.id })
      if (!('roundId' in rejected)) throw new Error('rejection did not create a fresh round')
      expect(await db(async (client) => (await client.query<{ readonly submitted: Date | null; readonly drafts: string }>(`SELECT a.submitted_at AS submitted,(SELECT count(*)::text FROM availability_ranges r WHERE r.response_id=a.id AND r.kind='draft') AS drafts FROM availability_responses a JOIN event_participations p ON p.id=a.participation_id WHERE a.round_id=$1 AND p.member_id=$2`, [rejected.roundId, newcomer.id])).rows[0]!)).toEqual({ submitted: null, drafts: '0' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('rejects an old-time join when reschedule wins the event lock first', async () => {
    const value = await finalFixture(); const newcomer = await person('newcomer'); await reopenRecruitment({ commandId: 'open', eventId: value.eventId }, { actorMemberId: value.host.id })
    const winner = await lock(value.eventId); const contender = await transaction()
    try {
      const changed = await rescheduleEvent({ commandId: 'change-first', eventId: value.eventId, proposalId: value.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id, client: winner.client })
      const joining = joinEvent({ commandId: 'join-after-change', eventId: value.eventId }, { actorMemberId: newcomer.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(joining).rejects.toThrow(); await release(contender, false)
      if (!('proposalId' in changed)) throw new Error('reschedule proposal missing')
      expect(await db(async (client) => (await client.query<{ readonly members: string; readonly votes: string }>(`SELECT (SELECT count(*)::text FROM event_participations WHERE event_id=$1 AND left_at IS NULL) AS members,(SELECT count(*)::text FROM proposal_responses WHERE proposal_id=$2) AS votes`, [value.eventId, changed.proposalId])).rows[0]!)).toEqual({ members: '2', votes: '1' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('allows exactly one of two separately connected time changes and preserves the winning receipt', async () => {
    const value = await finalFixture(); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      const first = await rescheduleEvent({ commandId: 'first-change', eventId: value.eventId, proposalId: value.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id, client: winner.client })
      const second = rescheduleEvent({ commandId: 'second-change', eventId: value.eventId, proposalId: value.proposalId, startAt: '2099-01-06T02:30:00+00:00' }, { actorMemberId: value.host.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(second).rejects.toThrow(); await release(contender, false)
      if (!('proposalId' in first)) throw new Error('reschedule proposal missing')
      expect(await db(async (client) => (await client.query<{ readonly current: string; readonly receipts: string; readonly votes: string }>(`SELECT e.current_proposal_id AS current,(SELECT count(*)::text FROM event_commands WHERE command_id='first-change') AS receipts,(SELECT count(*)::text FROM proposal_responses WHERE proposal_id=e.current_proposal_id) AS votes FROM events e WHERE e.id=$1`, [value.eventId])).rows[0]!)).toEqual({ current: first.proposalId, receipts: '1', votes: '1' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })
})
