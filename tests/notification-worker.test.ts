import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { synchronizeSteamCatalogPage } from '../src/modules/games/service.js'
import { createDiscordClient } from '../src/modules/notifications/discord-client.js'
import { enqueueNotification, recordDiscordProviderFailure, reevaluateReadiness, resetDiscordProviderControl, requeueBlockedNotification, runNotificationBatch } from '../src/modules/notifications/service.js'
import { runWorker } from '../src/worker/index.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function member(subject: string): Promise<string> {
  return withClient(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, subject, `${subject}@example.invalid`])
    return (await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name) VALUES ($1,$2,$3) RETURNING id', [userId, subject, subject])).rows[0]!.id
  })
}

async function ready(memberId: string): Promise<void> {
  await withClient((client) => client.query("INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now() - interval '2 minutes',now() - interval '2 minutes')", [memberId]).then(() => undefined))
}

const handler = {
  kind: 'test', payloadVersion: 1,
  resolve: async ({ recipientKey }: { readonly recipientKey: string }) => ({ status: 'send' as const, recipientMemberId: recipientKey.slice('member:'.length), content: 'test notification' }),
}
const registry = new Map([['test:1', handler]])

function discordThroughHttp(onMessage?: () => void) {
  return createDiscordClient(async (input) => {
    const url = String(input)
    if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'fixture-channel' })
    onMessage?.()
    return Response.json({ id: 'fixture-message' })
  })
}

describe('notification worker', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => { process.env.DISCORD_BOT_TOKEN = 'test-bot-token'; await withClient((client) => client.query('TRUNCATE notification_outbox, notification_provider_controls, members, account, session, verification, "user" CASCADE').then(() => client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"))) })
  afterAll(async () => { await withClient((client) => client.query('TRUNCATE notification_outbox, notification_provider_controls, members, account, session, verification, "user" CASCADE').then(() => undefined)) })

  it('uses the caller transaction and semantic uniqueness', async () => {
    const memberId = await member('enqueue')
    await ready(memberId)
    await withClient(async (client) => {
      await client.query('BEGIN')
      await enqueueNotification(client, { kind: 'test', payload: { id: 1 }, payloadVersion: 1, semanticKey: 'same', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(), expiresAt: new Date(Date.now() + 60_000) })
      await enqueueNotification(client, { kind: 'test', payload: { id: 1 }, payloadVersion: 1, semanticKey: 'same', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(), expiresAt: new Date(Date.now() + 60_000) })
      await client.query('COMMIT')
    })
    const rows = await withClient((client) => client.query('SELECT id FROM notification_outbox'))
    expect(rows.rowCount).toBe(1)
  })

  it('leaves no outbox row when the caller transaction rolls back', async () => {
    const memberId = await member('rollback')
    await ready(memberId)
    await withClient(async (client) => {
      await client.query('BEGIN')
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'rolled-back', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) })
      await client.query('ROLLBACK')
    })
    expect((await withClient((client) => client.query('SELECT id FROM notification_outbox'))).rowCount).toBe(0)
  })

  it('isolates an unknown kind without a provider call', async () => {
    const memberId = await member('unknown-kind')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'unknown', payload: {}, payloadVersion: 99, semanticKey: 'unknown', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let calls = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { calls += 1; return { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(calls).toBe(0)
    expect((await withClient((client) => client.query<{ readonly state: string; readonly failureCode: string }>('SELECT state,failure_code AS "failureCode" FROM notification_outbox'))).rows[0]).toEqual({ state: 'blocked_unsupported_kind', failureCode: 'unsupported_kind' })
  })

  it('recovers an expired lease and fences the stale worker result', async () => {
    const memberId = await member('lease-recovery')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'lease-recovery', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let releaseFirst: (() => void) | undefined
    const firstStarted = new Promise<void>((resolve) => { releaseFirst = resolve })
    let unblockFirst: (() => void) | undefined
    const firstCanFinish = new Promise<void>((resolve) => { unblockFirst = resolve })
    const workerOne = withClient(async (client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { releaseFirst!(); await firstCanFinish; return { ok: true as const, channelId: 'one', messageId: 'one' } } } }))
    await firstStarted
    await withClient((client) => client.query("UPDATE notification_outbox SET lease_expires_at=now() - interval '1 second'"))
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => ({ ok: true as const, channelId: 'two', messageId: 'two' }) } }))
    unblockFirst!()
    await workerOne
    expect((await withClient((client) => client.query<{ readonly state: string; readonly message: string }>('SELECT state,final_message_id AS message FROM notification_outbox'))).rows[0]).toEqual({ state: 'delivered', message: 'two' })
  })

  it('does not lease a later notification when an earlier provider call throws', async () => {
    const first = await member('batch-throw-first')
    const second = await member('batch-throw-second')
    await ready(first)
    await ready(second)
    const scheduledAt = new Date(Date.now() - 1_000)
    await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'batch-throw-first', recipientKey: `member:${first}`, recipientMemberId: first, deliveryGeneration: 1, scheduledAt, expiresAt: new Date(Date.now() + 60_000) })
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'batch-throw-second', recipientKey: `member:${second}`, recipientMemberId: second, deliveryGeneration: 1, scheduledAt, expiresAt: new Date(Date.now() + 60_000) })
      await client.query("UPDATE notification_outbox SET next_attempt_at=clock_timestamp()-interval '10 seconds' WHERE semantic_key='batch-throw-first'")
    })
    const throwingDiscord = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async () => { throw new Error('provider disconnected') } }
    await expect(withClient((client) => runNotificationBatch({ client, registry, discord: throwingDiscord, limit: 2 }))).rejects.toThrow('provider disconnected')
    await withClient(async (client) => {
      const rows = await client.query<{ readonly key: string; readonly state: string; readonly cycles: number }>('SELECT semantic_key AS key,state,delivery_cycle_count AS cycles FROM notification_outbox ORDER BY semantic_key')
      expect(rows.rows).toEqual([
        { key: 'batch-throw-first', state: 'leased', cycles: 1 },
        { key: 'batch-throw-second', state: 'scheduled', cycles: 0 },
      ])
    })
    await withClient((client) => runNotificationBatch({ client, registry, limit: 1, discord: { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async () => ({ ok: true as const, channelId: 'second-channel', messageId: 'second-message' }) } }))
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string }>("SELECT state FROM notification_outbox WHERE semantic_key='batch-throw-second'")
      expect(row.rows[0]).toEqual({ state: 'delivered' })
    })
  })

  it('does not immediately reclaim a completion-fenced notification in the same batch', async () => {
    const memberId = await member('completion-fenced-batch')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'completion-fenced-batch', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let sends = 0
    const result = await withClient((client) => runNotificationBatch({
      client,
      registry,
      limit: 2,
      discord: {
        sendTestMessage: async () => ({ ok: true as const }),
        sendMessage: async () => {
          sends += 1
          await withClient((other) => other.query('DELETE FROM discord_delivery_preferences WHERE member_id=$1', [memberId]))
          return { ok: true as const, channelId: 'channel', messageId: 'message' }
        },
      },
    }))
    expect(result).toBe(1)
    expect(sends).toBe(1)
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string; readonly failure: string }>('SELECT state,failure_code AS failure FROM notification_outbox')
      expect(row.rows[0]).toEqual({ state: 'retry_wait', failure: 'completion_fenced' })
    })
  })

  it('does not hold a notification transaction while provider work is pending', async () => {
    const memberId = await member('outside-transaction')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'outside-transaction', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let completeProvider: (() => void) | undefined
    const providerPending = new Promise<void>((resolve) => { completeProvider = resolve })
    const worker = withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => {
      const independentUpdate = withClient((other) => other.query("UPDATE discord_delivery_preferences SET updated_at=now() WHERE member_id=$1", [memberId]))
      await expect(independentUpdate).resolves.toBeDefined()
      await providerPending
      return { ok: true as const, channelId: 'channel', messageId: 'message' }
    } } }))
    for (let attempt = 0; attempt < 20 && !completeProvider; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5))
    completeProvider!()
    await worker
  })

  it('starts real due-DM delivery within one minute while a real Steam page fetch is pending', async () => {
    const memberId = await member('slow-steam')
    await ready(memberId)
    const scheduledAt = new Date(Date.now() - 1_000)
    await withClient(async (client) => {
      await client.query('UPDATE steam_catalog_sync SET last_app_id=NULL,next_sync_at=NULL WHERE id=1')
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'slow-steam', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt, expiresAt: new Date(Date.now() + 60_000) })
    })
    process.env.STEAM_API_KEY = 'fixture-steam-key'
    let releaseSteam: ((response: Response) => void) | undefined
    const steamFetch = new Promise<Response>((resolve) => { releaseSteam = resolve })
    let delivered: (() => void) | undefined
    const deliveredOnce = new Promise<void>((resolve) => { delivered = resolve })
    const worker = runWorker({
      once: true,
      steamConfigured: true,
      steamPriceConfigured: false,
      pollNotifications: () => withClient((client) => runNotificationBatch({ client, registry, discord: discordThroughHttp(() => delivered!()) })),
      runSteamOnce: () => synchronizeSteamCatalogPage({ fetcher: async () => steamFetch }),
    })
    await deliveredOnce
    const attempted = await withClient((client) => client.query<{ readonly first: Date }>('SELECT first_attempted_at AS first FROM notification_outbox'))
    expect(attempted.rows[0]!.first.getTime() - scheduledAt.getTime()).toBeLessThanOrEqual(60_000)
    releaseSteam!(Response.json({ response: { apps: [] } }))
    await worker
    delete process.env.STEAM_API_KEY
  })

  it('does not start a delivery cycle while the shared gateway is globally paused', async () => {
    const memberId = await member('paused')
    await ready(memberId)
    await withClient(async (client) => {
      await client.query("UPDATE discord_delivery_preferences SET confirmed_at = now() - interval '2 minutes' WHERE member_id=$1", [memberId])
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'paused', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) })
      await recordDiscordProviderFailure(client, { code: 'rate-limited', global: true, retryAfterSeconds: 60 })
      await runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { throw new Error('HTTP must not be called') } } })
    })
    const row = await withClient((client) => client.query<{ readonly count: number; readonly state: string }>('SELECT delivery_cycle_count AS count,state FROM notification_outbox'))
    expect(row.rows[0]).toEqual({ count: 0, state: 'retry_wait' })
  })

  it('keeps the longest global 429 deadline when writes arrive in reverse order', async () => {
    const longDeadline = await withClient(async (client) => {
      await recordDiscordProviderFailure(client, { code: 'rate-limited', global: true, retryAfterSeconds: 60 })
      return (await client.query<{ readonly until: Date }>('SELECT global_rate_limited_until AS until FROM notification_provider_controls')).rows[0]!.until
    })
    await withClient((client) => recordDiscordProviderFailure(client, { code: 'rate-limited', global: true, retryAfterSeconds: 1 }))
    const finalDeadline = await withClient((client) => client.query<{ readonly until: Date }>('SELECT global_rate_limited_until AS until FROM notification_provider_controls'))
    expect(finalDeadline.rows[0]!.until.getTime()).toBe(longDeadline.getTime())
  })

  it('persists a 401 provider block until explicitly reset', async () => {
    const first = await member('provider-first')
    const second = await member('provider-second')
    await ready(first)
    await ready(second)
    for (const [memberId, key] of [[first, 'provider-first'], [second, 'provider-second']] as const) await withClient((client) => enqueueNotification(client, { kind: 'test', payload: { key }, payloadVersion: 1, semanticKey: key, recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let calls = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { calls += 1; return { ok: false as const, failure: { code: calls === 1 ? 'unauthorized' as const : 'server' as const } } } } }))
    expect(calls).toBe(1)
    expect((await withClient((client) => client.query<{ readonly blocked: Date | null }>('SELECT credential_blocked_at AS blocked FROM notification_provider_controls'))).rows[0]!.blocked).not.toBeNull()
    await withClient((client) => recordDiscordProviderFailure(client, { code: 'rate-limited', global: true, retryAfterSeconds: 60 }))
    const limitedUntil = (await withClient((client) => client.query<{ readonly until: Date }>('SELECT global_rate_limited_until AS until FROM notification_provider_controls'))).rows[0]!.until
    await withClient(resetDiscordProviderControl)
    const control = await withClient((client) => client.query<{ readonly blocked: Date | null; readonly until: Date | null }>('SELECT credential_blocked_at AS blocked,global_rate_limited_until AS until FROM notification_provider_controls'))
    expect(control.rows[0]!.blocked).toBeNull()
    expect(control.rows[0]!.until?.getTime()).toBe(limitedUntil.getTime())
    let callsAfterReset = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { callsAfterReset += 1; return { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(callsAfterReset).toBe(0)
  })

  it('keeps a forbidden DM failure local so another recipient can be delivered', async () => {
    const first = await member('forbidden-first')
    const second = await member('forbidden-second')
    await ready(first)
    await ready(second)
    for (const [memberId, key] of [[first, 'forbidden-first'], [second, 'forbidden-second']] as const) await withClient((client) => enqueueNotification(client, { kind: 'test', payload: { key }, payloadVersion: 1, semanticKey: key, recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let calls = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { calls += 1; return calls === 1 ? { ok: false as const, failure: { code: 'dm-blocked' as const } } : { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(calls).toBe(2)
    const rows = await withClient((client) => client.query<{ readonly state: string }>('SELECT state FROM notification_outbox ORDER BY semantic_key'))
    expect(rows.rows).toEqual([{ state: 'failed_terminal' }, { state: 'delivered' }])
    expect((await withClient((client) => client.query<{ readonly until: Date | null; readonly blocked: Date | null }>('SELECT global_rate_limited_until AS until,credential_blocked_at AS blocked FROM notification_provider_controls'))).rows[0]).toEqual({ until: null, blocked: null })
  })

  it('pauses on consent withdrawal, resumes a future job after timely reconfirmation, and sends once', async () => {
    const memberId = await member('future-reconfirm')
    await ready(memberId)
    const scheduledAt = new Date(Date.now() + 60_000)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'future-reconfirm', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt, expiresAt: new Date(Date.now() + 120_000) }))
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET generation=2,consent_at=NULL,confirmed_at=NULL WHERE member_id=$1', [memberId]))
    await withClient((client) => reevaluateReadiness(client, registry))
    expect((await withClient((client) => client.query<{ readonly state: string }>('SELECT state FROM notification_outbox'))).rows[0]!.state).toBe('paused_readiness')
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET consent_at=now(),confirmed_at=now() WHERE member_id=$1', [memberId]))
    await withClient((client) => reevaluateReadiness(client, registry))
    expect((await withClient((client) => client.query<{ readonly state: string; readonly generation: number }>('SELECT state,resolved_delivery_generation AS generation FROM notification_outbox'))).rows[0]).toEqual({ state: 'scheduled', generation: 2 })
    await withClient((client) => client.query("UPDATE notification_outbox SET scheduled_at=now() - interval '1 second',next_attempt_at=now() - interval '1 second'"))
    let sends = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(sends).toBe(1)
  })

  it('cancels a job reconfirmed after its scheduled time without provider work', async () => {
    const memberId = await member('late-reconfirm')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'late-reconfirm', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 60_000) }))
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET generation=2,consent_at=now(),confirmed_at=now() WHERE member_id=$1', [memberId]))
    let sends = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(sends).toBe(0)
    expect((await withClient((client) => client.query<{ readonly state: string; readonly code: string }>('SELECT state,failure_code AS code FROM notification_outbox'))).rows[0]).toEqual({ state: 'cancelled', code: 'missed_after_reconfirmation' })
  })

  it('still sends when a timely confirmation exists but the worker starts late', async () => {
    const memberId = await member('late-worker')
    await ready(memberId)
    let sends = 0
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'late-worker', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 60_000) }))
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'channel', messageId: 'message' } } } }))
    expect(sends).toBe(1)
  })

  it('uses a stable nonce for retrying one recipient and changes it when the resolver moves the job', async () => {
    const firstMember = await member('nonce-first')
    const secondMember = await member('nonce-second')
    await ready(firstMember)
    await ready(secondMember)
    let recipientMemberId = firstMember
    const dynamicRegistry = new Map([['test:1', { ...handler, resolve: async () => ({ status: 'send' as const, recipientMemberId, content: 'dynamic' }) }]])
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'nonce', recipientKey: 'current-host:fixture', recipientMemberId: firstMember, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    const nonces: string[] = []
    const retry = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async (input: { readonly nonce: string }) => { nonces.push(input.nonce); return { ok: false as const, failure: { code: 'server' as const } } } }
    await withClient((client) => runNotificationBatch({ client, registry: dynamicRegistry, discord: retry }))
    await withClient((client) => client.query('UPDATE notification_outbox SET next_attempt_at=now() - interval \'1 second\''))
    await withClient((client) => runNotificationBatch({ client, registry: dynamicRegistry, discord: retry }))
    recipientMemberId = secondMember
    await withClient((client) => client.query('UPDATE notification_outbox SET next_attempt_at=now() - interval \'1 second\''))
    await withClient((client) => runNotificationBatch({ client, registry: dynamicRegistry, discord: retry }))
    expect(nonces).toHaveLength(3)
    expect(nonces[0]).toBe(nonces[1])
    expect(nonces[2]).not.toBe(nonces[1])
  })

  it('limits actual provider cycles to six', async () => {
    const memberId = await member('cycle-limit')
    await ready(memberId)
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'cycle-limit', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 120_000) }))
    let calls = 0
    const retry = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async () => { calls += 1; return { ok: false as const, failure: { code: 'server' as const } } } }
    for (let cycle = 0; cycle < 7; cycle += 1) {
      await withClient((client) => runNotificationBatch({ client, registry, discord: retry }))
      await withClient((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now() - interval '1 second' WHERE state='retry_wait'"))
    }
    expect(calls).toBe(6)
    expect((await withClient((client) => client.query<{ readonly state: string; readonly cycles: number }>('SELECT state,delivery_cycle_count AS cycles FROM notification_outbox'))).rows[0]).toEqual({ state: 'failed_terminal', cycles: 6 })
  })

  it('does not pull a ready retry job forward when its readiness snapshot is unchanged', async () => {
    const memberId = await member('backoff')
    await ready(memberId)
    await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'backoff', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 120_000) })
      await client.query("UPDATE notification_outbox SET state='retry_wait',next_attempt_at=now() + interval '45 seconds' WHERE semantic_key='backoff'")
    })
    const before = await withClient((client) => client.query<{ readonly next: Date }>('SELECT next_attempt_at AS next FROM notification_outbox'))
    await withClient((client) => reevaluateReadiness(client, registry))
    const after = await withClient((client) => client.query<{ readonly next: Date; readonly state: string }>('SELECT next_attempt_at AS next,state FROM notification_outbox'))
    expect(after.rows[0]!.state).toBe('retry_wait')
    expect(after.rows[0]!.next.getTime()).toBe(before.rows[0]!.next.getTime())
  })

  it('preserves a retry deadline while updating a dynamically resolved recipient', async () => {
    const first = await member('retry-target-first')
    const second = await member('retry-target-second')
    await ready(first)
    await ready(second)
    const dynamicRegistry = new Map([['test:1', { ...handler, resolve: async () => ({ status: 'send' as const, recipientMemberId: second, content: 'changed' }) }]])
    await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'retry-target-change', recipientKey: 'current-host:retry-target-change', recipientMemberId: first, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 120_000) })
      await client.query("UPDATE notification_outbox SET state='retry_wait',next_attempt_at=now() + interval '45 seconds' WHERE semantic_key='retry-target-change'")
    })
    const before = await withClient((client) => client.query<{ readonly next: Date }>('SELECT next_attempt_at AS next FROM notification_outbox'))
    await withClient((client) => reevaluateReadiness(client, dynamicRegistry))
    const after = await withClient((client) => client.query<{ readonly next: Date; readonly recipient: string }>('SELECT next_attempt_at AS next,resolved_recipient_member_id AS recipient FROM notification_outbox'))
    expect(after.rows[0]!.next.getTime()).toBe(before.rows[0]!.next.getTime())
    expect(after.rows[0]!.recipient).toBe(second)
  })

  it('does not start a delivery cycle or HTTP call when aborted before or during prepare', async () => {
    const memberId = await member('abort-prepare')
    await ready(memberId)
    const controller = new AbortController()
    let resolves = 0
    const abortingRegistry = new Map([['test:1', { ...handler, resolve: async ({ recipientKey }: { readonly recipientKey: string }) => { resolves += 1; if (resolves === 2) controller.abort(); return { status: 'send' as const, recipientMemberId: recipientKey.slice('member:'.length), content: 'aborted' } } }]])
    await withClient((client) => enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'abort-prepare', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 60_000) }))
    let fetches = 0
    await withClient((client) => runNotificationBatch({ client, registry: abortingRegistry, signal: controller.signal, discord: createDiscordClient(async () => { fetches += 1; return Response.json({ id: 'unexpected' }) }) }))
    const row = await withClient((client) => client.query<{ readonly cycles: number; readonly state: string }>('SELECT delivery_cycle_count AS cycles,state FROM notification_outbox'))
    expect(fetches).toBe(0)
    expect(row.rows[0]).toEqual({ cycles: 0, state: 'retry_wait' })
  })

  it('persists future handler cancel and defer without cycles, HTTP, or an early schedule', async () => {
    const memberId = await member('future-handler')
    await ready(memberId)
    const future = new Date(Date.now() + 60_000)
    const futureRegistry = new Map([
      ['cancel:1', { kind: 'cancel', payloadVersion: 1, resolve: async () => ({ status: 'cancel' as const, reason: 'event_cancelled' }) }],
      ['defer:1', { kind: 'defer', payloadVersion: 1, resolve: async () => ({ status: 'defer' as const, reason: 'not_yet_valid' }) }],
    ])
    await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'cancel', payload: {}, payloadVersion: 1, semanticKey: 'future-cancel', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: future, expiresAt: new Date(Date.now() + 120_000) })
      await enqueueNotification(client, { kind: 'defer', payload: {}, payloadVersion: 1, semanticKey: 'future-defer', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: future, expiresAt: new Date(Date.now() + 120_000) })
    })
    await withClient((client) => reevaluateReadiness(client, futureRegistry))
    const rows = await withClient((client) => client.query<{ readonly key: string; readonly state: string; readonly cycles: number; readonly next: Date }>('SELECT semantic_key AS key,state,delivery_cycle_count AS cycles,next_attempt_at AS next FROM notification_outbox ORDER BY semantic_key'))
    expect(rows.rows[0]).toMatchObject({ key: 'future-cancel', state: 'cancelled', cycles: 0 })
    expect(rows.rows[1]).toMatchObject({ key: 'future-defer', state: 'retry_wait', cycles: 0 })
    expect(rows.rows[1]!.next.getTime()).toBe(future.getTime())
  })

  it('expires scheduled, retry, paused-readiness, and paused-provider jobs during readiness evaluation', async () => {
    const memberId = await member('expiry')
    await ready(memberId)
    for (const state of ['scheduled', 'retry_wait', 'paused_readiness', 'paused_provider']) {
      await withClient(async (client) => {
        await enqueueNotification(client, { kind: 'test', payload: { state }, payloadVersion: 1, semanticKey: `expiry-${state}`, recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() - 1_000) })
        await client.query('UPDATE notification_outbox SET state=$1 WHERE semantic_key=$2', [state, `expiry-${state}`])
      })
    }
    await withClient((client) => reevaluateReadiness(client, registry))
    expect((await withClient((client) => client.query<{ readonly state: string; readonly code: string }>('SELECT state,failure_code AS code FROM notification_outbox ORDER BY semantic_key'))).rows).toEqual(Array.from({ length: 4 }, () => ({ state: 'cancelled', code: 'expired' })))
  })

  it('cancels an expired lease instead of leaving it permanently leased', async () => {
    const memberId = await member('expired-lease')
    await ready(memberId)
    await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'expired-lease', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() - 1_000) })
      await client.query("UPDATE notification_outbox SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=now() + interval '1 minute'")
    })
    await withClient((client) => reevaluateReadiness(client, registry))
    expect((await withClient((client) => client.query<{ readonly state: string; readonly code: string }>('SELECT state,failure_code AS code FROM notification_outbox'))).rows[0]).toEqual({ state: 'cancelled', code: 'expired' })
  })

  it('requeues only supported, ready, unexpired blocked work', async () => {
    const memberId = await member('requeue')
    await ready(memberId)
    const enqueue = (key: string, expiresAt: Date) => withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: key, recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt })
      return (await client.query<{ readonly id: string }>('UPDATE notification_outbox SET state=\'blocked_unsupported_kind\' WHERE semantic_key=$1 RETURNING id', [key])).rows[0]!.id
    })
    const valid = await enqueue('requeue-valid', new Date(Date.now() + 60_000))
    const expired = await enqueue('requeue-expired', new Date(Date.now() - 1_000))
    const invalid = await enqueue('requeue-invalid', new Date(Date.now() + 60_000))
    const unready = await enqueue('requeue-unready', new Date(Date.now() + 60_000))
    await withClient((client) => client.query("UPDATE notification_outbox SET payload='{', kind='unknown' WHERE id=$1", [invalid]))
    expect(await withClient((client) => requeueBlockedNotification(client, 1, valid, registry))).toBe(true)
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET consent_at=NULL,confirmed_at=NULL WHERE member_id=$1', [memberId]))
    expect(await withClient((client) => requeueBlockedNotification(client, 1, expired, registry))).toBe(false)
    expect(await withClient((client) => requeueBlockedNotification(client, 1, invalid, registry))).toBe(false)
    expect(await withClient((client) => requeueBlockedNotification(client, 1, unready, registry))).toBe(false)
  })

  it('requeues a blocked job only in its recipient workspace when the same account belongs to both servers', async () => {
    const memberA = await member('two-server-requeue')
    await withClient(async client => {
      const workspace = await client.query<{ id: number }>('INSERT INTO guild_workspaces (guild_id,channel_id,name) VALUES ($1,$2,$3) RETURNING id', [randomUUID(),randomUUID(),'B'])
      const workspaceB = workspace.rows[0]!.id
      try {
        const memberB = (await client.query<{ id: string }>(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status)
          SELECT $2,auth_user_id,discord_subject,display_name,'active' FROM members WHERE id=$1 RETURNING id`, [memberA,workspaceB])).rows[0]!.id
        await ready(memberB)
        await enqueueNotification(client, { kind:'test', payload:{}, payloadVersion:1, semanticKey:'workspace-requeue', recipientKey:'member:'+memberB, recipientMemberId:memberB, deliveryGeneration:1, scheduledAt:new Date(), expiresAt:new Date(Date.now()+60_000) })
        const jobId = (await client.query<{ id: string }>("UPDATE notification_outbox SET state='blocked_unsupported_kind' WHERE semantic_key='workspace-requeue' RETURNING id")).rows[0]!.id
        const snapshot = async () => (await client.query('SELECT * FROM notification_outbox WHERE id=$1', [jobId])).rows[0]
        const blocked = await snapshot()
        expect(await requeueBlockedNotification(client, 1, jobId, registry)).toBe(false)
        expect(await snapshot()).toEqual(blocked)
        expect(await requeueBlockedNotification(client, workspaceB, jobId, registry)).toBe(true)
        expect(await snapshot()).toMatchObject({ state:'retry_wait', resolved_recipient_member_id:memberB })
      } finally {
        await client.query("DELETE FROM notification_outbox WHERE semantic_key='workspace-requeue'")
        await client.query('DELETE FROM members WHERE workspace_id=$1', [workspaceB])
        await client.query('DELETE FROM guild_workspaces WHERE id=$1', [workspaceB])
      }
    })
  })

  it('does not requeue a same-member job reconfirmed after its scheduled time', async () => {
    const memberId = await member('requeue-late-reconfirm')
    await ready(memberId)
    const id = await withClient(async (client) => {
      await enqueueNotification(client, { kind: 'test', payload: {}, payloadVersion: 1, semanticKey: 'requeue-late-reconfirm', recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 60_000) })
      return (await client.query<{ readonly id: string }>("UPDATE notification_outbox SET state='blocked_unsupported_kind' WHERE semantic_key='requeue-late-reconfirm' RETURNING id")).rows[0]!.id
    })
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET generation=2,consent_at=now(),confirmed_at=NULL WHERE member_id=$1', [memberId]))
    expect(await withClient((client) => requeueBlockedNotification(client, 1, id, registry))).toBe(false)
  })
})
