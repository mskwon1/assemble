import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import type { DiscordScheduledEvent, DiscordScheduledEventClient } from '../src/modules/discord-events/client.server.js'
import { runDiscordEventSyncBatch } from '../src/modules/discord-events/worker.server.js'
import { cancelEvent } from '../src/modules/events/service.js'
import { answerProposal } from '../src/modules/events/proposals.js'
import { setPublicationEnabled } from '../src/modules/discord-events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString }); const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await db((client) => client.query('TRUNCATE discord_event_sync_attempts, discord_event_sync_jobs, discord_event_bindings, discord_event_publication_settings, event_schedule_proposals, availability_rounds, event_participations, events, steam_games, members, account, session, verification, "user" CASCADE').then(() => undefined))
}

function waitable<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void } {
  let resolve: ((value: T) => void) | undefined
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve: (value) => resolve!(value) }
}

async function waitsForDatabaseLock(): Promise<boolean> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const waiting = await db(async (client) => Number((await client.query("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'")).rows[0]!.count))
    if (waiting > 0) return true
    await new Promise<void>((resolve) => setTimeout(resolve, 10))
  }
  return false
}

type Fixture = { readonly bindingId: string; readonly eventId: string; readonly hostId: string; readonly jobId: string; readonly proposalId: string; readonly marker: string }

async function fixture(input: { readonly oldAbsent?: boolean } = {}): Promise<Fixture> {
  return db(async (client) => {
    const userId = randomUUID(); const hostId = randomUUID(); const eventId = randomUUID(); const proposalId = randomUUID(); const roundId = randomUUID(); const participationId = randomUUID(); const marker = randomUUID(); const appId = Math.floor(Math.random() * 900_000_000) + 100_000_000
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'race', `${userId}@fixture.invalid`])
    await client.query("INSERT INTO members (id,auth_user_id,discord_subject,display_name,status,role) VALUES ($1,$2,$3,'race','active','admin')", [hostId, userId, `race-${userId}`])
    await client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [appId, 'Race game'])
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,recruitment_status,phase,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes,current_round_id,current_proposal_id) VALUES ($1,$2,$3,'closed','final','week','2099-02-01T00:00:00Z','2099-02-08T00:00:00Z',1,1,60,$4,$5)", [eventId, appId, hostId, roundId, proposalId])
    await client.query("INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,'2099-02-01T00:00:00Z')", [roundId, eventId])
    await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [participationId, eventId, hostId])
    await client.query("INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status) VALUES ($1,$2,$3,$4,'2099-02-02T10:00:00Z','2099-02-02T11:00:00Z','2099-02-01T00:00:00Z','final')", [proposalId, eventId, roundId, participationId])
    await client.query("INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin) VALUES (1,true,1,'guild-race','https://game-schedule.example') ON CONFLICT (id) DO UPDATE SET enabled=true,revision=1,guild_id='guild-race',public_origin='https://game-schedule.example',verified_bot_user_id=NULL")
    const binding = await client.query<{ readonly id: string }>("INSERT INTO discord_event_bindings (event_id,proposal_id,guild_id,settings_revision,marker,desired_state,desired_payload) VALUES ($1,$2,'guild-race',1,$3,$4,$5) RETURNING id", [eventId, proposalId, marker, input.oldAbsent ? 'absent' : 'scheduled', JSON.stringify({ gameName: 'Race game', startsAt: '2099-02-02T10:00:00.000Z', endsAt: '2099-02-02T11:00:00.000Z', location: `https://game-schedule.example/parties/${eventId}`, marker })])
    const job = await client.query<{ readonly id: string }>("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,state) VALUES ($1,1,'create','create',$2) RETURNING id", [binding.rows[0]!.id, input.oldAbsent ? 'obsolete' : 'pending'])
    return { bindingId: binding.rows[0]!.id, eventId, hostId, jobId: job.rows[0]!.id, proposalId, marker }
  })
}

async function proposedFixture(): Promise<Fixture & { readonly guestId: string; readonly guestParticipationId: string }> {
  const value = await fixture()
  return db(async (client) => {
    const userId = randomUUID(); const guestId = randomUUID(); const guestParticipationId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'guest', `${userId}@fixture.invalid`])
    await client.query("INSERT INTO members (id,auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'guest','active')", [guestId, userId, `guest-${userId}`])
    await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [guestParticipationId, value.eventId, guestId])
    await client.query("UPDATE event_schedule_proposals SET status='pending' WHERE id=$1", [value.proposalId])
    await client.query("UPDATE events SET phase='proposed' WHERE id=$1", [value.eventId])
    await client.query(`INSERT INTO proposal_responses (proposal_id,participation_id,answer)
      SELECT $1,id,'agree' FROM event_participations WHERE event_id=$2 AND member_id=$3`, [value.proposalId, value.eventId, value.hostId])
    await client.query('DELETE FROM discord_event_sync_jobs WHERE binding_id=$1', [value.bindingId])
    await client.query('DELETE FROM discord_event_bindings WHERE id=$1', [value.bindingId])
    return { ...value, guestId, guestParticipationId }
  })
}

function remote(value: Fixture, id: string): DiscordScheduledEvent {
  const location = `https://game-schedule.example/parties/${value.eventId}`
  return { id, guildId: 'guild-race', creatorId: 'bot-race', name: 'Race game', description: `Race game\n${location}\n\n[game-schedule:${value.marker}]`, scheduledStartAt: '2099-02-02T10:00:00.000Z', scheduledEndAt: '2099-02-02T11:00:00.000Z', status: 'SCHEDULED', location, url: `https://discord.com/events/guild-race/${id}` }
}

function provider(input: Partial<DiscordScheduledEventClient>): DiscordScheduledEventClient {
  const base: DiscordScheduledEventClient = {
    getCurrentBot: async () => ({ ok: true, userId: 'bot-race' }), list: async () => ({ ok: true, events: [] }),
    get: async () => ({ ok: false, failure: { code: 'not-found' } }), createExternal: async () => ({ ok: false, failure: { code: 'network' } }),
    restoreExternal: async () => ({ ok: false, failure: { code: 'network' } }), updateStatus: async () => ({ ok: false, failure: { code: 'network' } }),
  }
  return { ...base, ...input }
}

describe('Discord event synchronization races (real PostgreSQL)', () => {
  beforeAll(async () => { process.env.DISCORD_GUILD_ID = 'guild-race'; process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://game-schedule.example'; await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => {
    await reset()
    await db(client => client.query("UPDATE guild_workspaces SET guild_id='guild-race',channel_id='race-channel' WHERE id=1"))
  })
  afterAll(() => { delete process.env.DISCORD_GUILD_ID; delete process.env.DISCORD_EVENTS_PUBLIC_ORIGIN })

  it('queues cleanup for a late POST result when cancellation commits while creation is in flight', async () => {
    const value = await fixture(); const started = waitable<void>(); const post = waitable<{ readonly ok: true; readonly event: DiscordScheduledEvent }>(); const cleanup: string[] = []
    const first = db((client) => runDiscordEventSyncBatch({ client, discord: provider({ createExternal: async () => { started.resolve(); return post.promise } }) }))
    await started.promise
    await expect(cancelEvent({ commandId: `cancel-${randomUUID()}`, eventId: value.eventId }, { actorMemberId: value.hostId })).resolves.toMatchObject({ phase: 'cancelled' })
    await db((client) => runDiscordEventSyncBatch({ client, discord: provider({}) }))
    await expect(db(async (client) => (await client.query("SELECT state FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation_key='cleanup:unknown'", [value.bindingId])).rows)).resolves.toEqual([{ state: 'blocked' }])
    post.resolve({ ok: true, event: remote(value, 'late-event') }); await first
    await db((client) => runDiscordEventSyncBatch({ client, discord: provider({ get: async ({ eventId }) => ({ ok: true, event: remote(value, eventId) }), updateStatus: async ({ eventId }) => { cleanup.push(eventId); return { ok: true, event: { ...remote(value, eventId), status: 'CANCELED' } } } }) }))
    expect(cleanup).toEqual(['late-event'])
    await db((client) => runDiscordEventSyncBatch({ client, discord: provider({}) }))
    await expect(db(async (client) => (await client.query("SELECT state FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation='cleanup' AND state <> 'succeeded'", [value.bindingId])).rows)).resolves.toEqual([])
    await expect(db(async (client) => (await client.query('SELECT observed_state, sync_state, error_code FROM discord_event_bindings WHERE id=$1', [value.bindingId])).rows[0])).resolves.toEqual({ observed_state: 'deleted', sync_state: 'succeeded', error_code: null })
    await expect(db(async (client) => (await client.query<{ readonly phase: string; readonly candidate: string | null }>(`SELECT e.phase,a.candidate_provider_event_id AS candidate FROM events e JOIN discord_event_sync_attempts a ON a.binding_id=$2 WHERE e.id=$1 AND a.candidate_provider_event_id='late-event'`, [value.eventId, value.bindingId])).rows[0]!)).resolves.toEqual({ phase: 'cancelled', candidate: 'late-event' })
  })

  it('blocks the new finalization binding before POST while an earlier cleanup is unresolved', async () => {
    const old = await fixture({ oldAbsent: true })
    await db(async (client) => {
      await client.query("UPDATE discord_event_sync_jobs SET operation='cleanup',operation_key='cleanup:unknown',state='retry',next_attempt_at=now()+interval '1 hour' WHERE id=$1", [old.jobId])
      const proposalId = randomUUID()
      await client.query("INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status) SELECT $1,event_id,source_round_id,proposer_participation_id,'2099-02-03T10:00:00Z','2099-02-03T11:00:00Z','2099-02-01T00:00:00Z','final' FROM event_schedule_proposals WHERE id=$2", [proposalId, old.proposalId])
      await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [old.eventId, proposalId])
      const marker = randomUUID()
      const binding = await client.query<{ readonly id: string }>("INSERT INTO discord_event_bindings (event_id,proposal_id,guild_id,settings_revision,marker,desired_payload) VALUES ($1,$2,'guild-race',1,$3,$4) RETURNING id", [old.eventId, proposalId, marker, JSON.stringify({ gameName: 'Race game', startsAt: '2099-02-03T10:00:00.000Z', endsAt: '2099-02-03T11:00:00.000Z', location: `https://game-schedule.example/parties/${old.eventId}`, marker })])
      await client.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key) VALUES ($1,1,'create','create')", [binding.rows[0]!.id])
    })
    let creates = 0
    await db((client) => runDiscordEventSyncBatch({ client, discord: provider({ createExternal: async () => { creates += 1; throw new Error('must not POST') } }) }))
    expect(creates).toBe(0)
    await expect(db(async (client) => (await client.query<{ readonly state: string; readonly error: string | null }>("SELECT j.state,b.error_code AS error FROM discord_event_sync_jobs j JOIN discord_event_bindings b ON b.id=j.binding_id WHERE j.operation='create' ORDER BY j.created_at DESC LIMIT 1")).rows[0]!)).resolves.toEqual({ state: 'blocked', error: 'predecessor_cleanup_pending' })
    await db((client) => client.query('UPDATE discord_event_sync_jobs SET next_attempt_at=now() WHERE id=$1', [old.jobId]))
    const discord = provider({ createExternal: async () => { creates += 1; return { ok: true, event: remote(old, 'replacement') } } })
    await db((client) => runDiscordEventSyncBatch({ client, discord }))
    await db((client) => runDiscordEventSyncBatch({ client, discord }))
    expect(creates).toBe(1)
  })

  it('does not re-POST after a claimed lease expires, and preserves a same-ID late receipt without cleanup', async () => {
    const value = await fixture(); const started = waitable<void>(); const post = waitable<{ readonly ok: true; readonly event: DiscordScheduledEvent }>(); let creates = 0
    const first = db((client) => runDiscordEventSyncBatch({ client, discord: provider({ createExternal: async () => { creates += 1; started.resolve(); return post.promise } }) }))
    await started.promise
    await db((client) => client.query("UPDATE discord_event_sync_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1", [value.jobId]))
    await db((client) => runDiscordEventSyncBatch({ client, discord: provider({ createExternal: async () => { creates += 1; throw new Error('the reclaimed job must reconcile, never POST') } }) }))
    expect(creates).toBe(1)
    post.resolve({ ok: true, event: remote(value, 'same-primary') })
    await first
    const result = await db(async (client) => (await client.query<{ readonly attempts: string; readonly provider: string | null; readonly candidate: string | null; readonly cleanup: string }>(`SELECT count(a.id)::text AS attempts,b.provider_event_id AS provider,
      max(a.candidate_provider_event_id) AS candidate,
      count(j.id) FILTER (WHERE j.operation='cleanup' AND j.remote_target_id='same-primary')::text AS cleanup
      FROM discord_event_bindings b LEFT JOIN discord_event_sync_attempts a ON a.binding_id=b.id LEFT JOIN discord_event_sync_jobs j ON j.binding_id=b.id
      WHERE b.id=$1 GROUP BY b.provider_event_id`, [value.bindingId])).rows[0]!)
    expect(result).toMatchObject({ provider: 'same-primary', candidate: 'same-primary', cleanup: '0' })
    expect(Number(result.attempts)).toBeGreaterThanOrEqual(1)
  })

  it('serializes finalization and disable in both lock orders without a surviving scheduled binding', async () => {
    const finalFirst = await proposedFixture()
    const finalPool = new Pool({ connectionString }); const finalClient = await finalPool.connect()
    try {
      await finalClient.query('BEGIN')
      await answerProposal({ commandId: `agree-before-disable-${randomUUID()}`, eventId: finalFirst.eventId, proposalId: finalFirst.proposalId, participationId: finalFirst.guestParticipationId, answer: 'agree' }, { actorMemberId: finalFirst.guestId, client: finalClient })
      const disable = setPublicationEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: finalFirst.hostId })
      await expect(waitsForDatabaseLock()).resolves.toBe(true)
      await finalClient.query('COMMIT')
      await expect(disable).resolves.toMatchObject({ enabled: false })
    } finally { await finalClient.query('ROLLBACK').catch(() => undefined); finalClient.release(); await finalPool.end() }
    await expect(db(async (client) => (await client.query<{ readonly desired: string; readonly cleanup: string }>(`SELECT b.desired_state AS desired,
      (SELECT state FROM discord_event_sync_jobs WHERE binding_id=b.id AND operation='cleanup' ORDER BY created_at DESC LIMIT 1) AS cleanup
      FROM discord_event_bindings b WHERE b.event_id=$1`, [finalFirst.eventId])).rows[0]!)).resolves.toEqual({ desired: 'absent', cleanup: 'pending' })

    await reset()
    const disabledFirst = await proposedFixture()
    const disablePool = new Pool({ connectionString }); const disableClient = await disablePool.connect()
    try {
      await disableClient.query('BEGIN')
      await setPublicationEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: disabledFirst.hostId, client: disableClient })
      const agree = answerProposal({ commandId: `agree-after-disable-${randomUUID()}`, eventId: disabledFirst.eventId, proposalId: disabledFirst.proposalId, participationId: disabledFirst.guestParticipationId, answer: 'agree' }, { actorMemberId: disabledFirst.guestId })
      await expect(waitsForDatabaseLock()).resolves.toBe(true)
      await disableClient.query('COMMIT')
      await expect(agree).resolves.toMatchObject({ phase: 'final' })
    } finally { await disableClient.query('ROLLBACK').catch(() => undefined); disableClient.release(); await disablePool.end() }
    await expect(db(async (client) => Number((await client.query('SELECT count(*) FROM discord_event_bindings WHERE event_id=$1', [disabledFirst.eventId])).rows[0]!.count))).resolves.toBe(0)
  })
})
