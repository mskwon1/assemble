import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { listConfirmedSchedules } from '../src/modules/events/calendar.js'
import { answerProposal, proposeSchedule, rescheduleEvent } from '../src/modules/events/proposals.js'
import { closeEvent, createEvent, joinEvent } from '../src/modules/events/service.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'
import type { DiscordClient } from '../src/modules/notifications/discord-client.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T04:00:00+00:00' }]

type Member = { readonly id: string }
type Fixture = { readonly eventId: string; readonly roundId: string; readonly host: Member; readonly guests: readonly Member[]; readonly participants: readonly string[] }

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await withClient(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Reschedule fixture')") }) }
async function member(name: string): Promise<Member> { return withClient(async (client) => { const userId = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`]); const row = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `subject-${userId}`, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [row.rows[0]!.id]); return { id: row.rows[0]!.id } }) }
async function fixture(people = 2): Promise<Fixture> {
  const host = await member('host'); const guests = await Promise.all([...Array(people - 1)].map((_, index) => member(`guest-${index}`)))
  const created = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: Math.max(2, people), durationMinutes: 60 }, { actorMemberId: host.id })
  for (const guest of guests) await joinEvent({ commandId: `join:${randomUUID()}`, eventId: created.eventId }, { actorMemberId: guest.id })
  if (people === 1) await closeEvent({ commandId: 'close-solo', eventId: created.eventId }, { actorMemberId: host.id })
  const values = [host, ...guests]
  const rows = await withClient(async (client) => ({ roundId: (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [created.eventId])).rows[0]!.id, participants: await Promise.all(values.map(async (person) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2', [created.eventId, person.id])).rows[0]!.id)) }))
  return { eventId: created.eventId, roundId: rows.roundId, host, guests, participants: rows.participants }
}
async function finalProposal(value: Fixture) {
  const people = [value.host, ...value.guests]
  await Promise.all(people.map((person, index) => submitAvailability({ commandId: `availability:${index}:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participants[index]!, ranges: range }, { actorMemberId: person.id })))
  const pending = await proposeSchedule({ commandId: `propose:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, startAt: range[0]!.startAt }, { actorMemberId: value.host.id })
  if (!('proposalId' in pending)) throw new Error('proposal was not created')
  if (pending.phase === 'proposed') for (const [index, guest] of value.guests.entries()) await answerProposal({ commandId: `agree:${index}:${randomUUID()}`, eventId: value.eventId, proposalId: pending.proposalId, participationId: value.participants[index + 1]!, answer: 'agree' }, { actorMemberId: guest.id })
  return pending
}

async function addOldJobs(eventId: string, proposalId: string, memberId: string): Promise<void> {
  const states = ['scheduled', 'leased', 'retry_wait', 'paused_readiness', 'paused_provider', 'blocked_unsupported_kind', 'delivered', 'failed_terminal'] as const
  const kinds = ['proposal-request.v1', 'event-confirmed.v1', 'schedule-reminder.v1'] as const
  await withClient(async (client) => {
    for (const [index, state] of states.entries()) await client.query(`INSERT INTO notification_outbox (kind,payload_version,payload,semantic_key,recipient_key,resolved_recipient_member_id,resolved_delivery_generation,scheduled_at,next_attempt_at,expires_at,state,lease_token,lease_expires_at)
      VALUES ($1,1,$2,'proposal:' || $3::text || ':fixture:' || $4,$5,$6,1,now(),now(),now()+interval '1 day',$7,CASE WHEN $7='leased' THEN gen_random_uuid() ELSE NULL END,CASE WHEN $7='leased' THEN now()+interval '1 minute' ELSE NULL END)`, [kinds[index % kinds.length], JSON.stringify({ eventId, proposalId }), proposalId, state, `member:${memberId}`, memberId, state])
  })
}

const discord = (sendMessage: DiscordClient['sendMessage']): DiscordClient => ({ sendTestMessage: async () => ({ ok: true }), sendMessage })

describe('reschedule command (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('replaces a final proposal, preserves its history, and fences its recoverable notifications', async () => {
    const value = await fixture(); const old = await finalProposal(value)
    const result = await rescheduleEvent({ commandId: 'reschedule-normal', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
    expect(result).toMatchObject({ eventId: value.eventId, phase: 'proposed', recruitmentStatus: 'closed' })
    if (!('proposalId' in result)) throw new Error('reschedule did not return a proposal')
    const rows = await withClient(async (client) => (await client.query<{ readonly oldStatus: string; readonly oldVotes: string; readonly currentProposalId: string; readonly phase: string; readonly cancelled: string; readonly pendingRequests: string }>(`SELECT (SELECT status FROM event_schedule_proposals WHERE id=$2) AS "oldStatus",(SELECT count(*) FROM proposal_responses WHERE proposal_id=$2) AS "oldVotes",e.current_proposal_id AS "currentProposalId",e.phase,(SELECT count(*) FROM notification_outbox WHERE semantic_key LIKE 'proposal:' || $2 || ':%' AND state='cancelled') AS cancelled,(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND semantic_key LIKE 'proposal:' || $3 || ':%' AND state='scheduled') AS "pendingRequests" FROM events e WHERE e.id=$1`, [value.eventId, old.proposalId, result.proposalId])).rows[0]!)
    expect(rows).toMatchObject({ oldStatus: 'final', oldVotes: '2', currentProposalId: result.proposalId, phase: 'proposed', pendingRequests: '1' })
    expect(Number(rows.cancelled)).toBeGreaterThan(0)
  })

  it('finalizes immediately for a solo host and rejects a stale final proposal id', async () => {
    const value = await fixture(1); const old = await finalProposal(value)
    const result = await rescheduleEvent({ commandId: 'reschedule-solo', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
    expect(result).toMatchObject({ phase: 'final', recruitmentStatus: 'closed' })
    await expect(rescheduleEvent({ commandId: 'reschedule-stale', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:30:00+00:00' }, { actorMemberId: value.host.id })).rejects.toThrow()
  })

  it.each([
    ['a non-host', (value: Fixture, old: { readonly proposalId: string }) => rescheduleEvent({ commandId: 'non-host', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.guests[0]!.id })],
    ['a missing-offset instant', (value: Fixture, old: { readonly proposalId: string }) => rescheduleEvent({ commandId: 'offset', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00' }, { actorMemberId: value.host.id })],
    ['a non-30-minute instant', (value: Fixture, old: { readonly proposalId: string }) => rescheduleEvent({ commandId: 'slot', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:15:00+00:00' }, { actorMemberId: value.host.id })],
    ['the unchanged instant', (value: Fixture, old: { readonly proposalId: string }) => rescheduleEvent({ commandId: 'same', eventId: value.eventId, proposalId: old.proposalId, startAt: range[0]!.startAt }, { actorMemberId: value.host.id })],
    ['an end beyond the period', (value: Fixture, old: { readonly proposalId: string }) => rescheduleEvent({ commandId: 'outside', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-11T14:30:00+00:00' }, { actorMemberId: value.host.id })],
  ])('rejects %s without changing the final schedule', async (_name, command) => {
    const value = await fixture(); const old = await finalProposal(value)
    await expect(command(value, old)).rejects.toThrow()
    const row = await withClient(async (client) => (await client.query<{ readonly phase: string; readonly current: string; readonly proposals: string }>(`SELECT e.phase,e.current_proposal_id AS current,(SELECT count(*)::text FROM event_schedule_proposals WHERE event_id=e.id) AS proposals FROM events e WHERE e.id=$1`, [value.eventId])).rows[0]!)
    expect(row).toEqual({ phase: 'final', current: old.proposalId, proposals: '1' })
  })

  it('allows explicit recovery from a historical final start, and does not use prior availability as new consent', async () => {
    const value = await fixture(); const old = await finalProposal(value)
    await withClient((client) => client.query("UPDATE event_schedule_proposals SET starts_at=now()-interval '1 hour',ends_at=now()-interval '1 minute' WHERE id=$1", [old.proposalId]))
    const result = await rescheduleEvent({ commandId: 'recover-past', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
    if (!('proposalId' in result)) throw new Error('missing replacement proposal')
    const votes = await withClient(async (client) => (await client.query<{ readonly memberId: string; readonly answer: string }>(`SELECT ep.member_id AS "memberId",pr.answer FROM proposal_responses pr JOIN event_participations ep ON ep.id=pr.participation_id WHERE pr.proposal_id=$1`, [result.proposalId])).rows)
    expect(votes).toEqual([{ memberId: value.host.id, answer: 'agree' }])
  })

  it('fences all recoverable old notification kinds while retaining terminal history and removes the old calendar entry', async () => {
    const value = await fixture(); const old = await finalProposal(value); await addOldJobs(value.eventId, old.proposalId, value.host.id)
    expect(await listConfirmedSchedules(value.host.id, { startsAt: '2099-01-05T00:00:00+00:00', endsAt: '2099-01-07T00:00:00+00:00' })).toHaveLength(1)
    const result = await rescheduleEvent({ commandId: 'all-old-jobs', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
    const rows = await withClient(async (client) => (await client.query<{ readonly key: string; readonly state: string; readonly lease: string | null }>(`SELECT semantic_key AS key,state,lease_token AS lease FROM notification_outbox WHERE semantic_key LIKE 'proposal:' || $1::text || ':fixture:%' ORDER BY key`, [old.proposalId])).rows)
    for (const row of rows) {
      const original = row.key.split(':').at(-1)!
      if (['delivered', 'failed_terminal'].includes(original)) expect(row.state).toBe(original)
      else expect(row).toMatchObject({ state: 'cancelled', lease: null })
    }
    expect(await listConfirmedSchedules(value.host.id, { startsAt: '2099-01-05T00:00:00+00:00', endsAt: '2099-01-07T00:00:00+00:00' })).toEqual([])
    if (!('proposalId' in result)) throw new Error('missing replacement proposal')
    expect((await withClient(async (client) => client.query(`SELECT count(*)::text AS count FROM notification_outbox WHERE kind='proposal-request.v1' AND payload::jsonb ->> 'proposalId'=$1`, [result.proposalId]))).rows).toEqual([{ count: '1' }])
  })

  it('replays only the exact successful command and re-finalizes with fresh confirmations and future-only reminders', async () => {
    const value = await fixture(); const old = await finalProposal(value)
    const input = { commandId: 'exact-replay', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }
    const proposed = await rescheduleEvent(input, { actorMemberId: value.host.id })
    await expect(rescheduleEvent(input, { actorMemberId: value.host.id })).resolves.toEqual(proposed)
    await expect(rescheduleEvent({ ...input, startAt: '2099-01-06T02:30:00+00:00' }, { actorMemberId: value.host.id })).rejects.toThrow('different input')
    if (!('proposalId' in proposed)) throw new Error('missing proposal')
    await expect(answerProposal({ commandId: 'new-agree', eventId: value.eventId, proposalId: proposed.proposalId, participationId: value.participants[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id })).resolves.toMatchObject({ phase: 'final' })
    const state = await withClient(async (client) => (await client.query<{ readonly confirmations: string; readonly reminders: string; readonly status: string }>(`SELECT (SELECT count(*)::text FROM notification_outbox WHERE kind='event-confirmed.v1' AND payload::jsonb ->> 'proposalId'=$1) AS confirmations,(SELECT count(*)::text FROM notification_outbox WHERE kind='schedule-reminder.v1' AND payload::jsonb ->> 'proposalId'=$1 AND scheduled_at > now()) AS reminders,(SELECT status FROM event_schedule_proposals WHERE id=$1::uuid) AS status`, [proposed.proposalId])).rows[0]!)
    expect(state).toEqual({ confirmations: '2', reminders: '4', status: 'final' })
  })

  it('rolls back the pointer, votes, jobs, and receipt when replacement request enqueue fails', async () => {
    const value = await fixture(); const old = await finalProposal(value)
    const before = await withClient(async (client) => ({
      event: (await client.query('SELECT phase,recruitment_status,current_proposal_id FROM events WHERE id=$1', [value.eventId])).rows[0],
      votes: (await client.query('SELECT jsonb_agg(to_jsonb(pr) ORDER BY id) AS rows FROM proposal_responses pr WHERE proposal_id=$1', [old.proposalId])).rows[0]!.rows,
      jobs: (await client.query('SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n')).rows[0]!.rows,
    }))
    await withClient((client) => client.query("CREATE FUNCTION fail_reschedule_request() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind='proposal-request.v1' THEN RAISE EXCEPTION 'reschedule request failed'; END IF; RETURN NEW; END $$").then(() => client.query('CREATE TRIGGER fail_reschedule_request BEFORE INSERT ON notification_outbox FOR EACH ROW EXECUTE FUNCTION fail_reschedule_request()')))
    try { await expect(rescheduleEvent({ commandId: 'rollback-reschedule', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })).rejects.toThrow('reschedule request failed') } finally { await withClient((client) => client.query('DROP TRIGGER IF EXISTS fail_reschedule_request ON notification_outbox').then(() => client.query('DROP FUNCTION IF EXISTS fail_reschedule_request()'))) }
    const after = await withClient(async (client) => ({
      event: (await client.query('SELECT phase,recruitment_status,current_proposal_id FROM events WHERE id=$1', [value.eventId])).rows[0],
      votes: (await client.query('SELECT jsonb_agg(to_jsonb(pr) ORDER BY id) AS rows FROM proposal_responses pr WHERE proposal_id=$1', [old.proposalId])).rows[0]!.rows,
      jobs: (await client.query('SELECT jsonb_agg(to_jsonb(n) ORDER BY id) AS rows FROM notification_outbox n')).rows[0]!.rows,
      receipt: (await client.query("SELECT count(*)::text AS count FROM event_commands WHERE command_id='rollback-reschedule'")).rows[0]!.count,
      proposals: (await client.query('SELECT count(*)::text AS count FROM event_schedule_proposals WHERE event_id=$1', [value.eventId])).rows[0]!.count,
    }))
    expect(after).toEqual({ ...before, receipt: '0', proposals: '1' })
  })

  it('runs every stale old proposal notification handler after reschedule without HTTP', async () => {
    process.env.DISCORD_BOT_TOKEN = 'test-token'; process.env.BETTER_AUTH_URL = 'https://fixture.invalid'
    try {
      const value = await fixture(); const old = await finalProposal(value)
      await rescheduleEvent({ commandId: 'stale-worker', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
      await withClient((client) => client.query(`UPDATE notification_outbox SET next_attempt_at=now()+interval '1 hour' WHERE payload::jsonb ->> 'proposalId' <> $1`, [old.proposalId]))
      await withClient((client) => client.query(`UPDATE notification_outbox SET state='scheduled',failure_code=NULL,next_attempt_at=now()-interval '1 second',scheduled_at=now()-interval '1 second',expires_at=now()+interval '1 day' WHERE kind IN ('proposal-request.v1','event-confirmed.v1','schedule-reminder.v1') AND payload::jsonb ->> 'proposalId'=$1`, [old.proposalId]))
      let sends = 0
      await withClient((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: discord(async () => { sends += 1; return { ok: true, channelId: 'unexpected', messageId: 'unexpected' } }), limit: 20 }))
      expect(sends).toBe(0)
      expect((await withClient(async (client) => client.query<{ readonly kind: string; readonly state: string; readonly failure: string }>(`SELECT kind,state,failure_code AS failure FROM notification_outbox WHERE kind IN ('proposal-request.v1','event-confirmed.v1','schedule-reminder.v1') AND payload::jsonb ->> 'proposalId'=$1 ORDER BY kind`, [old.proposalId]))).rows).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: 'proposal-request.v1', state: 'cancelled', failure: 'stale_proposal' }),
        expect.objectContaining({ kind: 'event-confirmed.v1', state: 'cancelled', failure: 'stale_confirmation' }),
        expect.objectContaining({ kind: 'schedule-reminder.v1', state: 'cancelled', failure: 'stale_schedule' }),
      ]))
    } finally { delete process.env.DISCORD_BOT_TOKEN; delete process.env.BETTER_AUTH_URL }
  })

  it('caps replacement deadlines at the earlier new start or now plus one day and schedules only future reminder boundaries', async () => {
    vi.useFakeTimers({ now: new Date('2099-01-05T00:00:00Z'), toFake: ['Date'] })
    try {
      const near = await fixture(); const nearOld = await finalProposal(near); const nearResult = await rescheduleEvent({ commandId: 'deadline-new-start', eventId: near.eventId, proposalId: nearOld.proposalId, startAt: '2099-01-05T06:00:00+00:00' }, { actorMemberId: near.host.id })
      expect(nearResult.deadlineAt).toBe('2099-01-05T06:00:00.000Z')
      const far = await fixture(); const farOld = await finalProposal(far); const farResult = await rescheduleEvent({ commandId: 'deadline-one-day', eventId: far.eventId, proposalId: farOld.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: far.host.id })
      expect(farResult.deadlineAt).toBe('2099-01-06T00:00:00.000Z')
      if (!('proposalId' in farResult)) throw new Error('replacement missing')
      await answerProposal({ commandId: 'finalize-future', eventId: far.eventId, proposalId: farResult.proposalId, participationId: far.participants[1]!, answer: 'agree' }, { actorMemberId: far.guests[0]!.id })
      expect((await withClient(async (client) => client.query<{ readonly hours: number }>(`SELECT (payload::jsonb ->> 'offsetHours')::int AS hours FROM notification_outbox WHERE kind='schedule-reminder.v1' AND payload::jsonb ->> 'proposalId'=$1 ORDER BY hours`, [farResult.proposalId]))).rows).toEqual([{ hours: 1 }, { hours: 1 }, { hours: 24 }, { hours: 24 }])
      const exact24 = await fixture(); const exact24Old = await finalProposal(exact24); const exact24Result = await rescheduleEvent({ commandId: 'reminder-exact-24', eventId: exact24.eventId, proposalId: exact24Old.proposalId, startAt: '2099-01-06T00:00:00+00:00' }, { actorMemberId: exact24.host.id })
      if (!('proposalId' in exact24Result)) throw new Error('replacement missing')
      await answerProposal({ commandId: 'finalize-exact-24', eventId: exact24.eventId, proposalId: exact24Result.proposalId, participationId: exact24.participants[1]!, answer: 'agree' }, { actorMemberId: exact24.guests[0]!.id })
      expect((await withClient(async (client) => client.query<{ readonly hours: number }>(`SELECT (payload::jsonb ->> 'offsetHours')::int AS hours FROM notification_outbox WHERE kind='schedule-reminder.v1' AND payload::jsonb ->> 'proposalId'=$1`, [exact24Result.proposalId]))).rows).toEqual([{ hours: 1 }, { hours: 1 }])
      const exact1 = await fixture(); const exact1Old = await finalProposal(exact1); const exact1Result = await rescheduleEvent({ commandId: 'reminder-exact-1', eventId: exact1.eventId, proposalId: exact1Old.proposalId, startAt: '2099-01-05T01:00:00+00:00' }, { actorMemberId: exact1.host.id })
      if (!('proposalId' in exact1Result)) throw new Error('replacement missing')
      await answerProposal({ commandId: 'finalize-exact-1', eventId: exact1.eventId, proposalId: exact1Result.proposalId, participationId: exact1.participants[1]!, answer: 'agree' }, { actorMemberId: exact1.guests[0]!.id })
      expect((await withClient(async (client) => client.query(`SELECT id FROM notification_outbox WHERE kind='schedule-reminder.v1' AND payload::jsonb ->> 'proposalId'=$1`, [exact1Result.proposalId]))).rowCount).toBe(0)
    } finally { vi.useRealTimers() }
  })

  it('rejects the replacement into a fresh draft-only round and replays that exact response after state advances', async () => {
    const value = await fixture(); const old = await finalProposal(value); const replacement = await rescheduleEvent({ commandId: 'reject-new', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })
    if (!('proposalId' in replacement)) throw new Error('replacement missing')
    const input = { commandId: 'reject-new-proposal', eventId: value.eventId, proposalId: replacement.proposalId, participationId: value.participants[1]!, answer: 'reject' as const }
    const oldVotes = await withClient(async (client) => (await client.query('SELECT jsonb_agg(to_jsonb(pr) ORDER BY id) AS rows FROM proposal_responses pr WHERE proposal_id=$1', [old.proposalId])).rows[0]!.rows)
    await expect(answerProposal({ ...input, commandId: 'reject-old', proposalId: old.proposalId }, { actorMemberId: value.guests[0]!.id })).rejects.toThrow()
    expect(await withClient(async (client) => (await client.query('SELECT jsonb_agg(to_jsonb(pr) ORDER BY id) AS rows FROM proposal_responses pr WHERE proposal_id=$1', [old.proposalId])).rows[0]!.rows)).toEqual(oldVotes)
    const rejected = await answerProposal(input, { actorMemberId: value.guests[0]!.id })
    expect(rejected).toMatchObject({ phase: 'availability', recruitmentStatus: 'closed' })
    if (!('roundId' in rejected)) throw new Error('rejection did not create a new availability round')
    await expect(answerProposal(input, { actorMemberId: value.guests[0]!.id })).resolves.toEqual(rejected)
    await expect(rescheduleEvent({ commandId: 'reject-new', eventId: value.eventId, proposalId: old.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host.id })).resolves.toEqual(replacement)
    await expect(answerProposal({ ...input, commandId: 'stale-after-reject', answer: 'agree' }, { actorMemberId: value.guests[0]!.id })).rejects.toThrow()
    const state = await withClient(async (client) => (await client.query<{ readonly oldAnswer: string; readonly newStatus: string; readonly drafts: string; readonly submitted: string }>(`SELECT (SELECT answer FROM proposal_responses WHERE proposal_id=$1 AND participation_id=$2) AS "oldAnswer",(SELECT status FROM event_schedule_proposals WHERE id=$1) AS "newStatus",(SELECT count(*)::text FROM availability_ranges r JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$3 AND r.kind='draft') AS drafts,(SELECT count(*)::text FROM availability_responses WHERE round_id=$3 AND submitted_at IS NOT NULL) AS submitted`, [replacement.proposalId, value.participants[1], rejected.roundId])).rows[0]!)
    expect(state).toEqual({ oldAnswer: 'reject', newStatus: 'rejected', drafts: '2', submitted: '0' })
  })
})
