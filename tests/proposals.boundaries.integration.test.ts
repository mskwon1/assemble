import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule, setProposalDeadline } from '../src/modules/events/proposals.js'
import { EventError, cancelEvent, createEvent, joinEvent, leaveEvent, getEventDetail, listMyEvents } from '../src/modules/events/service.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const slot = [{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T03:00:00.000Z' }]
type Member = { readonly id: string }
type Fixture = Awaited<ReturnType<typeof fixture>>
type Job = { readonly id: string; readonly participationId: string }

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await withClient(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Proposal boundary fixture')") }) }
async function member(name: string): Promise<Member> { return withClient(async (client) => { const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, name, `${user}@fixture.invalid`]); const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, `subject-${user}`, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id]); return result.rows[0]! }) }
async function fixture(people = 2) { const host = await member('host'); const guests = await Promise.all([...Array(people - 1)].map((_, index) => member(`guest-${index}`))); const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: people, durationMinutes: 60 }, { actorMemberId: host.id }); for (const guest of guests) await joinEvent({ commandId: `join:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: guest.id }); const roundId = await withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [event.eventId])).rows[0]!.id); const all = [host, ...guests]; const participation = await Promise.all(all.map((person) => withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2', [event.eventId, person.id])).rows[0]!.id))); return { eventId: event.eventId, roundId, host, guests, all, participation } }
async function submitAll(value: Fixture): Promise<void> { await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `submit:${index}:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, participationId: value.participation[index]!, ranges: slot }, { actorMemberId: person.id }))) }
async function submitRound(value: Fixture, roundId: string): Promise<void> { await Promise.all(value.all.map((person, index) => submitAvailability({ commandId: `resubmit:${index}:${randomUUID()}`, eventId: value.eventId, roundId, participationId: value.participation[index]!, ranges: slot }, { actorMemberId: person.id }))) }
async function pending(value: Fixture) { await submitAll(value); const result = await proposeSchedule({ commandId: `propose:${randomUUID()}`, eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id }); if (!('proposalId' in result) || result.phase !== 'proposed') throw new Error('fixture did not create a pending proposal'); return result }
async function jobs(proposalId: string): Promise<readonly Job[]> { return withClient(async (client) => (await client.query<Job>(`SELECT n.id,(n.payload::jsonb ->> 'participationId')::uuid AS "participationId" FROM notification_outbox n WHERE n.kind='proposal-request.v1' AND n.semantic_key LIKE $1 ORDER BY n.id`, [`proposal:${proposalId}:%`])).rows) }
async function jobSnapshot(ids: readonly string[]): Promise<unknown> { return withClient(async (client) => (await client.query<{ readonly rows: unknown }>('SELECT json_agg(row_to_json(n) ORDER BY n.id) AS rows FROM notification_outbox n WHERE n.id=ANY($1::uuid[])', [ids])).rows[0]!.rows) }
async function confirmedRows(proposalId: string) { return withClient(async (client) => (await client.query<{ readonly participationId: string; readonly current: boolean; readonly state: string; readonly failure: string | null; readonly count: string }>(`SELECT (n.payload::jsonb ->> 'participationId')::uuid AS "participationId",p.left_at IS NULL AS current,n.state,n.failure_code AS failure,count(*) OVER (PARTITION BY n.semantic_key) AS count FROM notification_outbox n JOIN event_participations p ON p.id=(n.payload::jsonb ->> 'participationId')::uuid WHERE n.kind='event-confirmed.v1' AND n.semantic_key LIKE $1 ORDER BY "participationId"`, [`proposal:${proposalId}:%`])).rows) }
async function fakeDateOnly<T>(now: string, operation: () => Promise<T>): Promise<T> { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(now)); try { return await operation() } finally { vi.useRealTimers() } }

describe('proposal boundaries (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterEach(() => vi.useRealTimers())
  afterAll(reset)

  it('revives only the current unanswered expired request while a deadline extension preserves every excluded row', async () => {
    const value = await fixture(8); const oldProposal = await pending(value); const oldJob = (await jobs(oldProposal.proposalId))[0]!
    const reopened = await answerProposal({ commandId: 'reject-before-next-proposal', eventId: value.eventId, proposalId: oldProposal.proposalId, participationId: value.participation[1]!, answer: 'reject' }, { actorMemberId: value.guests[0]!.id })
    if (reopened.phase !== 'availability') throw new Error('expected reopened availability')
    await submitRound(value, reopened.roundId)
    const proposal = await proposeSchedule({ commandId: 'next-proposal', eventId: value.eventId, roundId: reopened.roundId, startAt: slot[0]!.startAt }, { actorMemberId: value.host.id })
    if (!('proposalId' in proposal) || proposal.phase !== 'proposed') throw new Error('expected current pending proposal')
    const currentJobs = await jobs(proposal.proposalId)
    const byParticipation = new Map(currentJobs.map((job) => [job.participationId, job]))
    const revivable = byParticipation.get(value.participation[1]!)!
    const answered = byParticipation.get(value.participation[2]!)!
    const departed = byParticipation.get(value.participation[3]!)!
    const delivered = byParticipation.get(value.participation[4]!)!
    const failed = byParticipation.get(value.participation[5]!)!
    const otherCancelled = byParticipation.get(value.participation[6]!)!
    await answerProposal({ commandId: 'answer-before-extension', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[2]!, answer: 'agree' }, { actorMemberId: value.guests[1]!.id })
    await leaveEvent({ commandId: 'leave-before-extension', eventId: value.eventId }, { actorMemberId: value.guests[2]!.id })
    await withClient(async (client) => {
      await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='expired',delivery_cycle_count=7 WHERE id=ANY($1::uuid[])", [[revivable.id, answered.id, departed.id]])
      await client.query("UPDATE notification_outbox SET state='delivered',failure_code='done' WHERE id=$1", [delivered.id])
      await client.query("UPDATE notification_outbox SET state='failed_terminal',failure_code='permanent' WHERE id=$1", [failed.id])
      await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='proposal_rejected' WHERE id=$1", [otherCancelled.id])
    })
    await withClient((client) => client.query("UPDATE notification_outbox SET state='cancelled',failure_code='expired' WHERE id=$1", [oldJob.id]))
    const excludedIds = [answered.id, departed.id, delivered.id, failed.id, otherCancelled.id, oldJob.id]
    const before = await jobSnapshot(excludedIds)
    const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
    await setProposalDeadline({ commandId: 'extend-only-current-unanswered', eventId: value.eventId, proposalId: proposal.proposalId, deadlineAt: deadline }, { actorMemberId: value.host.id })
    expect(await jobSnapshot(excludedIds)).toEqual(before)
    await expect(withClient(async (client) => (await client.query<{ readonly state: string; readonly failure: string | null; readonly expires: Date; readonly cycles: number }>('SELECT state,failure_code AS failure,expires_at AS expires,delivery_cycle_count AS cycles FROM notification_outbox WHERE id=$1', [revivable.id])).rows[0]!)).resolves.toEqual({ state: 'scheduled', failure: null, expires: new Date(deadline), cycles: 7 })
  })

  it('offers only an outstanding reply, then only host recovery at the deadline and start boundaries', async () => {
    const { value, proposal } = await fakeDateOnly('2099-01-04T01:00:00Z', async () => {
      const value = await fixture(3)
      return { value, proposal: await pending(value) }
    })
    const check = async (actor: Member, kind?: string) => {
      const expected = kind ? [{ kind, proposalId: proposal.proposalId }] : []
      expect((await getEventDetail(actor.id, value.eventId))?.nextActions).toEqual(expected)
      expect((await listMyEvents(actor.id)).find(event => event.id === value.eventId)?.nextActions).toEqual(expected)
    }
    await fakeDateOnly('2099-01-04T02:00:00Z', async () => {
      await check(value.host)
      const guest = value.guests[0]!
      await check(guest, 'respond')
      await answerProposal({ commandId: randomUUID(), eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: guest.id })
      await check(guest)
      await check(value.guests[1]!, 'respond')
    })
    await fakeDateOnly(proposal.deadlineAt, async () => {
      await check(value.host, 'manage-proposal')
      await check(value.guests[1]!)
    })
    await fakeDateOnly(slot[0]!.startAt, async () => {
      await check(value.host, 'recoordinate')
      await check(value.guests[1]!)
    })
  })

  it('keeps proposal start and deadline caps strict at equality, but host reject reopens after either boundary', async () => {
    const atCap = await fakeDateOnly('2099-01-05T01:00:00.000Z', async () => {
      const value = await fixture(); const proposal = await pending(value)
      expect(proposal.deadlineAt).toBe('2099-01-06T01:00:00.000Z')
      await expect(setProposalDeadline({ commandId: 'deadline-after-start', eventId: value.eventId, proposalId: proposal.proposalId, deadlineAt: '2099-01-06T01:00:00.001Z' }, { actorMemberId: value.host.id })).rejects.toBeInstanceOf(EventError)
      await withClient((client) => client.query('UPDATE event_schedule_proposals SET deadline_at=$2 WHERE id=$1', [proposal.proposalId, '2099-01-06T01:00:00.000Z']))
      return { value, proposal }
    })
    await fakeDateOnly('2099-01-06T01:00:00.000Z', async () => {
      await expect(answerProposal({ commandId: 'agree-at-deadline-and-start', eventId: atCap.value.eventId, proposalId: atCap.proposal.proposalId, participationId: atCap.value.participation[1]!, answer: 'agree' }, { actorMemberId: atCap.value.guests[0]!.id })).rejects.toBeInstanceOf(EventError)
      await expect(leaveEvent({ commandId: 'leave-at-deadline-and-start', eventId: atCap.value.eventId }, { actorMemberId: atCap.value.guests[0]!.id })).resolves.toMatchObject({ phase: 'proposed' })
    })
    await fakeDateOnly('2099-01-04T01:00:00.000Z', async () => { const value = await fixture(); const proposal = await pending(value); expect(proposal.deadlineAt).toBe('2099-01-05T01:00:00.000Z') })
    await fakeDateOnly('2099-01-05T12:00:00.000Z', async () => { const value = await fixture(); const proposal = await pending(value); expect(proposal.deadlineAt).toBe('2099-01-06T01:00:00.000Z') })
    const afterDeadline = await fakeDateOnly('2099-01-05T01:00:00.000Z', async () => {
      const value = await fixture(); const proposal = await pending(value)
      await withClient((client) => client.query('UPDATE event_schedule_proposals SET deadline_at=$2 WHERE id=$1', [proposal.proposalId, '2099-01-05T02:00:00.000Z']))
      return { value, proposal }
    })
    await fakeDateOnly('2099-01-05T03:00:00.000Z', async () => {
      const reopened = await answerProposal({ commandId: 'host-reject-after-deadline', eventId: afterDeadline.value.eventId, proposalId: afterDeadline.proposal.proposalId, participationId: afterDeadline.value.participation[0]!, answer: 'reject' }, { actorMemberId: afterDeadline.value.host.id })
      expect(reopened).toMatchObject({ phase: 'availability' })
    })
    const afterStart = await fakeDateOnly('2099-01-05T01:00:00.000Z', async () => { const value = await fixture(); return { value, proposal: await pending(value) } })
    await fakeDateOnly('2099-01-06T02:00:00.000Z', async () => {
      const reopened = await answerProposal({ commandId: 'host-reject-after-start', eventId: afterStart.value.eventId, proposalId: afterStart.proposal.proposalId, participationId: afterStart.value.participation[0]!, answer: 'reject' }, { actorMemberId: afterStart.value.host.id })
      expect(reopened).toMatchObject({ phase: 'availability' })
    })
  })

  it('serializes last agree, reject, leave, and cancel with receipts matching returned results and a valid finalization', async () => {
    const value = await fixture(3); const proposal = await pending(value)
    const commands = [
      { id: 'race-last-agree', actor: value.guests[0]!.id, run: () => answerProposal({ commandId: 'race-last-agree', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id }) },
      { id: 'race-reject', actor: value.guests[1]!.id, run: () => answerProposal({ commandId: 'race-reject', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[2]!, answer: 'reject' }, { actorMemberId: value.guests[1]!.id }) },
      { id: 'race-leave', actor: value.guests[1]!.id, run: () => leaveEvent({ commandId: 'race-leave', eventId: value.eventId }, { actorMemberId: value.guests[1]!.id }) },
      { id: 'race-cancel', actor: value.host.id, run: () => cancelEvent({ commandId: 'race-cancel', eventId: value.eventId }, { actorMemberId: value.host.id }) },
    ] as const
    const outcomes = await Promise.allSettled(commands.map((command) => command.run()))
    const receipts = await withClient(async (client) => (await client.query<{ readonly actor: string; readonly id: string; readonly result: string }>('SELECT actor_member_id AS actor,command_id AS id,result FROM event_commands WHERE command_id=ANY($1::text[])', [commands.map((command) => command.id)])).rows)
    for (const [index, outcome] of outcomes.entries()) {
      const command = commands[index]!
      const receipt = receipts.find((row) => row.actor === command.actor && row.id === command.id)
      if (outcome.status === 'fulfilled') expect(receipt && JSON.parse(receipt.result)).toEqual(outcome.value)
      else expect(receipt).toBeUndefined()
    }
    const state = await withClient(async (client) => (await client.query<{ readonly phase: string; readonly currentProposalId: string | null; readonly status: string; readonly roundId: string; readonly active: number; readonly agreed: number }>(`SELECT e.phase,e.current_proposal_id AS "currentProposalId",p.status,e.current_round_id AS "roundId",(SELECT count(*)::int FROM event_participations ep WHERE ep.event_id=e.id AND ep.left_at IS NULL) AS active,(SELECT count(*)::int FROM proposal_responses r JOIN event_participations ep ON ep.id=r.participation_id WHERE r.proposal_id=p.id AND ep.left_at IS NULL AND r.answer='agree') AS agreed FROM events e JOIN event_schedule_proposals p ON p.id=$2 WHERE e.id=$1`, [value.eventId, proposal.proposalId])).rows[0]!)
    const cancellation = outcomes[3]
    if (state.phase === 'final') { expect(state).toMatchObject({ status: 'final', currentProposalId: proposal.proposalId }); expect(state.agreed).toBe(state.active) }
    if (state.phase === 'availability') expect(state).toMatchObject({ status: 'rejected', currentProposalId: null })
    if (state.phase === 'cancelled') { expect(cancellation).toMatchObject({ status: 'fulfilled' }); expect(['final', 'rejected', 'cancelled']).toContain(state.status) }
    const notices = await withClient(async (client) => (await client.query<{ readonly key: string; readonly count: string }>("SELECT semantic_key AS key,count(*) FROM notification_outbox WHERE kind='event-confirmed.v1' AND semantic_key LIKE $1 GROUP BY semantic_key", [`proposal:${proposal.proposalId}:%`])).rows)
    expect(notices.every((notice) => Number(notice.count) === 1)).toBe(true)
    if (state.status === 'final') expect(notices).toHaveLength(state.active)
  })

  it('keeps historical confirmation rows when finalization wins the lock and cancels a departed recipient before send', async () => {
    const value = await fixture(3); const proposal = await pending(value)
    await answerProposal({ commandId: 'first-agree', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id })
    const lastAgree = { commandId: 'duplicate-last-agree', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[2]!, answer: 'agree' as const }
    const pool = new Pool({ connectionString }); const client = await pool.connect()
    try { await client.query('BEGIN'); await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [value.eventId]); const first = await answerProposal(lastAgree, { actorMemberId: value.guests[1]!.id, client }); const duplicate = await answerProposal(lastAgree, { actorMemberId: value.guests[1]!.id, client }); expect(duplicate).toEqual(first); const departure = leaveEvent({ commandId: 'leave-after-final', eventId: value.eventId }, { actorMemberId: value.guests[0]!.id }); await client.query('COMMIT'); await expect(departure).resolves.toMatchObject({ phase: 'final' }) } finally { await client.query('ROLLBACK').catch(() => undefined); client.release(); await pool.end() }
    const beforeWorker = await confirmedRows(proposal.proposalId)
    expect(beforeWorker).toHaveLength(3); expect(beforeWorker.filter((row) => row.current)).toHaveLength(2); expect(beforeWorker.every((row) => row.count === '1')).toBe(true)
    const sends: string[] = []; const originalToken = process.env.DISCORD_BOT_TOKEN; const originalOrigin = process.env.BETTER_AUTH_URL
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'; process.env.BETTER_AUTH_URL = 'https://schedule.example.test'
    try { await withClient((client) => runNotificationBatch({ client, registry: new Map([['event-confirmed.v1:1', productionNotificationRegistry.get('event-confirmed.v1:1')!]]), discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async ({ recipientId }) => { sends.push(recipientId); return { ok: true as const, channelId: 'fixture', messageId: randomUUID() } } } })) } finally { if (originalToken === undefined) delete process.env.DISCORD_BOT_TOKEN; else process.env.DISCORD_BOT_TOKEN = originalToken; if (originalOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = originalOrigin }
    const afterWorker = await confirmedRows(proposal.proposalId)
    expect(afterWorker.filter((row) => row.current).map((row) => row.state)).toEqual(['delivered', 'delivered']); expect(afterWorker.find((row) => !row.current)).toMatchObject({ state: 'cancelled', failure: 'stale_confirmation' }); expect(sends).toHaveLength(2)
  })

  it('creates confirmation rows only for the current roster when departure wins the lock before finalization', async () => {
    const value = await fixture(3); const proposal = await pending(value)
    await answerProposal({ commandId: 'first-agree-before-leave', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[1]!, answer: 'agree' }, { actorMemberId: value.guests[0]!.id })
    const pool = new Pool({ connectionString }); const client = await pool.connect()
    try { await client.query('BEGIN'); await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [value.eventId]); await leaveEvent({ commandId: 'leave-before-final', eventId: value.eventId }, { actorMemberId: value.guests[0]!.id, client }); const final = answerProposal({ commandId: 'last-agree-after-leave', eventId: value.eventId, proposalId: proposal.proposalId, participationId: value.participation[2]!, answer: 'agree' }, { actorMemberId: value.guests[1]!.id }); await client.query('COMMIT'); await expect(final).resolves.toMatchObject({ phase: 'final' }) } finally { await client.query('ROLLBACK').catch(() => undefined); client.release(); await pool.end() }
    const rows = await confirmedRows(proposal.proposalId)
    expect(rows).toHaveLength(2); expect(rows.every((row) => row.current && row.count === '1')).toBe(true)
  })

  it('deduplicates concurrent identical proposals and rolls event pointers back with the proposal transaction', async () => {
    const value = await fixture(); await submitAll(value)
    const input = { commandId: 'same-propose-command', eventId: value.eventId, roundId: value.roundId, startAt: slot[0]!.startAt }
    const [first, second] = await Promise.all([proposeSchedule(input, { actorMemberId: value.host.id }), proposeSchedule(input, { actorMemberId: value.host.id })])
    expect(second).toEqual(first); if (!('proposalId' in first)) throw new Error('expected pending proposal')
    await expect(withClient(async (client) => (await client.query<{ readonly proposals: string; readonly votes: string; readonly requests: string; readonly receipts: string }>(`SELECT (SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1) AS proposals,(SELECT count(*) FROM proposal_responses WHERE proposal_id=$2) AS votes,(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND semantic_key LIKE $3) AS requests,(SELECT count(*) FROM event_commands WHERE actor_member_id=$4 AND command_id=$5) AS receipts`, [value.eventId, first.proposalId, `proposal:${first.proposalId}:%`, value.host.id, input.commandId])).rows[0]!)).resolves.toEqual({ proposals: '1', votes: '1', requests: '1', receipts: '1' })
    const rolled = await fixture(); await submitAll(rolled)
    await withClient(async (client) => { await client.query('BEGIN'); await proposeSchedule({ commandId: 'rolled-pointer', eventId: rolled.eventId, roundId: rolled.roundId, startAt: slot[0]!.startAt }, { actorMemberId: rolled.host.id, client }); await client.query('ROLLBACK') })
    await expect(withClient(async (client) => (await client.query<{ readonly phase: string; readonly proposalId: string | null; readonly roundId: string }>('SELECT phase,current_proposal_id AS "proposalId",current_round_id AS "roundId" FROM events WHERE id=$1', [rolled.eventId])).rows[0]!)).resolves.toEqual({ phase: 'availability', proposalId: null, roundId: rolled.roundId })
    await expect(withClient(async (client) => (await client.query<{ readonly proposals: string; readonly votes: string; readonly jobs: string; readonly receipts: string }>(`SELECT (SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1) AS proposals,(SELECT count(*) FROM proposal_responses r JOIN event_schedule_proposals p ON p.id=r.proposal_id WHERE p.event_id=$1) AS votes,(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND payload LIKE $2) AS jobs,(SELECT count(*) FROM event_commands WHERE command_id='rolled-pointer') AS receipts`, [rolled.eventId, `%${rolled.eventId}%`])).rows[0]!)).resolves.toEqual({ proposals: '0', votes: '0', jobs: '0', receipts: '0' })
  })
})
