import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { EventError, cancelEvent, createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { proposeSchedule } from '../src/modules/events/proposals.js'
import { changeAvailabilityPeriod, getAvailability, saveAvailabilityDraft, setAvailabilityDeadline, submitAvailability } from '../src/modules/events/availability.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Member = { readonly id: string }

function deferred(): { readonly promise: Promise<void>; readonly resolve: () => void } {
  let resolve: (() => void) | undefined
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve: () => resolve?.() }
}

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await withClient(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query('INSERT INTO steam_games (app_id,name) VALUES (730,\'Availability fixture\')')
  })
}

async function member(name: string): Promise<Member> {
  return withClient(async (client) => {
    const id = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [id, name, `${id}@fixture.invalid`])
    const created = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,\'active\') RETURNING id', [id, `subject-${id}`, name])
    await client.query("INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now() - interval '2 minutes',now() - interval '2 minutes')", [created.rows[0]!.id])
    return { id: created.rows[0]!.id }
  })
}

async function availabilityEvent(durationMinutes = 60, monday = '2099-01-05'): Promise<{ readonly host: Member; readonly guest: Member; readonly eventId: string; readonly roundId: string; readonly hostParticipationId: string; readonly guestParticipationId: string }> {
  const host = await member('host')
  const guest = await member('guest')
  // Existing Discord recruitments can have 30- or 90-minute play times.
  const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday }, minimum: 2, capacity: 2, durationMinutes }, { actorMemberId: host.id }, 'discord')
  const closed = await joinEvent({ commandId: `join:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: guest.id })
  const roundId = closed.phase === 'availability' ? await currentRound(event.eventId) : (() => { throw new Error('fixture did not close') })()
  return { host, guest, eventId: event.eventId, roundId, hostParticipationId: await participationId(event.eventId, host.id), guestParticipationId: await participationId(event.eventId, guest.id) }
}

async function currentRound(eventId: string): Promise<string> {
  return withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [eventId])).rows[0]!.id)
}

async function participationId(eventId: string, memberId: string): Promise<string> {
  return withClient(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).rows[0]!.id)
}

const hostRange = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T02:00:00+00:00' }]
describe('availability commands (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('changes a week to one day and enforces its midnight for availability and proposals', async () => {
    const f = await availabilityEvent(30)
    const people = [[f.host.id, f.hostParticipationId], [f.guest.id, f.guestParticipationId]] as const
    for (const [actorMemberId, participationId] of people) {
      await submitAvailability({ eventId: f.eventId, roundId: f.roundId, commandId: randomUUID(), participationId, ranges: [] }, { actorMemberId })
    }
    const next = await changeAvailabilityPeriod({ eventId: f.eventId, roundId: f.roundId, commandId: randomUUID(), period: { kind: 'day', date: '2099-01-11' } }, { actorMemberId: f.host.id })
    const round = { eventId: f.eventId, roundId: next.roundId }
    const valid = { startAt: '2099-01-11T23:30:00+09:00', endAt: '2099-01-12T00:00:00+09:00' }
    for (const [actorMemberId, participationId] of people) {
      const input = { ...round, participationId, commandId: randomUUID() }
      await expect(submitAvailability({ ...input, ranges: [{ ...valid, endAt: '2099-01-12T00:30:00+09:00' }] }, { actorMemberId })).rejects.toBeInstanceOf(EventError)
      await submitAvailability({ ...input, ranges: [valid] }, { actorMemberId })
    }
    await expect(proposeSchedule({ ...round, commandId: randomUUID(), startAt: valid.endAt }, { actorMemberId: f.host.id })).rejects.toBeInstanceOf(EventError)
    await expect(proposeSchedule({ ...round, commandId: randomUUID(), startAt: valid.startAt }, { actorMemberId: f.host.id })).resolves.toHaveProperty('proposalId')
  })

  it('keeps drafts separate from submissions, supports an explicit empty response, and does not expose another member ranges', async () => {
    const fixture = await availabilityEvent()
    const wrongParticipation = { commandId: 'wrong-participation', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: hostRange }
    await expect(saveAvailabilityDraft(wrongParticipation, { actorMemberId: fixture.host.id })).rejects.toBeInstanceOf(EventError)
    await expect(saveAvailabilityDraft({ ...wrongParticipation, participationId: fixture.hostParticipationId }, { actorMemberId: fixture.host.id })).resolves.toMatchObject({ eventId: fixture.eventId, roundId: fixture.roundId })
    await saveAvailabilityDraft({ commandId: 'host-draft', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
    let host = await getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: fixture.roundId }) as { readonly draftRanges: readonly unknown[]; readonly submittedRanges: readonly unknown[]; readonly respondedCount: number; readonly commonWindows: readonly unknown[] }
    expect(host.draftRanges).toHaveLength(1)
    expect(host.submittedRanges).toEqual([])
    expect(host.respondedCount).toBe(0)
    expect(host.commonWindows).toEqual([])

    await submitAvailability({ commandId: 'host-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
    await expect(submitAvailability({ commandId: 'host-draft', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })).rejects.toBeInstanceOf(EventError)
    await saveAvailabilityDraft({ commandId: 'host-new-draft', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: [] }, { actorMemberId: fixture.host.id })
    host = await getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: fixture.roundId }) as typeof host
    expect(host.draftRanges).toEqual([])
    expect(host.submittedRanges).toHaveLength(1)
    expect(host.respondedCount).toBe(1)

    await submitAvailability({ commandId: 'guest-empty', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: [] }, { actorMemberId: fixture.guest.id })
    const guest = await getAvailability(fixture.guest.id, { eventId: fixture.eventId, roundId: fixture.roundId }) as Record<string, unknown>
    expect(guest.respondedCount).toBe(2)
    expect(guest.commonWindows).toEqual([])
    expect(JSON.stringify(guest)).not.toContain('2099-01-06T01:00:00.000Z')
  })

  it('replays an exact submit after the deadline and rejects a changed command payload', async () => {
    const fixture = await availabilityEvent()
    const input = { commandId: 'submit-replay', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }
    const first = await submitAvailability(input, { actorMemberId: fixture.host.id })
    await withClient((client) => client.query("UPDATE availability_rounds SET deadline_at=now() - interval '1 minute' WHERE id=$1", [fixture.roundId]).then(() => undefined))
    await expect(submitAvailability(input, { actorMemberId: fixture.host.id })).resolves.toEqual(first)
    await expect(submitAvailability({ ...input, ranges: [] }, { actorMemberId: fixture.host.id })).rejects.toBeInstanceOf(EventError)
    await expect(submitAvailability({ ...input, commandId: 'late-new' }, { actorMemberId: fixture.host.id })).rejects.toBeInstanceOf(EventError)
  })

  it('rejects a short or disjoint submission without replacing an existing response or saving a command', async () => {
    const fixture = await availabilityEvent(90)
    const accepted = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }]
    await submitAvailability({ commandId: 'accepted-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: accepted }, { actorMemberId: fixture.host.id })
    const rejected = { commandId: 'short-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: [
      { startAt: '2099-01-06T03:00:00+00:00', endAt: '2099-01-06T03:30:00+00:00' },
      { startAt: '2099-01-06T04:00:00+00:00', endAt: '2099-01-06T05:00:00+00:00' },
    ] }
    await expect(saveAvailabilityDraft({ ...rejected, commandId: 'short-draft' }, { actorMemberId: fixture.host.id })).resolves.toMatchObject({ eventId: fixture.eventId, roundId: fixture.roundId })
    await expect(submitAvailability(rejected, { actorMemberId: fixture.host.id })).rejects.toThrow('Availability is shorter than the play duration.')
    await expect(withClient(async (client) => (await client.query<{ readonly kind: string; readonly startsAt: Date; readonly endsAt: Date }>(`SELECT r.kind,r.starts_at AS "startsAt",r.ends_at AS "endsAt" FROM availability_ranges r
      JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$1 AND a.participation_id=$2 ORDER BY r.kind,r.starts_at`, [fixture.roundId, fixture.hostParticipationId])).rows)).resolves.toEqual([
      { kind: 'draft', startsAt: new Date('2099-01-06T03:00:00.000Z'), endsAt: new Date('2099-01-06T03:30:00.000Z') },
      { kind: 'draft', startsAt: new Date('2099-01-06T04:00:00.000Z'), endsAt: new Date('2099-01-06T05:00:00.000Z') },
      { kind: 'submitted', startsAt: new Date('2099-01-06T01:00:00.000Z'), endsAt: new Date('2099-01-06T03:00:00.000Z') },
    ])
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM event_commands WHERE actor_member_id=$1 AND command_id=$2', [fixture.host.id, rejected.commandId])).rows[0]!.count))).resolves.toBe(0)
  })

  it('rejects a newly elapsed range but replays its exact successful receipt', async () => {
    const fixture = await availabilityEvent()
    await withClient((client) => client.query("UPDATE availability_rounds SET deadline_at='2099-01-07T00:00:00.000Z' WHERE id=$1", [fixture.roundId]).then(() => undefined))
    const input = { commandId: 'clock-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T02:00:00+00:00' }] }
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime('2099-01-06T00:00:00.000Z')
      const receipt = await submitAvailability(input, { actorMemberId: fixture.host.id })
      vi.setSystemTime('2099-01-06T01:31:00.000Z')
      await expect(submitAvailability(input, { actorMemberId: fixture.host.id })).resolves.toEqual(receipt)
      await expect(submitAvailability({ ...input, commandId: 'clock-new' }, { actorMemberId: fixture.host.id })).rejects.toThrow('Availability is shorter than the play duration.')
    } finally {
      vi.useRealTimers()
    }
  })

  it('accepts adjacent half-hour availability as one continuous interval', async () => {
    const fixture = await availabilityEvent()
    await submitAvailability({ commandId: 'adjacent-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: [
      { startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T01:30:00+00:00' },
      { startAt: '2099-01-06T01:30:00+00:00', endAt: '2099-01-06T02:00:00+00:00' },
    ] }, { actorMemberId: fixture.host.id })
    await expect(withClient(async (client) => (await client.query<{ readonly startsAt: Date; readonly endsAt: Date }>(`SELECT r.starts_at AS "startsAt",r.ends_at AS "endsAt" FROM availability_ranges r
      JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$1 AND a.participation_id=$2 AND r.kind='submitted'`, [fixture.roundId, fixture.hostParticipationId])).rows)).resolves.toEqual([{ startsAt: new Date('2099-01-06T01:00:00.000Z'), endsAt: new Date('2099-01-06T02:00:00.000Z') }])
  })

  it('shares the current named submission roster only with the current host, including after expiry and transfer', async () => {
    const f = await availabilityEvent()
    const round = { eventId: f.eventId, roundId: f.roundId }
    const host = { actorMemberId: f.host.id }
    const guest = { actorMemberId: f.guest.id }
    await saveAvailabilityDraft({ ...round, commandId: randomUUID(), participationId: f.hostParticipationId, ranges: hostRange }, host)
    await submitAvailability({ ...round, commandId: randomUUID(), participationId: f.guestParticipationId, ranges: [] }, guest)
    const people = [
      { participationId: f.hostParticipationId, submitted: false, isHost: true },
      { participationId: f.guestParticipationId, submitted: true, isHost: false },
    ]
    await expect(getAvailability(f.host.id, round)).resolves.toMatchObject({ participants: people, requiredCount: 2, respondedCount: 1 })
    await expect(getAvailability(f.guest.id, round)).resolves.toMatchObject({ participants: [], requiredCount: 2, respondedCount: 1 })
    await withClient(client => client.query("UPDATE availability_rounds SET deadline_at=now() - interval '1 minute' WHERE id=$1", [f.roundId]))
    const transfer = await requestHostTransfer({ eventId: f.eventId, targetParticipationId: f.guestParticipationId, commandId: randomUUID() }, host)
    await respondHostTransfer({ eventId: f.eventId, transferId: transfer.transferId, answer: 'accept', commandId: randomUUID() }, guest)
    await expect(getAvailability(f.host.id, round)).resolves.toMatchObject({ isHost: false, participants: [] })
    await expect(getAvailability(f.guest.id, round)).resolves.toMatchObject({ isHost: true, participants: people.map(person => ({ ...person, isHost: !person.isHost })), actions: { canSave: false } })
  })

  it('serializes concurrent identical submissions into one response, range set, and receipt', async () => {
    const fixture = await availabilityEvent()
    const input = { commandId: 'concurrent-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }
    const [first, second] = await Promise.all([submitAvailability(input, { actorMemberId: fixture.host.id }), submitAvailability(input, { actorMemberId: fixture.host.id })])
    expect(second).toEqual(first)
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM availability_responses WHERE round_id=$1 AND participation_id=$2', [fixture.roundId, fixture.hostParticipationId])).rows[0]!.count))).resolves.toBe(1)
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM availability_ranges r JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$1 AND a.participation_id=$2 AND r.kind=\'submitted\'', [fixture.roundId, fixture.hostParticipationId])).rows[0]!.count))).resolves.toBe(1)
  })

  it('leaves response, ranges, round state, outbox, and receipt unmodified when the caller rolls back', async () => {
    const fixture = await availabilityEvent()
    const input = { commandId: 'rolled-back-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }
    await withClient(async (client) => {
      await client.query('BEGIN')
      await submitAvailability(input, { actorMemberId: fixture.host.id, client })
      await client.query('ROLLBACK')
    })
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM availability_responses WHERE round_id=$1', [fixture.roundId])).rows[0]!.count))).resolves.toBe(0)
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM availability_ranges r JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$1', [fixture.roundId])).rows[0]!.count))).resolves.toBe(0)
    await expect(withClient(async (client) => Number((await client.query('SELECT count(*) FROM event_commands WHERE actor_member_id=$1 AND command_id=$2', [fixture.host.id, input.commandId])).rows[0]!.count))).resolves.toBe(0)
    await expect(withClient(async (client) => (await client.query<{ readonly closedAt: Date | null; readonly jobs: string }>("SELECT r.closed_at AS \"closedAt\",(SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE '%' || r.id::text || '%') AS jobs FROM availability_rounds r WHERE r.id=$1", [fixture.roundId])).rows[0]!)).resolves.toEqual({ closedAt: null, jobs: '2' })
    await expect(submitAvailability(input, { actorMemberId: fixture.host.id })).resolves.toMatchObject({ eventId: fixture.eventId, roundId: fixture.roundId })
  })

  it('uses the new host and only active participants after submitted members transfer and leave', async () => {
    const f = await availabilityEvent()
    const event = { eventId: f.eventId, roundId: f.roundId }
    const host = { actorMemberId: f.host.id }
    const guest = { actorMemberId: f.guest.id }
    const hostInput = { ...event, participationId: f.hostParticipationId, ranges: hostRange }
    await submitAvailability({ ...hostInput, commandId: randomUUID() }, host)
    await submitAvailability({ ...event, participationId: f.guestParticipationId, ranges: [], commandId: randomUUID() }, guest)
    const transfer = await requestHostTransfer({ eventId: f.eventId, targetParticipationId: f.guestParticipationId, commandId: randomUUID() }, host)
    await respondHostTransfer({ eventId: f.eventId, transferId: transfer.transferId, answer: 'accept', commandId: randomUUID() }, guest)
    expect(await getAvailability(f.guest.id, event)).toMatchObject({ isHost: true, respondedCount: 2, actions: { canChangePeriod: true } })
    const next = { ...event, period: { kind: 'month' as const, year: 2099, month: 2 } }
    await expect(changeAvailabilityPeriod({ ...next, commandId: randomUUID() }, host)).rejects.toThrow()
    await leaveEvent({ eventId: f.eventId, commandId: randomUUID() }, host)
    expect(await getAvailability(f.guest.id, event)).toMatchObject({ requiredCount: 1, respondedCount: 1, commonWindows: [] })
    await expect(submitAvailability({ ...hostInput, commandId: randomUUID() }, host)).rejects.toThrow()
    const changed = await changeAvailabilityPeriod({ ...next, commandId: randomUUID() }, guest)
    expect(await getAvailability(f.guest.id, { ...event, roundId: changed.roundId })).toMatchObject({ isHost: true, requiredCount: 1, respondedCount: 0, draftRanges: [] })
  })

  it('serializes a period change against a resubmission that creates a common time', async () => {
    const f = await availabilityEvent()
    const round = { eventId: f.eventId, roundId: f.roundId }
    const host = { actorMemberId: f.host.id }
    const guest = { actorMemberId: f.guest.id }
    const guestInput = { ...round, participationId: f.guestParticipationId }
    await submitAvailability({ ...round, participationId: f.hostParticipationId, commandId: randomUUID(), ranges: hostRange }, host)
    await submitAvailability({ ...guestInput, commandId: randomUUID(), ranges: [] }, guest)
    const [change, submit] = await Promise.allSettled([
      changeAvailabilityPeriod({ ...round, commandId: randomUUID(), period: { kind: 'month', year: 2099, month: 2 } }, host),
      submitAvailability({ ...guestInput, commandId: randomUUID(), ranges: hostRange }, guest),
    ])
    const roundId = await currentRound(f.eventId)
    const result = await getAvailability(f.host.id, { eventId: f.eventId, roundId })
    if (change.status === 'fulfilled') {
      expect(submit).toMatchObject({ status: 'rejected', reason: expect.any(EventError) })
      expect(roundId).toBe(change.value.roundId)
      expect(roundId).not.toBe(f.roundId)
      expect(result).toMatchObject({ respondedCount: 0, draftRanges: [], commonWindows: [] })
    } else {
      expect(change.reason).toBeInstanceOf(EventError)
      expect(submit.status).toBe('fulfilled')
      expect(roundId).toBe(f.roundId)
      expect(result).toMatchObject({ respondedCount: 2, commonWindows: [{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T02:00:00.000Z' }] })
    }
  })

  it('keeps responses and the current round when the host chooses the same play period', async () => {
    const f = await availabilityEvent()
    const command = { eventId: f.eventId, roundId: f.roundId }
    for (const [member, participationId] of [[f.host, f.hostParticipationId], [f.guest, f.guestParticipationId]] as const) {
      await submitAvailability({ ...command, commandId: randomUUID(), participationId, ranges: [] }, { actorMemberId: member.id })
    }
    const notices = () => withClient(async client => (await client.query(
      'SELECT id, state FROM notification_outbox ORDER BY id',
    )).rows)
    const originalNotices = await notices()
    await expect(changeAvailabilityPeriod({ ...command, commandId: randomUUID(), period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: f.host.id })).rejects.toThrow('Availability period is unchanged.')
    expect(await notices()).toEqual(originalNotices)
    expect(await currentRound(f.eventId)).toBe(f.roundId)
    expect(await getAvailability(f.host.id, command)).toMatchObject({ respondedCount: 2 })
  })

  it.each([
    { month: 1, year: 2100, expected: [{ startAt: '2099-12-31T15:00:00.000Z', endAt: '2099-12-31T15:30:00.000Z' }] },
    { month: 12, year: 2099, expected: [{ startAt: '2099-12-31T14:30:00.000Z', endAt: '2099-12-31T15:00:00.000Z' }] },
    { month: 2, year: 2100, expected: [] },
  ])('clips drafts at both sides of Korean New Year for $year-$month without carrying votes', async ({ month, year, expected }) => {
    const f = await availabilityEvent(60, '2099-12-28')
    const host = { actorMemberId: f.host.id }
    const guest = { actorMemberId: f.guest.id }
    const command = { eventId: f.eventId, roundId: f.roundId }
    const hostInput = { ...command, participationId: f.hostParticipationId, ranges: [{ startAt: '2099-12-31T23:30:00+09:00', endAt: '2100-01-01T00:30:00+09:00' }] }
    await submitAvailability({ ...hostInput, commandId: randomUUID() }, host)
    await submitAvailability({ ...command, commandId: randomUUID(), participationId: f.guestParticipationId, ranges: [] }, guest)
    // A draft that just touches January at midnight contributes no January slots.
    const ending = [{ startAt: '2099-12-31T23:00:00+09:00', endAt: '2100-01-01T00:00:00+09:00' }]
    await saveAvailabilityDraft({ ...command, commandId: randomUUID(), participationId: f.guestParticipationId, ranges: ending }, guest)
    const changed = await changeAvailabilityPeriod({ ...command, commandId: randomUUID(), period: { kind: 'month', month, year } }, host)
    const next = { eventId: f.eventId, roundId: changed.roundId }
    expect(await getAvailability(f.host.id, next)).toMatchObject({ status: 'current', draftRanges: expected, submittedRanges: [], submittedAt: null, respondedCount: 0, commonWindows: [] })
    const guestDraft = month === 12 ? [{ startAt: '2099-12-31T14:00:00.000Z', endAt: '2099-12-31T15:00:00.000Z' }] : []
    expect(await getAvailability(f.guest.id, next)).toMatchObject({ draftRanges: guestDraft, submittedAt: null })
    await expect(submitAvailability({ ...hostInput, commandId: randomUUID() }, host)).rejects.toThrow()
    if (expected.length) await expect(submitAvailability({ ...hostInput, ...next, commandId: randomUUID(), ranges: expected }, host)).rejects.toThrow('shorter')
    await expect(saveAvailabilityDraft({ ...hostInput, ...next, commandId: randomUUID() }, host)).rejects.toThrow('range')
    expect(await getAvailability(f.host.id, next)).toMatchObject({ draftRanges: expected, respondedCount: 0 })
  })

  it('only permits a host period reset after every participant submitted with no common window', async () => {
    const fixture = await availabilityEvent()
    await submitAvailability({ commandId: 'host-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
    await expect(changeAvailabilityPeriod({ commandId: 'too-early', eventId: fixture.eventId, roundId: fixture.roundId, period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: fixture.host.id })).rejects.toBeInstanceOf(EventError)
    await submitAvailability({ commandId: 'guest-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: [{ startAt: '2099-01-07T01:00:00+00:00', endAt: '2099-01-07T02:00:00+00:00' }] }, { actorMemberId: fixture.guest.id })
    const changed = await changeAvailabilityPeriod({ commandId: 'change-period', eventId: fixture.eventId, roundId: fixture.roundId, period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: fixture.host.id })
    expect(changed.roundId).not.toBe(fixture.roundId)
    await expect(submitAvailability({ commandId: 'host-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })).resolves.toMatchObject({ eventId: fixture.eventId, roundId: fixture.roundId })
    const stale = await getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: fixture.roundId })
    expect(stale).not.toHaveProperty('participants')
    await expect(getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: changed.roundId })).resolves.toMatchObject({ participants: [{ submitted: false }, { submitted: false }] })
    expect(stale).toMatchObject({ eventId: fixture.eventId, currentRoundId: changed.roundId, requestedRoundId: fixture.roundId, status: 'stale', participant: false })
    const next = await getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: changed.roundId }) as { readonly submittedAt: string | null; readonly submittedRanges: readonly unknown[]; readonly draftRanges: readonly unknown[] }
    expect(next.submittedAt).toBeNull()
    expect(next.submittedRanges).toEqual([])
    expect(next.draftRanges).toHaveLength(1)
    await expect(withClient(async (client) => (await client.query<{ readonly closedAt: Date | null; readonly cancelled: string; readonly requests: string }>(`SELECT r.closed_at AS "closedAt",
      (SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE '%' || $1::text || '%' AND state='cancelled') AS cancelled,
      (SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE '%' || $2::text || '%') AS requests
      FROM availability_rounds r WHERE r.id=$1::uuid`, [fixture.roundId, changed.roundId])).rows[0]!)).resolves.toEqual({ closedAt: expect.any(Date), cancelled: '2', requests: '2' })
  })

  it('excludes a departed participant and their old submission from the current response gate', async () => {
    const fixture = await availabilityEvent()
    await submitAvailability({ commandId: 'host-submit', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
    await submitAvailability({ commandId: 'guest-empty', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: [] }, { actorMemberId: fixture.guest.id })
    await leaveEvent({ commandId: 'guest-leave', eventId: fixture.eventId }, { actorMemberId: fixture.guest.id })
    const host = await getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: fixture.roundId }) as { readonly respondedCount: number; readonly requiredCount: number; readonly commonWindows: readonly unknown[] }
    expect(host.respondedCount).toBe(1)
    expect(host).toMatchObject({ participants: [{ participationId: fixture.hostParticipationId, submitted: true }] })
    expect(host.requiredCount).toBe(1)
    expect(host.commonWindows).toHaveLength(1)
  })

  it('does not expose a cancelled availability round as a current participant or host-action view', async () => {
    const fixture = await availabilityEvent()
    await submitAvailability({ commandId: 'host-submit-before-cancel', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
    await submitAvailability({ commandId: 'guest-submit-before-cancel', eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: [{ startAt: '2099-01-07T01:00:00+00:00', endAt: '2099-01-07T02:00:00+00:00' }] }, { actorMemberId: fixture.guest.id })
    const changed = await changeAvailabilityPeriod({ commandId: 'replace-before-cancel', eventId: fixture.eventId, roundId: fixture.roundId, period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: fixture.host.id })
    await cancelEvent({ commandId: 'cancel-availability', eventId: fixture.eventId }, { actorMemberId: fixture.host.id })
    await expect(getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: fixture.roundId })).resolves.toBeUndefined()
    await expect(getAvailability(fixture.host.id, { eventId: fixture.eventId, roundId: changed.roundId })).resolves.toBeUndefined()
  })

  it('lets the host extend a future deadline and revives only expired, unsubmitted request jobs', async () => {
    const fixture = await availabilityEvent()
    await withClient(async (client) => {
      await client.query("UPDATE availability_rounds SET deadline_at=now() - interval '1 minute' WHERE id=$1", [fixture.roundId])
      const jobs = await client.query<{ readonly id: string }>("SELECT id FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 ORDER BY id", [`%${fixture.roundId}%`])
      await client.query("UPDATE notification_outbox SET state='cancelled',failure_code='expired',delivery_cycle_count=2 WHERE id=$1", [jobs.rows[0]!.id])
      await client.query("UPDATE notification_outbox SET state='delivered' WHERE id=$1", [jobs.rows[1]!.id])
    })
    const deadline = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    await setAvailabilityDeadline({ commandId: 'extend', eventId: fixture.eventId, roundId: fixture.roundId, deadlineAt: deadline }, { actorMemberId: fixture.host.id })
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 AND state='scheduled'", [`%${fixture.roundId}%`])).rows[0]!.count))).resolves.toBe(1)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 AND state='delivered'", [`%${fixture.roundId}%`])).rows[0]!.count))).resolves.toBe(1)
  })

  it('updates expiry for every pending request without resetting state or delivery cycles', async () => {
    const fixture = await availabilityEvent()
    const before = await withClient(async (client) => {
      const jobs = await client.query<{ readonly id: string }>("SELECT id FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 ORDER BY id", [`%${fixture.roundId}%`])
      await client.query("UPDATE notification_outbox SET state='scheduled',delivery_cycle_count=3 WHERE id=$1", [jobs.rows[0]!.id])
      await client.query("UPDATE notification_outbox SET state='retry_wait',delivery_cycle_count=4 WHERE id=$1", [jobs.rows[1]!.id])
      return jobs.rows
    })
    const deadline = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
    await setAvailabilityDeadline({ commandId: 'extend-pending', eventId: fixture.eventId, roundId: fixture.roundId, deadlineAt: deadline }, { actorMemberId: fixture.host.id })
    const after = await withClient(async (client) => client.query<{ readonly id: string; readonly state: string; readonly cycles: number; readonly expiresAt: Date }>('SELECT id,state,delivery_cycle_count AS cycles,expires_at AS "expiresAt" FROM notification_outbox WHERE id = ANY($1::uuid[]) ORDER BY id', [before.map((job) => job.id)]))
    expect(after.rows).toEqual([
      { id: before[0]!.id, state: 'scheduled', cycles: 3, expiresAt: new Date(deadline) },
      { id: before[1]!.id, state: 'retry_wait', cycles: 4, expiresAt: new Date(deadline) },
    ])
  })

  it('updates only request metadata for every pending state and preserves terminal or non-expiry cancellation', async () => {
    const fixture = await availabilityEvent()
    const jobs = await withClient(async (client) => (await client.query<{ readonly id: string }>("SELECT id FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 ORDER BY id", [`%${fixture.roundId}%`])).rows)
    const pending = ['scheduled', 'retry_wait', 'paused_readiness', 'paused_provider', 'blocked_unsupported_kind', 'leased'] as const
    for (const [index, state] of pending.entries()) {
      const deadline = new Date(Date.now() + (index + 2) * 60 * 60 * 1000).toISOString()
      await withClient((client) => client.query(`UPDATE notification_outbox SET state=$2,failure_code='fixture_${state}',delivery_cycle_count=$3,
        lease_token=CASE WHEN $2='leased' THEN gen_random_uuid() ELSE NULL END,lease_expires_at=CASE WHEN $2='leased' THEN now() + interval '30 minutes' ELSE NULL END WHERE id=$1`, [jobs[0]!.id, state, index + 1]).then(() => undefined))
      await setAvailabilityDeadline({ commandId: `preserve-${state}`, eventId: fixture.eventId, roundId: fixture.roundId, deadlineAt: deadline }, { actorMemberId: fixture.host.id })
      const result = await withClient(async (client) => (await client.query<{ readonly state: string; readonly failureCode: string; readonly cycles: number; readonly expiresAt: Date; readonly leaseToken: string | null }>('SELECT state,failure_code AS "failureCode",delivery_cycle_count AS cycles,expires_at AS "expiresAt",lease_token AS "leaseToken" FROM notification_outbox WHERE id=$1', [jobs[0]!.id])).rows[0]!)
      expect(result).toMatchObject({ state, failureCode: `fixture_${state}`, cycles: index + 1, expiresAt: new Date(deadline) })
      if (state === 'leased') expect(result.leaseToken).toEqual(expect.any(String))
      else expect(result.leaseToken).toBeNull()
    }

    const originalExpiry = await withClient(async (client) => (await client.query<{ readonly expiresAt: Date }>('SELECT expires_at AS "expiresAt" FROM notification_outbox WHERE id=$1', [jobs[1]!.id])).rows[0]!.expiresAt)
    for (const state of ['delivered', 'failed_terminal', 'cancelled'] as const) {
      const deadline = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString()
      await withClient((client) => client.query("UPDATE notification_outbox SET state=$2,failure_code='not_expired' WHERE id=$1", [jobs[1]!.id, state]).then(() => undefined))
      await setAvailabilityDeadline({ commandId: `preserve-terminal-${state}`, eventId: fixture.eventId, roundId: fixture.roundId, deadlineAt: deadline }, { actorMemberId: fixture.host.id })
      await expect(withClient(async (client) => (await client.query<{ readonly state: string; readonly failureCode: string; readonly expiresAt: Date }>('SELECT state,failure_code AS "failureCode",expires_at AS "expiresAt" FROM notification_outbox WHERE id=$1', [jobs[1]!.id])).rows[0]!)).resolves.toEqual({ state, failureCode: 'not_expired', expiresAt: originalExpiry })
    }
  })

  it('invalidates paused, blocked, and leased availability requests for period replacement, leave, and cancellation', async () => {
    const cases = [
      { action: 'period' as const, state: 'paused_provider' },
      { action: 'leave' as const, state: 'blocked_unsupported_kind' },
      { action: 'cancel' as const, state: 'leased' },
    ]
    for (const scenario of cases) {
      const fixture = await availabilityEvent()
      const targetParticipationId = scenario.action === 'leave' ? fixture.guestParticipationId : fixture.hostParticipationId
      await withClient((client) => client.query(`UPDATE notification_outbox SET state=$2,failure_code='fixture',lease_token=CASE WHEN $2='leased' THEN gen_random_uuid() ELSE NULL END,
        lease_expires_at=CASE WHEN $2='leased' THEN now() + interval '30 minutes' ELSE NULL END WHERE kind='availability-request.v1' AND payload LIKE $1`, [`%${targetParticipationId}%`, scenario.state]).then(() => undefined))
      if (scenario.action === 'period') {
        await submitAvailability({ commandId: `period-host-${scenario.state}`, eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.hostParticipationId, ranges: hostRange }, { actorMemberId: fixture.host.id })
        await submitAvailability({ commandId: `period-guest-${scenario.state}`, eventId: fixture.eventId, roundId: fixture.roundId, participationId: fixture.guestParticipationId, ranges: [{ startAt: '2099-01-07T01:00:00Z', endAt: '2099-01-07T02:00:00Z' }] }, { actorMemberId: fixture.guest.id })
        await changeAvailabilityPeriod({ commandId: `period-change-${scenario.state}`, eventId: fixture.eventId, roundId: fixture.roundId, period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: fixture.host.id })
      } else if (scenario.action === 'leave') await leaveEvent({ commandId: `leave-${scenario.state}`, eventId: fixture.eventId }, { actorMemberId: fixture.guest.id })
      else await cancelEvent({ commandId: `cancel-${scenario.state}`, eventId: fixture.eventId }, { actorMemberId: fixture.host.id })
      const result = await withClient(async (client) => (await client.query<{ readonly state: string; readonly failureCode: string; readonly leaseToken: string | null; readonly leaseExpiresAt: Date | null }>('SELECT state,failure_code AS "failureCode",lease_token AS "leaseToken",lease_expires_at AS "leaseExpiresAt" FROM notification_outbox WHERE kind=\'availability-request.v1\' AND payload LIKE $1 AND payload LIKE $2', [`%${targetParticipationId}%`, `%${fixture.roundId}%`])).rows[0]!)
      expect(result).toEqual({ state: 'cancelled', failureCode: scenario.action === 'period' ? 'round_replaced' : scenario.action === 'leave' ? 'participation_left' : 'event_cancelled', leaseToken: null, leaseExpiresAt: null })
    }
  })

  it('does not overwrite a cancellation after an already started fake send, or send the next invalidated request', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    process.env.BETTER_AUTH_URL = 'https://schedule.example.test'
    const fixture = await availabilityEvent()
    await withClient(async (client) => {
      await client.query("UPDATE notification_outbox SET next_attempt_at=now() - interval '5 seconds' WHERE kind='availability-request.v1' AND payload LIKE $1", [`%${fixture.hostParticipationId}%`])
      await client.query("UPDATE notification_outbox SET next_attempt_at=now() - interval '1 second' WHERE kind='availability-request.v1' AND payload LIKE $1", [`%${fixture.guestParticipationId}%`])
    })
    const availabilityHandler = productionNotificationRegistry.get('availability-request.v1:1')!
    const registry = new Map([['availability-request.v1:1', availabilityHandler]])
    const started = deferred()
    const release = deferred()
    let sends = 0
    const worker = withClient((client) => runNotificationBatch({
      client,
      limit: 1,
      registry,
      discord: {
        sendTestMessage: async () => ({ ok: true }),
        sendMessage: async () => {
          sends += 1
          started.resolve()
          await release.promise
          return { ok: true as const, channelId: 'fixture-channel', messageId: 'late-ack' }
        },
      },
    }))
    try {
      await started.promise
      expect(sends).toBe(1)
      await cancelEvent({ commandId: 'cancel-during-send', eventId: fixture.eventId }, { actorMemberId: fixture.host.id })
    } finally {
      release.resolve()
    }
    await worker
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'unexpected', messageId: 'unexpected' } } } }))
    expect(sends).toBe(1)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 AND state='cancelled'", [`%${fixture.roundId}%`])).rows[0]!.count))).resolves.toBe(2)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM notification_outbox WHERE kind='event-cancelled.v1'")).rows[0]!.count))).resolves.toBe(2)
  })

  it('uses the deadline extended while an earlier leased delivery is paused before preparing the next job', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    process.env.BETTER_AUTH_URL = 'https://schedule.example.test'
    const fixture = await availabilityEvent()
    const oldExpiry = await withClient(async (client) => (await client.query<{ readonly expiresAt: Date }>("UPDATE notification_outbox SET expires_at=now() + interval '3 seconds' WHERE kind='availability-request.v1' AND payload LIKE $1 RETURNING expires_at AS \"expiresAt\"", [`%${fixture.roundId}%`])).rows[0]!.expiresAt)
    const started = deferred()
    const releaseFirst = deferred()
    let sends = 0
    const worker = withClient((client) => runNotificationBatch({
      client,
      registry: productionNotificationRegistry,
      discord: {
        sendTestMessage: async () => ({ ok: true }),
        sendMessage: async () => {
          sends += 1
          if (sends === 1) {
            started.resolve()
            await releaseFirst.promise
          }
          return { ok: true as const, channelId: 'fixture-channel', messageId: `fixture-${sends}` }
        },
      },
    }))
    try {
      await started.promise
      expect(sends).toBe(1)
      const queued = await withClient((client) => client.query<{ state: string }>(
        "SELECT state FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 ORDER BY state",
        [`%${fixture.roundId}%`],
      ))
      expect(queued.rows).toEqual([{ state: 'leased' }, { state: 'scheduled' }])
      await expect(withClient(async (client) => Boolean((await client.query('SELECT now() < $1 AS before', [oldExpiry])).rows[0]!.before))).resolves.toBe(true)
      const deadline = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
      await setAvailabilityDeadline({ commandId: 'extend-during-lease', eventId: fixture.eventId, roundId: fixture.roundId, deadlineAt: deadline }, { actorMemberId: fixture.host.id })
      await new Promise((done) => setTimeout(done, Math.max(0, oldExpiry.getTime() - Date.now() + 250)))
      await expect(withClient(async (client) => Boolean((await client.query('SELECT now() > $1 AS after', [oldExpiry])).rows[0]!.after))).resolves.toBe(true)
    } finally {
      releaseFirst.resolve()
    }
    await worker
    expect(sends).toBe(2)
    await expect(withClient(async (client) => Number((await client.query("SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1 AND state='delivered'", [`%${fixture.roundId}%`])).rows[0]!.count))).resolves.toBe(2)
  })
})
