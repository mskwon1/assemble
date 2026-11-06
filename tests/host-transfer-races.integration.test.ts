import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
type Person = { readonly id: string }
type Locked = { readonly pool: Pool; readonly client: PoolClient; readonly pid: number }

async function db<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await fn(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Host transfer race fixture')") }) }
async function person(name: string): Promise<Person> { return db(async (client) => { const userId = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`]); const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `subject-${userId}`, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id]); return result.rows[0]! }) }
async function fixture() { const host = await person('host'); const target = await person('target'); const other = await person('other'); const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host.id }); await joinEvent({ commandId: `join-target:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: target.id }); await joinEvent({ commandId: `join-other:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: other.id }); const participations = await db(async (client) => Promise.all([host, target, other].map(async (member) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, member.id])).rows[0]!.id))); return { ...event, host, target, other, participations } }
async function transaction(): Promise<Locked> { const pool = new Pool({ connectionString }); const client = await pool.connect(); await client.query('BEGIN'); const pid = Number((await client.query<{ readonly pid: string }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid); return { pool, client, pid } }
async function lock(eventId: string): Promise<Locked> { const held = await transaction(); await held.client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [eventId]); return held }
async function release(value: Locked, commit = true): Promise<void> { try { await value.client.query(commit ? 'COMMIT' : 'ROLLBACK') } finally { value.client.release(); await value.pool.end() } }
async function expectBlocked(waiter: Locked, holder: Locked): Promise<void> { for (let attempt = 0; attempt < 200; attempt += 1) { const pids = (await db(async (client) => (await client.query<{ readonly pids: readonly number[] }>('SELECT pg_blocking_pids($1) AS pids', [waiter.pid])).rows[0]!.pids)); if (pids.includes(holder.pid)) return; await new Promise<void>((resolve) => setImmediate(resolve)) } throw new Error(`backend ${waiter.pid} did not block on ${holder.pid}`) }

describe('host transfer causal races (real PostgreSQL)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterAll(reset)

  it('rejects target leave after accept wins the event lock, retaining exactly one current host', async () => {
    const value = await fixture(); const pending = await requestHostTransfer({ commandId: 'request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      await respondHostTransfer({ commandId: 'accept-first', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id, client: winner.client })
      const leaving = leaveEvent({ commandId: 'leave-after-accept', eventId: value.eventId }, { actorMemberId: value.target.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(leaving).rejects.toThrow('Host transfer'); await release(contender, false)
      await expect(db(async (client) => (await client.query<{ readonly host: string; readonly currentHost: string }>(`SELECT host_member_id AS host,(SELECT count(*)::text FROM event_participations p WHERE p.event_id=e.id AND p.member_id=e.host_member_id AND p.left_at IS NULL) AS "currentHost" FROM events e WHERE id=$1`, [value.eventId])).rows[0]!)).resolves.toEqual({ host: value.target.id, currentHost: '1' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('cancels the pending transfer when leave wins the event lock, then rejects acceptance of its old ID', async () => {
    const value = await fixture(); const pending = await requestHostTransfer({ commandId: 'request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      await leaveEvent({ commandId: 'leave-first', eventId: value.eventId }, { actorMemberId: value.target.id, client: winner.client })
      const accepting = respondHostTransfer({ commandId: 'accept-after-leave', eventId: value.eventId, transferId: pending.transferId, answer: 'accept' }, { actorMemberId: value.target.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(accepting).rejects.toThrow('no longer available'); await release(contender, false)
      await expect(db(async (client) => (await client.query<{ readonly host: string; readonly status: string; readonly currentTarget: string }>(`SELECT e.host_member_id AS host,(SELECT status FROM event_host_transfers WHERE id=$2) AS status,(SELECT count(*)::text FROM event_participations WHERE event_id=e.id AND member_id=$3 AND left_at IS NULL) AS "currentTarget" FROM events e WHERE e.id=$1`, [value.eventId, pending.transferId, value.target.id])).rows[0]!)).resolves.toEqual({ host: value.host.id, status: 'cancelled', currentTarget: '0' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('serializes competing replacement requests and leaves one pending transfer with one receipt per successful command', async () => {
    const value = await fixture(); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      const first = await requestHostTransfer({ commandId: 'request-first', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id, client: winner.client })
      const second = requestHostTransfer({ commandId: 'request-second', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); const replacement = await second; await release(contender)
      await expect(db(async (client) => (await client.query<{ readonly pending: string; readonly first: string; readonly replacement: string; readonly receipts: string }>(`SELECT (SELECT count(*)::text FROM event_host_transfers WHERE event_id=$1 AND status='pending') AS pending,(SELECT status FROM event_host_transfers WHERE id=$2) AS first,(SELECT status FROM event_host_transfers WHERE id=$3) AS replacement,(SELECT count(*)::text FROM event_commands WHERE command_id IN ('request-first','request-second')) AS receipts`, [value.eventId, first.transferId, replacement.transferId])).rows[0]!)).resolves.toEqual({ pending: '1', first: 'superseded', replacement: 'pending', receipts: '2' })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('rejects old acceptance when replacement commits first, with the second connection observably blocked on the event lock', async () => {
    const value = await fixture(); const old = await requestHostTransfer({ commandId: 'old-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      const replacement = await requestHostTransfer({ commandId: 'replacement-first', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id, client: winner.client })
      const acceptOld = respondHostTransfer({ commandId: 'old-accept-after-replacement', eventId: value.eventId, transferId: old.transferId, answer: 'accept' }, { actorMemberId: value.target.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(acceptOld).rejects.toThrow('no longer available'); await release(contender, false)
      await expect(db(async (client) => (await client.query<{ readonly old: string; readonly replacement: string; readonly host: string }>(`SELECT (SELECT status FROM event_host_transfers WHERE id=$2) AS old,(SELECT status FROM event_host_transfers WHERE id=$3) AS replacement,host_member_id AS host FROM events WHERE id=$1`, [value.eventId, old.transferId, replacement.transferId])).rows[0]!)).resolves.toEqual({ old: 'superseded', replacement: 'pending', host: value.host.id })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })

  it('rejects a replacement request when old acceptance commits first, with the second connection observably blocked on the event lock', async () => {
    const value = await fixture(); const old = await requestHostTransfer({ commandId: 'old-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const winner = await lock(value.eventId); const contender = await transaction()
    try {
      await respondHostTransfer({ commandId: 'old-accept-first', eventId: value.eventId, transferId: old.transferId, answer: 'accept' }, { actorMemberId: value.target.id, client: winner.client })
      const replacement = requestHostTransfer({ commandId: 'replacement-after-accept', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id, client: contender.client })
      await expectBlocked(contender, winner); await release(winner); await expect(replacement).rejects.toThrow('Only the host'); await release(contender, false)
      await expect(db(async (client) => (await client.query<{ readonly old: string; readonly pending: string; readonly host: string }>(`SELECT (SELECT status FROM event_host_transfers WHERE id=$2) AS old,(SELECT count(*)::text FROM event_host_transfers WHERE event_id=$1 AND status='pending') AS pending,host_member_id AS host FROM events WHERE id=$1`, [value.eventId, old.transferId])).rows[0]!)).resolves.toEqual({ old: 'accepted', pending: '0', host: value.target.id })
    } catch (error) { await release(winner, false).catch(() => undefined); await release(contender, false).catch(() => undefined); throw error }
  })
})
