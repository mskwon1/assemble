import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { listConfirmedSchedules } from '../src/modules/events/calendar.js'
import { acceptFinalTime, cancelEvent, closeEvent, reopenRecruitment } from '../src/modules/events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
type Person = { readonly id: string }

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function person(name: string): Promise<Person> {
  return withClient(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const member = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `discord-${userId}`, name])
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [member.rows[0]!.id])
    return member.rows[0]!
  })
}

async function reset(): Promise<void> {
  await withClient(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (1,'Fixture')")
  })
}

async function finalFixture(host: Person, capacity = 2): Promise<{ readonly eventId: string; readonly proposalId: string }> {
  return withClient(async (client) => {
    const startsAt = new Date('2099-01-06T02:00:00.000Z')
    const event = await client.query<{ readonly id: string }>("INSERT INTO events (game_app_id,host_member_id,recruitment_status,phase,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes) VALUES (1,$1,'closed','final','week','2099-01-04T15:00:00Z','2099-01-11T15:00:00Z',1,$2,60) RETURNING id", [host.id, capacity])
    const participation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [event.rows[0]!.id, host.id])
    const round = await client.query<{ readonly id: string }>('INSERT INTO availability_rounds (event_id,deadline_at,closed_at) VALUES ($1,$2,now()) RETURNING id', [event.rows[0]!.id, startsAt])
    const proposal = await client.query<{ readonly id: string }>("INSERT INTO event_schedule_proposals (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status) VALUES ($1,$2,$3,$4,$5,$4,'final') RETURNING id", [event.rows[0]!.id, round.rows[0]!.id, participation.rows[0]!.id, startsAt, new Date(startsAt.getTime() + 3_600_000)])
    await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [proposal.rows[0]!.id, participation.rows[0]!.id])
    await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [event.rows[0]!.id, proposal.rows[0]!.id])
    return { eventId: event.rows[0]!.id, proposalId: proposal.rows[0]!.id }
  })
}

async function activeState(eventId: string, proposalId: string) {
  return withClient(async (client) => (await client.query<{ readonly members: string; readonly votes: string; readonly jobs: string; readonly recruitment: string }>(`SELECT
    (SELECT count(*)::text FROM event_participations WHERE event_id=$1 AND left_at IS NULL) AS members,
    (SELECT count(*)::text FROM proposal_responses WHERE proposal_id=$2) AS votes,
    (SELECT count(*)::text FROM notification_outbox WHERE payload::jsonb ->> 'proposalId'=$2::text) AS jobs,
    (SELECT recruitment_status FROM events WHERE id=$1) AS recruitment`, [eventId, proposalId])).rows[0]!)
}

async function activeParticipation(eventId: string, memberId: string): Promise<string> {
  return withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).rows[0]!.id)
}

type TransactionClient = { readonly pool: Pool; readonly client: PoolClient; readonly pid: number }

async function transactionClient(): Promise<TransactionClient> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  await client.query('BEGIN')
  const pid = Number((await client.query<{ readonly pid: string }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid)
  return { pool, client, pid }
}

async function lockEvent(eventId: string): Promise<TransactionClient> {
  const transaction = await transactionClient()
  const { client } = transaction
  await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [eventId])
  return transaction
}

async function release(lock: TransactionClient, commit = true): Promise<void> {
  try { await lock.client.query(commit ? 'COMMIT' : 'ROLLBACK') } finally { lock.client.release(); await lock.pool.end() }
}

async function waitForEventLock(blocked: TransactionClient, blocker: TransactionClient): Promise<void> {
  for (let attempts = 0; attempts < 200; attempts += 1) {
    const blockers = await withClient(async (client) => (await client.query<{ readonly pids: readonly number[] }>('SELECT pg_blocking_pids($1) AS pids', [blocked.pid])).rows[0]!.pids)
    if (blockers.includes(blocker.pid)) return
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
  throw new Error(`command backend ${blocked.pid} did not block on event-lock backend ${blocker.pid}`)
}

async function oldNotification(eventId: string, proposalId: string, participationId: string, memberId: string): Promise<void> {
  await withClient((client) => client.query(`INSERT INTO notification_outbox (kind,payload_version,payload,semantic_key,recipient_key,resolved_recipient_member_id,resolved_delivery_generation,scheduled_at,next_attempt_at,expires_at,state,delivery_cycle_count,first_attempted_at,last_attempted_at,failure_code)
    VALUES ('schedule-reminder.v1',1,$1,$2,$3,$4,1,now()+interval '1 hour',now()+interval '1 hour',now()+interval '1 day','retry_wait',7,now()-interval '2 hours',now()-interval '1 hour','transient')`, [JSON.stringify({ eventId, proposalId, participationId, offsetHours: 24 }), `old:${proposalId}:${participationId}`, `member:${memberId}`, memberId]))
}

describe('recruitment reopen causal races (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('allows exactly one separately connected last-slot accept and persists one matching roster, vote, and receipt', async () => {
    const host = await person('host'); const first = await person('first'); const second = await person('second')
    const fixture = await finalFixture(host); await reopenRecruitment({ commandId: 'open', eventId: fixture.eventId }, { actorMemberId: host.id })
    const winnerLock = await lockEvent(fixture.eventId)
    const loserLock = await transactionClient()
    try {
      const winner = await acceptFinalTime({ commandId: 'first-wins', eventId: fixture.eventId, proposalId: fixture.proposalId }, { actorMemberId: first.id, client: winnerLock.client })
      const loser = acceptFinalTime({ commandId: 'second-loses', eventId: fixture.eventId, proposalId: fixture.proposalId }, { actorMemberId: second.id, client: loserLock.client })
      await waitForEventLock(loserLock, winnerLock)
      await release(winnerLock)
      await expect(loser).rejects.toThrow('Final time')
      await release(loserLock, false)
      expect(winner).toEqual({ eventId: fixture.eventId, phase: 'final', recruitmentStatus: 'closed' })
    } catch (error) { await release(winnerLock, false).catch(() => undefined); await release(loserLock, false).catch(() => undefined); throw error }
    const state = await withClient((client) => client.query<{ readonly people: string; readonly votes: string; readonly receipts: string; readonly memberId: string; readonly result: string }>(`SELECT
      (SELECT count(*)::text FROM event_participations WHERE event_id=$1 AND left_at IS NULL) AS people,
      (SELECT count(*)::text FROM proposal_responses WHERE proposal_id=$2 AND answer='agree') AS votes,
      (SELECT count(*)::text FROM event_commands WHERE command_id='first-wins') AS receipts,
      (SELECT member_id FROM event_participations WHERE event_id=$1 AND member_id=$3 AND left_at IS NULL) AS "memberId",
      (SELECT result FROM event_commands WHERE command_id='first-wins') AS result`, [fixture.eventId, fixture.proposalId, first.id]))
    expect(state.rows[0]).toEqual({ people: '2', votes: '2', receipts: '1', memberId: first.id, result: JSON.stringify({ eventId: fixture.eventId, phase: 'final', recruitmentStatus: 'closed' }) })
  })

  it.each([
    ['accept-before-close', 'close', 'accept'] as const,
    ['close-before-accept', 'close', 'transition'] as const,
    ['accept-before-cancel', 'cancel', 'accept'] as const,
    ['cancel-before-accept', 'cancel', 'transition'] as const,
  ])('serializes %s without a partial final refill', async (_name, transition, first) => {
    const host = await person('host'); const newcomer = await person('newcomer'); const fixture = await finalFixture(host)
    await reopenRecruitment({ commandId: 'open', eventId: fixture.eventId }, { actorMemberId: host.id })
    const lock = await lockEvent(fixture.eventId)
    const contender = await transactionClient()
    const accept = (client?: PoolClient) => acceptFinalTime({ commandId: `accept-${_name}`, eventId: fixture.eventId, proposalId: fixture.proposalId }, { actorMemberId: newcomer.id, ...(client ? { client } : {}) })
    const change = (client?: PoolClient) => transition === 'close'
      ? closeEvent({ commandId: `close-${_name}`, eventId: fixture.eventId }, { actorMemberId: host.id, ...(client ? { client } : {}) })
      : cancelEvent({ commandId: `cancel-${_name}`, eventId: fixture.eventId }, { actorMemberId: host.id, ...(client ? { client } : {}) })
    try {
      const firstResult = first === 'accept' ? await accept(lock.client) : await change(lock.client)
      const second = first === 'accept' ? change(contender.client) : accept(contender.client)
      await waitForEventLock(contender, lock)
      await release(lock)
      if (first === 'accept') {
        expect(firstResult).toMatchObject({ phase: 'final', recruitmentStatus: 'closed' })
        if (transition === 'close') { await expect(second).rejects.toThrow('cannot be closed'); await release(contender, false) }
        else { await expect(second).resolves.toMatchObject({ phase: 'cancelled', recruitmentStatus: 'closed' }); await release(contender) }
      } else {
        expect(firstResult).toMatchObject(transition === 'close' ? { phase: 'final', recruitmentStatus: 'closed' } : { phase: 'cancelled', recruitmentStatus: 'closed' })
        await expect(second).rejects.toThrow('Final time'); await release(contender, false)
      }
    } catch (error) { await release(lock, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
    const state = await activeState(fixture.eventId, fixture.proposalId)
    expect(state).toMatchObject(first === 'accept'
      ? { members: '2', votes: '2', recruitment: 'closed' }
      : { members: '1', votes: '1', recruitment: 'closed' })
  })

  it('replays a successful final-refill receipt after the event is closed and rejects changed input under the same command id', async () => {
    const host = await person('host'); const newcomer = await person('newcomer'); const fixture = await finalFixture(host, 3)
    await reopenRecruitment({ commandId: 'open', eventId: fixture.eventId }, { actorMemberId: host.id })
    const input = { commandId: 'exact-replay', eventId: fixture.eventId, proposalId: fixture.proposalId }
    const accepted = await acceptFinalTime(input, { actorMemberId: newcomer.id })
    await closeEvent({ commandId: 'later-close', eventId: fixture.eventId }, { actorMemberId: host.id })
    await expect(acceptFinalTime(input, { actorMemberId: newcomer.id })).resolves.toEqual(accepted)
    await expect(acceptFinalTime({ ...input, proposalId: randomUUID() }, { actorMemberId: newcomer.id })).rejects.toThrow('different input')
  })

  it('rolls back every final-refill write when the confirmation outbox trigger fails, retaining old outbox rows and attempts', async () => {
    const host = await person('host'); const newcomer = await person('newcomer'); const fixture = await finalFixture(host, 3)
    const hostParticipation = await activeParticipation(fixture.eventId, host.id)
    await oldNotification(fixture.eventId, fixture.proposalId, hostParticipation, host.id)
    await reopenRecruitment({ commandId: 'open', eventId: fixture.eventId }, { actorMemberId: host.id })
    const before = await withClient(async (client) => ({ event: (await client.query("SELECT participant_version,recruitment_status,current_proposal_id FROM events WHERE id=$1", [fixture.eventId])).rows[0], outbox: (await client.query("SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n")).rows[0]!.rows, votes: (await client.query("SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr.id) AS rows FROM proposal_responses pr WHERE proposal_id=$1", [fixture.proposalId])).rows[0]!.rows }))
    await withClient(async (client) => { await client.query("CREATE FUNCTION fail_final_refill_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='event-confirmed.v1' THEN RAISE EXCEPTION 'final refill outbox failed'; END IF; RETURN NEW; END $$"); await client.query('CREATE TRIGGER fail_final_refill_outbox BEFORE INSERT ON notification_outbox FOR EACH ROW EXECUTE FUNCTION fail_final_refill_outbox()') })
    try { await expect(acceptFinalTime({ commandId: 'trigger-failure', eventId: fixture.eventId, proposalId: fixture.proposalId }, { actorMemberId: newcomer.id })).rejects.toThrow('final refill outbox failed') } finally { await withClient(async (client) => { await client.query('DROP TRIGGER IF EXISTS fail_final_refill_outbox ON notification_outbox'); await client.query('DROP FUNCTION IF EXISTS fail_final_refill_outbox()') }) }
    const after = await withClient(async (client) => ({ event: (await client.query("SELECT participant_version,recruitment_status,current_proposal_id FROM events WHERE id=$1", [fixture.eventId])).rows[0], outbox: (await client.query("SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n")).rows[0]!.rows, votes: (await client.query("SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr.id) AS rows FROM proposal_responses pr WHERE proposal_id=$1", [fixture.proposalId])).rows[0]!.rows, participations: (await client.query('SELECT count(*)::text AS value FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [fixture.eventId])).rows[0]!.value, receipts: (await client.query("SELECT count(*)::text AS value FROM event_commands WHERE command_id='trigger-failure'")).rows[0]!.value }))
    expect(after).toEqual({ event: before.event, outbox: before.outbox, votes: before.votes, participations: '1', receipts: '0' })
  })

  it('keeps final schedule, existing vote/calendar, and old jobs intact across reopen, manual close, and refill; only the new participation gets new jobs', async () => {
    const host = await person('host'); const newcomer = await person('newcomer'); const fixture = await finalFixture(host, 2)
    const hostParticipation = await activeParticipation(fixture.eventId, host.id)
    await oldNotification(fixture.eventId, fixture.proposalId, hostParticipation, host.id)
    const range = { startsAt: '2099-01-01T00:00:00.000Z', endsAt: '2099-01-10T00:00:00.000Z' }
    const calendarBefore = await listConfirmedSchedules(host.id, range)
    const before = await withClient(async (client) => ({ event: (await client.query('SELECT current_proposal_id FROM events WHERE id=$1', [fixture.eventId])).rows[0], proposal: (await client.query('SELECT starts_at,ends_at,status FROM event_schedule_proposals WHERE id=$1', [fixture.proposalId])).rows[0], oldVotes: (await client.query("SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr.id) AS rows FROM proposal_responses pr WHERE proposal_id=$1 AND participation_id=$2", [fixture.proposalId, hostParticipation])).rows[0]!.rows, jobs: (await client.query("SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n")).rows[0]!.rows }))
    await expect(reopenRecruitment({ commandId: 'reopen', eventId: fixture.eventId }, { actorMemberId: host.id })).resolves.toMatchObject({ phase: 'final', recruitmentStatus: 'open' })
    await expect(closeEvent({ commandId: 'manual-close', eventId: fixture.eventId }, { actorMemberId: host.id })).resolves.toMatchObject({ phase: 'final', recruitmentStatus: 'closed' })
    await reopenRecruitment({ commandId: 'reopen-again', eventId: fixture.eventId }, { actorMemberId: host.id })
    await acceptFinalTime({ commandId: 'refill', eventId: fixture.eventId, proposalId: fixture.proposalId }, { actorMemberId: newcomer.id })
    expect(await listConfirmedSchedules(host.id, range)).toMatchObject([{ ...calendarBefore[0], activeParticipantCount: 2 }])
    const after = await withClient(async (client) => ({ event: (await client.query('SELECT current_proposal_id FROM events WHERE id=$1', [fixture.eventId])).rows[0], proposal: (await client.query('SELECT starts_at,ends_at,status FROM event_schedule_proposals WHERE id=$1', [fixture.proposalId])).rows[0], oldVotes: (await client.query("SELECT jsonb_agg(to_jsonb(pr) ORDER BY pr.id) AS rows FROM proposal_responses pr WHERE proposal_id=$1 AND participation_id=$2", [fixture.proposalId, hostParticipation])).rows[0]!.rows, allVotes: (await client.query('SELECT count(*)::text AS value FROM proposal_responses WHERE proposal_id=$1', [fixture.proposalId])).rows[0]!.value, oldJobs: (await client.query("SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n WHERE semantic_key LIKE 'old:%'")).rows[0]!.rows, newJobs: (await client.query<{ readonly participationId: string }>("SELECT payload::jsonb ->> 'participationId' AS \"participationId\" FROM notification_outbox WHERE semantic_key NOT LIKE 'old:%' ORDER BY id")).rows }))
    expect(after.event).toEqual(before.event); expect(after.proposal).toEqual(before.proposal); expect(after.oldVotes).toEqual(before.oldVotes); expect(after.allVotes).toBe('2'); expect(after.oldJobs).toEqual(before.jobs); expect(after.newJobs).toHaveLength(3); expect(after.newJobs.every((job) => job.participationId !== hostParticipation)).toBe(true)
  })
})
