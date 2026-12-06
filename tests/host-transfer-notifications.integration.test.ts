import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
type Person = { readonly id: string; readonly subject: string }

async function db<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await fn(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Host transfer notice fixture')") }) }
async function person(name: string): Promise<Person> { return db(async (client) => { const user = randomUUID(); const subject = `subject-${user}`; await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, name, `${user}@fixture.invalid`]); const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, subject, name]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id]); return { id: result.rows[0]!.id, subject } }) }
async function fixture() { const host = await person('host'); const target = await person('target'); const other = await person('other'); const successor = await person('successor'); const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 4, durationMinutes: 60 }, { actorMemberId: host.id }); for (const [name, value] of [['target', target], ['other', other], ['successor', successor]] as const) await joinEvent({ commandId: `join-${name}:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: value.id }); const participations = await db(async (client) => Promise.all([host, target, other, successor].map(async (member) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, member.id])).rows[0]!.id))); return { ...event, host, target, other, successor, participations } }
async function worker(sends: string[]): Promise<void> { await db((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async ({ recipientId }) => { sends.push(recipientId); return { ok: true as const, channelId: 'fixture', messageId: randomUUID() } } }, limit: 50 })) }

describe('host transfer notifications (real PostgreSQL worker)', () => {
  beforeAll(() => migrateDatabase({ purpose: 'test' }))
  beforeEach(reset)
  afterAll(reset)

  it('delivers a valid transfer request once, and a replaced request reaches the worker with no HTTP call', async () => {
    const priorToken = process.env.DISCORD_BOT_TOKEN; const priorOrigin = process.env.BETTER_AUTH_URL; process.env.DISCORD_BOT_TOKEN = 'fixture-token'; process.env.BETTER_AUTH_URL = 'https://notice.example.test'
    try {
      const value = await fixture(); const valid = await requestHostTransfer({ commandId: 'valid-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const sent: string[] = []
      await db((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()+interval '1 hour' WHERE kind <> 'host-transfer-request.v1'"))
      await worker(sent); expect(sent).toEqual([value.target.subject])
      await expect(db(async (client) => (await client.query<{ readonly state: string; readonly count: string }>(`SELECT state,count(*) OVER ()::text AS count FROM notification_outbox WHERE kind='host-transfer-request.v1' AND payload::jsonb ->> 'transferId'=$1`, [valid.transferId])).rows[0]!)).resolves.toEqual({ state: 'delivered', count: '1' })
      const stale = await requestHostTransfer({ commandId: 'stale-request', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id })
      const replacement = await requestHostTransfer({ commandId: 'replace-request', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id })
      await db((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()+interval '1 hour' WHERE payload::jsonb ->> 'transferId'=$1", [replacement.transferId]))
      await db((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()-interval '1 second' WHERE payload::jsonb ->> 'transferId'=$1", [stale.transferId]))
      const staleSends: string[] = []; await worker(staleSends); expect(staleSends).toEqual([])
      await expect(db(async (client) => (await client.query<{ readonly state: string; readonly reason: string }>(`SELECT state,failure_code AS reason FROM notification_outbox WHERE kind='host-transfer-request.v1' AND payload::jsonb ->> 'transferId'=$1`, [stale.transferId])).rows[0]!)).resolves.toEqual({ state: 'cancelled', reason: 'superseded' })
    } finally { if (priorToken === undefined) delete process.env.DISCORD_BOT_TOKEN; else process.env.DISCORD_BOT_TOKEN = priorToken; if (priorOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = priorOrigin }
  })

  it('fences every recoverable request state and preserves delivered and terminal history on replacement', async () => {
    const value = await fixture(); const old = await requestHostTransfer({ commandId: 'old', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); const states = ['scheduled', 'leased', 'retry_wait', 'paused_readiness', 'paused_provider', 'blocked_unsupported_kind', 'delivered', 'failed_terminal'] as const
    await db(async (client) => { for (const [index, state] of states.entries()) await client.query(`INSERT INTO notification_outbox (kind,payload_version,payload,semantic_key,recipient_key,resolved_recipient_member_id,resolved_delivery_generation,state,scheduled_at,next_attempt_at,expires_at,lease_token,lease_expires_at,failure_code)
      SELECT kind,payload_version,payload,semantic_key,$2,$3,resolved_delivery_generation,$4,scheduled_at,next_attempt_at,expires_at,CASE WHEN $4='leased' THEN gen_random_uuid() ELSE NULL END,CASE WHEN $4='leased' THEN now()+interval '1 hour' ELSE NULL END,CASE WHEN $4 IN ('delivered','failed_terminal') THEN 'history' ELSE NULL END FROM notification_outbox WHERE kind='host-transfer-request.v1' AND payload::jsonb ->> 'transferId'=$1 AND recipient_key=$5`, [old.transferId, `member:synthetic-${index}`, value.target.id, state, `member:${value.target.id}`]) })
    await requestHostTransfer({ commandId: 'replace', eventId: value.eventId, targetParticipationId: value.participations[2]! }, { actorMemberId: value.host.id })
    const rows = await db(async (client) => (await client.query<{ readonly state: string; readonly reason: string | null; readonly leased: boolean }>(`SELECT state,failure_code AS reason,lease_token IS NOT NULL AS leased FROM notification_outbox WHERE kind='host-transfer-request.v1' AND payload::jsonb ->> 'transferId'=$1 ORDER BY state`, [old.transferId])).rows)
    expect(rows.filter((row) => ['delivered', 'failed_terminal'].includes(row.state))).toEqual(expect.arrayContaining([{ state: 'delivered', reason: 'history', leased: false }, { state: 'failed_terminal', reason: 'history', leased: false }]))
    expect(rows.filter((row) => !['delivered', 'failed_terminal'].includes(row.state))).toHaveLength(7)
    expect(rows.filter((row) => !['delivered', 'failed_terminal'].includes(row.state)).every((row) => row.state === 'cancelled' && row.reason === 'superseded' && !row.leased)).toBe(true)
  })

  it('re-resolves a queued participant-left notice to the new host and newest readiness generation immediately before HTTP', async () => {
    const priorToken = process.env.DISCORD_BOT_TOKEN; const priorOrigin = process.env.BETTER_AUTH_URL; process.env.DISCORD_BOT_TOKEN = 'fixture-token'; process.env.BETTER_AUTH_URL = 'https://notice.example.test'
    try {
      const value = await fixture(); const first = await requestHostTransfer({ commandId: 'first', eventId: value.eventId, targetParticipationId: value.participations[1]! }, { actorMemberId: value.host.id }); await respondHostTransfer({ commandId: 'first-accept', eventId: value.eventId, transferId: first.transferId, answer: 'accept' }, { actorMemberId: value.target.id })
      await leaveEvent({ commandId: 'other-leaves', eventId: value.eventId }, { actorMemberId: value.other.id })
      const second = await requestHostTransfer({ commandId: 'second', eventId: value.eventId, targetParticipationId: value.participations[3]! }, { actorMemberId: value.target.id }); await respondHostTransfer({ commandId: 'second-accept', eventId: value.eventId, transferId: second.transferId, answer: 'accept' }, { actorMemberId: value.successor.id })
      await db((client) => client.query("UPDATE discord_delivery_preferences SET generation=2,consent_at=now(),confirmed_at=now() WHERE member_id=$1", [value.successor.id]))
      await db((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()+interval '1 hour' WHERE kind <> 'participant-left.v1'"))
      const sent: string[] = []; await worker(sent); expect(sent).toContain(value.successor.subject); expect(sent).not.toContain(value.target.subject)
      await expect(db(async (client) => (await client.query<{ readonly recipient: string; readonly generation: number }>(`SELECT resolved_recipient_member_id AS recipient,resolved_delivery_generation AS generation FROM notification_outbox WHERE kind='participant-left.v1' AND payload::jsonb ->> 'eventId'=$1::text`, [value.eventId])).rows[0]!)).resolves.toEqual({ recipient: value.successor.id, generation: 2 })
    } finally { if (priorToken === undefined) delete process.env.DISCORD_BOT_TOKEN; else process.env.DISCORD_BOT_TOKEN = priorToken; if (priorOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = priorOrigin }
  })
})
