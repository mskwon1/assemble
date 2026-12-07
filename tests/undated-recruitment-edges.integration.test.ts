import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { EventError, cancelEvent, createEvent, getEventDetail, joinEvent, setEventPeriod } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Member = { readonly id: string }

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Undated edge fixture')")
  })
}

async function member(name: string, active = true): Promise<Member> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const inserted = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,$4) RETURNING id", [userId, `subject-${userId}`, name, active ? 'active' : 'inactive'])
    const memberId = inserted.rows[0]!.id
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [memberId])
    return { id: memberId }
  })
}

function undecidedCreate(commandId: string, overrides: Partial<Parameters<typeof createEvent>[0]> = {}) {
  return { commandId, gameAppId: 730, period: { kind: 'undecided' as const }, minimum: 2, capacity: 2, durationMinutes: 60, ...overrides }
}

async function count(table: string, where = 'TRUE', values: unknown[] = []): Promise<number> {
  return db(async (client) => Number((await client.query<{ readonly count: string }>(`SELECT count(*) FROM ${table} WHERE ${where}`, values)).rows[0]!.count))
}

describe('undated recruitment edge commands (real PostgreSQL)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterAll(reset)

  it('keeps old create receipt payloads description-free while null and blank descriptions replay identically', async () => {
    const host = await member('legacy-host')
    const input = {
      commandId: 'legacy-create-receipt',
      gameAppId: 730,
      period: { kind: 'week' as const, monday: '2099-01-05' },
      minimum: 1,
      capacity: 2,
      durationMinutes: 60,
    }
    const created = await createEvent({ ...input, minimum: 2 }, { actorMemberId: host.id })
    await db(async client => {
      await client.query('UPDATE events SET minimum=1 WHERE id=$1', [created.eventId])
      await client.query(`UPDATE event_commands SET normalized_payload=replace(normalized_payload, '"minimum":2', '"minimum":1')
        WHERE actor_member_id=$1 AND command_id=$2`, [host.id, input.commandId])
    })
    const receipt = await db(async (client) => (await client.query<{ readonly payload: string }>("SELECT normalized_payload AS payload FROM event_commands WHERE actor_member_id=$1 AND command_id='legacy-create-receipt'", [host.id])).rows[0]!.payload)
    expect(receipt).toBe('{"capacity":2,"durationMinutes":60,"gameAppId":730,"minimum":1,"period":{"endsAt":"2099-01-11T15:00:00.000Z","kind":"week","startsAt":"2099-01-04T15:00:00.000Z"}}')
    await expect(createEvent({ ...input, description: null }, { actorMemberId: host.id })).resolves.toEqual(created)
    await expect(createEvent({ ...input, description: '  \r\n  ' }, { actorMemberId: host.id })).resolves.toEqual(created)
    await expect(createEvent({ ...input, description: '새 설명' }, { actorMemberId: host.id })).rejects.toThrow('reused')
    await expect(createEvent({ ...input, commandId: 'new-minimum-one' }, { actorMemberId: host.id })).rejects.toThrow('at least two')
    expect(await count('event_commands')).toBe(1)
    expect(await count('events')).toBe(1)
  })

  it('moves an undecided closed recruitment to the accepted host before that host starts availability', async () => {
    const formerHost = await member('former-host')
    const newHost = await member('new-host')
    const event = await createEvent(undecidedCreate('transfer-create'), { actorMemberId: formerHost.id })
    await joinEvent({ commandId: 'transfer-join', eventId: event.eventId }, { actorMemberId: newHost.id })
    expect(await getEventDetail(formerHost.id, event.eventId)).toMatchObject({ period: { kind: 'undecided' }, recruitmentStatus: 'closed', phase: 'uncoordinated' })
    const participationId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, newHost.id])).rows[0]!.id)
    const transfer = await requestHostTransfer({ commandId: 'transfer-request', eventId: event.eventId, targetParticipationId: participationId }, { actorMemberId: formerHost.id })
    await respondHostTransfer({ commandId: 'transfer-accept', eventId: event.eventId, transferId: transfer.transferId, answer: 'accept' }, { actorMemberId: newHost.id })
    await expect(setEventPeriod({ commandId: 'former-host-period', eventId: event.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: formerHost.id })).rejects.toBeInstanceOf(EventError)
    await expect(setEventPeriod({ commandId: 'new-host-period', eventId: event.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: newHost.id })).resolves.toMatchObject({ recruitmentStatus: 'closed', phase: 'availability' })
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
    expect(await count('notification_outbox', "kind='availability-request.v1' AND payload::jsonb ->> 'roundId'=(SELECT current_round_id::text FROM events WHERE id=$1)", [event.eventId])).toBe(2)
  })

  it('serializes final joining with period selection into one round and one request per current participant', async () => {
    const host = await member('race-host')
    const guest = await member('race-guest')
    const event = await createEvent(undecidedCreate('race-create'), { actorMemberId: host.id })
    const results = await Promise.allSettled([
      joinEvent({ commandId: 'race-join', eventId: event.eventId }, { actorMemberId: guest.id }),
      setEventPeriod({ commandId: 'race-period', eventId: event.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id }),
    ])
    expect(results).toEqual([expect.objectContaining({ status: 'fulfilled' }), expect.objectContaining({ status: 'fulfilled' })])
    expect(await getEventDetail(host.id, event.eventId)).toMatchObject({ participantCount: 2, recruitmentStatus: 'closed', phase: 'availability', period: { kind: 'week' } })
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
    expect(await count('notification_outbox', "kind='availability-request.v1' AND payload::jsonb ->> 'roundId'=(SELECT current_round_id::text FROM events WHERE id=$1)", [event.eventId])).toBe(2)
  })

  it('leaves no set-period receipt or scheduling side effect for inactive, cancelled, expired, or too-short commands', async () => {
    const host = await member('failure-host')
    const inactive = await member('failure-inactive', false)
    const inactiveEvent = await createEvent(undecidedCreate('inactive-create'), { actorMemberId: host.id })
    await expect(setEventPeriod({ commandId: 'inactive-set', eventId: inactiveEvent.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: inactive.id })).rejects.toBeInstanceOf(EventError)

    const cancelledEvent = await createEvent(undecidedCreate('cancelled-create'), { actorMemberId: host.id })
    await cancelEvent({ commandId: 'cancel-undated', eventId: cancelledEvent.eventId }, { actorMemberId: host.id })
    await expect(setEventPeriod({ commandId: 'cancelled-set', eventId: cancelledEvent.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)

    const expiredEvent = await createEvent(undecidedCreate('expired-create'), { actorMemberId: host.id })
    await expect(setEventPeriod({ commandId: 'expired-set', eventId: expiredEvent.eventId, period: { kind: 'week', monday: '2000-01-03' } }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)

    const longEvent = await createEvent(undecidedCreate('long-create', { durationMinutes: 8 * 24 * 60 }), { actorMemberId: host.id }, 'discord')
    await expect(setEventPeriod({ commandId: 'too-short-set', eventId: longEvent.eventId, period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)

    expect(await count('event_commands', "kind='set-period'")).toBe(0)
    expect(await count('availability_rounds')).toBe(0)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(0)
  })
})
