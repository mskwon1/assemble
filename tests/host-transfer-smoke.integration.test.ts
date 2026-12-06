import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { cancelEvent, createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Transfer smoke fixture')")
  })
}

async function member(name: string): Promise<string> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const created = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `subject-${userId}`, name])
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [created.rows[0]!.id])
    return created.rows[0]!.id
  })
}

async function fixture() {
  const host = await member('host')
  const target = await member('target')
  const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 2, durationMinutes: 60 }, { actorMemberId: host })
  await joinEvent({ commandId: `join:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: target })
  const participationId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, target])).rows[0]!.id)
  return { eventId: event.eventId, host, target, participationId }
}

describe('host transfer smoke (real PostgreSQL)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterAll(reset)

  it('changes the host only when the exact selected current participant accepts, then allows the former host to leave', async () => {
    const value = await fixture()
    const pending = await requestHostTransfer({ commandId: 'request', eventId: value.eventId, targetParticipationId: value.participationId }, { actorMemberId: value.host })
    await expect(respondHostTransfer({ commandId: 'accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target })).resolves.toMatchObject({ status: 'accepted' })
    await expect(leaveEvent({ commandId: 'leave', eventId: value.eventId }, { actorMemberId: value.host })).resolves.toMatchObject({ eventId: value.eventId })
    await expect(db(async (client) => (await client.query<{ readonly host: string; readonly activeHost: string }>(`SELECT host_member_id AS host,(SELECT count(*)::text FROM event_participations WHERE event_id=e.id AND member_id=e.host_member_id AND left_at IS NULL) AS "activeHost" FROM events e WHERE id=$1`, [value.eventId])).rows[0]!)).resolves.toEqual({ host: value.target, activeHost: '1' })
  })

  it('cancels a pending target request when that participant leaves', async () => {
    const value = await fixture()
    const pending = await requestHostTransfer({ commandId: 'request', eventId: value.eventId, targetParticipationId: value.participationId }, { actorMemberId: value.host })
    await leaveEvent({ commandId: 'target-leave', eventId: value.eventId }, { actorMemberId: value.target })
    await expect(respondHostTransfer({ commandId: 'old-accept', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target })).rejects.toThrow('no longer available')
    await cancelEvent({ commandId: 'cancel', eventId: value.eventId }, { actorMemberId: value.host })
  })
})
