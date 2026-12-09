import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { observeWeb } from '../infra/runtime/request-log.js'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { createInteractionWebhook, handleDiscordInteraction, runDiscordInteractionBatch, type InteractionRegistry } from '../src/modules/discord/interactions.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const configuration: GuildFixtureConfiguration = {
  applicationId: 'resilience-application',
  publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
  guildId: 'resilience-guild',
  commandChannelId: 'resilience-channel',
  encryptionKey: randomBytes(32).toString('base64'),
}
const allowedCommands = new Set(['fixture'])
const discordEpochMilliseconds = 1_420_070_400_000
let sequence = 0n

function interactionId(at = Date.now()): string {
  sequence = (sequence + 1n) & ((1n << 22n) - 1n)
  return ((BigInt(at - discordEpochMilliseconds) << 22n) | sequence).toString()
}

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function seedMember(subject = 'resilience-user'): Promise<string> {
  return withClient(async (client) => {
    const userId = `resilience-user-${subject}`
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, subject, `${subject}@fixture.invalid`])
    return (await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, subject, subject])).rows[0]!.id
  })
}

function signedRequest(body: object, raw = JSON.stringify(body), timestamp = String(Math.floor(Date.now() / 1000))): Request {
  const signature = sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex')
  return new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature } })
}

function command(id: string, subject = 'resilience-user', options: unknown = { value: 'one' }): object {
  return { id, application_id: configuration.applicationId, token: `token-${id}`, type: 2, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: 'fixture', options } }
}

function component(id: string, subject: string, customId: string, messageId: string): object {
  return { id, application_id: configuration.applicationId, token: `token-${id}`, type: 3, channel_id: 'fixture-dm-channel', user: { id: subject }, message: { id: messageId }, data: { custom_id: customId } }
}

function autocomplete(id: string, subject: string): object {
  return { id, application_id: configuration.applicationId, token: `token-${id}`, type: 4, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: 'fixture', options: [{ name: 'query', type: 3, value: 'game', focused: true }] } }
}

async function receiveCommand(id: string, subject?: string): Promise<Response> {
  return handleDiscordInteraction({ request: signedRequest(command(id, subject)), configuration, allowedCommands })
}

async function seedBinding(memberId: string, actionKey: string, messageId: string, purpose: string | null = 'fixture'): Promise<void> {
  await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,'{\"v\":1,\"purpose\":\"untrusted\"}',$3,$4,'dm_component','fixture-dm-channel',clock_timestamp(),clock_timestamp()+interval '1 hour')", [memberId, actionKey, messageId, purpose]))
}

beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); return bindTestDiscordWorkspace(configuration) })
beforeEach(() => withClient((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, members, account, session, verification, "user" CASCADE').then(() => undefined)))
afterAll(() => withClient((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, members, account, session, verification, "user" CASCADE').then(() => undefined)))

describe('Discord interaction resilience', () => {
  it('keeps signed Discord refusal causes internal and separate from conflicts and signup guidance', async () => {
    const actor = 'private-canary'
    const owner = await seedMember(actor)
    await seedBinding(owner, 'fixture-button', 'fixture-message')
    const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    try {
      async function invoke(body: object, status: number, cause?: string) {
        log.mockClear()
        const reply = await observeWeb({ rawPath: '/api/discord/interactions' }, async () => {
          const response = await handleDiscordInteraction({ request: signedRequest(body), configuration, allowedCommands })
          return { statusCode: response.status, body: await response.text() }
        })
        expect(reply.statusCode).toBe(status)
        if (status === 403) expect(reply.body).toBe('')
        expect(log).toHaveBeenCalledTimes(cause ? 1 : 0)
        if (cause) {
          const line = String(log.mock.calls[0]![0])
          expect(line).not.toContain(actor)
          expect(JSON.parse(line)).toMatchObject({ event: 'api_error', cause, status, category: status === 403 ? 'rejection' : 'client' })
        }
      }
      await invoke(autocomplete(interactionId(), 'unknown'), 403, 'discord_autocomplete_member')
      await invoke({ ...autocomplete(interactionId(), actor), channel_id: 'other' }, 403, 'discord_autocomplete_scope')
      await invoke({ ...command(interactionId(), actor), channel_id: 'other' }, 403, 'discord_command_scope')
      await invoke(component(interactionId(), actor, 'missing', 'fixture-message'), 403, 'discord_dm_binding')
      await invoke(component(interactionId(), actor, 'fixture-button', 'fixture-message'), 403, 'discord_binding_purpose')
      await invoke(command('invalid', actor), 403, 'discord_interaction_time')
      await invoke(command(interactionId(), 'unknown'), 200)
      await invoke(autocomplete(interactionId(), actor), 200)
      const id = interactionId()
      await invoke(command(id, actor), 200)
      await invoke(command(id, actor, { value: 'changed' }), 409, 'client_response')
    } finally { log.mockRestore() }
  })

  it('acknowledges simultaneous exact deliveries once and stores one inbox row', async () => {
    await seedMember()
    const id = interactionId()
    const [first, second] = await Promise.all([receiveCommand(id), receiveCommand(id)])
    expect([first.status, second.status]).toEqual([200, 200])
    await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rowCount).toBe(1))
  })

  it('does not lease a later interaction when an earlier handler throws', async () => {
    await seedMember()
    const first = interactionId()
    const second = interactionId()
    expect((await receiveCommand(first, undefined)).status).toBe(200)
    expect((await handleDiscordInteraction({ request: signedRequest(command(second, undefined, { value: 'two' })), configuration, allowedCommands })).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET created_at=created_at-interval '10 seconds' WHERE interaction_id=$1", [first]))
    const registry: InteractionRegistry = new Map([['fixture', async (input) => {
      const payload = input.payload as { readonly value?: unknown }
      if (payload.value === 'one') throw new Error('handler disconnected')
      return { version: 1, content: 'second completed' }
    }]])
    await expect(withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, limit: 2 }))).rejects.toThrow('handler disconnected')
    await withClient(async (client) => {
      const rows = await client.query<{ readonly interactionId: string; readonly state: string; readonly attempts: number }>('SELECT interaction_id AS "interactionId",state,attempt_count AS attempts FROM discord_interaction_inbox ORDER BY created_at')
      expect(rows.rows).toEqual([
        { interactionId: first, state: 'leased', attempts: 1 },
        { interactionId: second, state: 'pending', attempts: 0 },
      ])
    })
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, limit: 1, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string }>('SELECT state FROM discord_interaction_inbox WHERE interaction_id=$1', [second])
      expect(row.rows[0]).toEqual({ state: 'completed' })
    })
  })

  it('returns read-only autocomplete choices only for an active configured actor', async () => {
    expect((await handleDiscordInteraction({ request: signedRequest(autocomplete(interactionId(), 'unknown-autocomplete')), configuration, allowedCommands })).status).toBe(403)
    const memberId = await seedMember('autocomplete-owner')
    const active = await handleDiscordInteraction({ request: signedRequest(autocomplete(interactionId(), 'autocomplete-owner')), configuration, allowedCommands })
    expect(active.status).toBe(200)
    await expect(active.json()).resolves.toEqual({ type: 8, data: { choices: [] } })
    await withClient((client) => client.query("UPDATE members SET status='inactive' WHERE id=$1", [memberId]))
    expect((await handleDiscordInteraction({ request: signedRequest(autocomplete(interactionId(), 'autocomplete-owner')), configuration, allowedCommands })).status).toBe(403)
    await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0))
  })

  it('rejects duplicate interaction IDs whose actor or source scope changes', async () => {
    await seedMember('first-actor')
    await seedMember('second-actor')
    const id = interactionId()
    expect((await handleDiscordInteraction({ request: signedRequest(command(id, 'first-actor')), configuration, allowedCommands })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: signedRequest(command(id, 'second-actor')), configuration, allowedCommands })).status).toBe(409)
    const differentChannel = { ...command(id, 'first-actor') as Record<string, unknown>, channel_id: 'other-channel' }
    expect((await handleDiscordInteraction({ request: signedRequest(differentChannel), configuration, allowedCommands })).status).toBe(409)
    const changedName = { ...command(id, 'first-actor') as Record<string, unknown>, data: { name: 'other-fixture', options: { value: 'one' } } }
    expect((await handleDiscordInteraction({ request: signedRequest(changedName), configuration, allowedCommands: new Set(['fixture', 'other-fixture']) })).status).toBe(409)
  })

  it('derives a fixed token expiry from a valid snowflake and rejects an invalid interaction id', async () => {
    await seedMember()
    const receivedAt = new Date()
    const createdAt = new Date(receivedAt.getTime() - 4 * 60_000)
    const id = interactionId(createdAt.getTime())
    expect((await handleDiscordInteraction({ request: signedRequest(command(id)), configuration, allowedCommands, now: receivedAt })).status).toBe(200)
    await withClient(async (client) => {
      const row = await client.query<{ readonly expiresAt: Date }>('SELECT token_expires_at AS "expiresAt" FROM discord_interaction_inbox WHERE interaction_id=$1', [id])
      expect(row.rows[0]!.expiresAt.getTime()).toBe(createdAt.getTime() + 15 * 60_000)
    })
    expect((await handleDiscordInteraction({ request: signedRequest(command('not-a-snowflake')), configuration, allowedCommands, now: receivedAt })).status).toBe(403)
  })

  it('does not execute a DM action after its accepted binding is consumed', async () => {
    const memberId = await seedMember('binding-owner')
    const id = interactionId()
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'fixture','dm_component','fixture-dm-channel',clock_timestamp(),clock_timestamp()+interval '1 hour')", [memberId, 'opaque-binding', '{"purpose":"fixture"}', 'message-one']))
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'binding-owner', 'opaque-binding', 'message-one')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_action_bindings SET consumed_at=clock_timestamp() WHERE action_key='opaque-binding'"))
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'unexpected' } }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry }))
    expect(calls).toBe(0)
    await withClient(async (client) => expect((await client.query<{ readonly failure: string }>('SELECT delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]!.failure).toBe('invalid_binding'))
  })

  it('does not execute a DM action when its source message no longer matches the binding', async () => {
    const memberId = await seedMember('message-owner')
    const id = interactionId()
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'fixture','dm_component','fixture-dm-channel',clock_timestamp(),clock_timestamp()+interval '1 hour')", [memberId, 'message-binding', '{"purpose":"fixture"}', 'message-one']))
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'message-owner', 'message-binding', 'message-one')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_action_bindings SET message_id='message-two' WHERE action_key='message-binding'"))
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'unexpected' } }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry }))
    expect(calls).toBe(0)
    await withClient(async (client) => expect((await client.query<{ readonly failure: string }>('SELECT delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]!.failure).toBe('invalid_binding'))
  })

  it('rejects a duplicate DM interaction whose source message changes', async () => {
    const memberId = await seedMember('duplicate-message-owner')
    const id = interactionId()
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'fixture','dm_component','fixture-dm-channel',clock_timestamp(),clock_timestamp()+interval '1 hour')", [memberId, 'duplicate-message-binding', '{"purpose":"fixture"}', 'message-one']))
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'duplicate-message-owner', 'duplicate-message-binding', 'message-one')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'duplicate-message-owner', 'duplicate-message-binding', 'message-two')), configuration })).status).toBe(409)
  })

  it('recovers a committed receipt after a simulated crash without rerunning business work', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET state='leased',receipt=$2,lease_expires_at=clock_timestamp()-interval '1 second',lease_token=gen_random_uuid(),delivery_state='pending' WHERE interaction_id=$1", [id, '{"version":1,"content":"committed"}']))
    let businessCalls = 0
    let deliveries = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { businessCalls += 1; return { version: 1, content: 'must not run' } }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async ({ content }) => { deliveries += 1; expect(content).toContain('committed'); return { ok: true, messageId: '123456789012345678' } } } }))
    expect(businessCalls).toBe(0)
    expect(deliveries).toBe(1)
    await withClient(async (client) => expect((await client.query<{ readonly state: string; readonly delivery: string }>('SELECT state,delivery_state AS delivery FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]).toEqual({ state: 'completed', delivery: 'delivered' }))
  })

  it('does not execute a command when its stored guild scope is no longer configured', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET guild_id='different-guild' WHERE interaction_id=$1", [id]))
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'unexpected' } }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry }))
    expect(calls).toBe(0)
    await withClient(async (client) => expect((await client.query<{ readonly failure: string }>('SELECT delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]!.failure).toBe('invalid_scope'))
  })

  it('rejects an oversized chunked request and cancels its source before signature or database work', async () => {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new Uint8Array(64 * 1024)); controller.enqueue(new Uint8Array([1])) },
      cancel() { cancelled = true },
    })
    const request = new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body, duplex: 'half' } as RequestInit & { readonly duplex: 'half' })
    const response = await handleDiscordInteraction({ request, configuration, allowedCommands })
    expect(response.status).toBe(413)
    expect(cancelled).toBe(true)
    await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0))
  })

  it('cancels a slow chunked request at the acknowledgement deadline without persisting an inbox row', async () => {
    let cancelled = false
    const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true } })
    const request = new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body, duplex: 'half' } as RequestInit & { readonly duplex: 'half' })
    const response = await handleDiscordInteraction({ request, configuration, allowedCommands, acknowledgementTimeoutMilliseconds: 10 })
    expect(response.status).toBe(503)
    expect(cancelled).toBe(true)
    await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0))
  })

  it('does not commit after a real database lock exhausts the acknowledgement budget', async () => {
    const memberId = await seedMember()
    const id = interactionId()
    const pool = new Pool({ connectionString })
    const lock = await pool.connect()
    try {
      await lock.query('BEGIN')
      await lock.query('SELECT id FROM members WHERE id=$1 FOR UPDATE', [memberId])
      const response = await handleDiscordInteraction({ request: signedRequest(command(id)), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: 20 })
      expect(response.status).toBe(503)
    } finally {
      await lock.query('ROLLBACK').catch(() => undefined)
      lock.release()
      await pool.end()
    }
    await withClient(async (other) => expect((await other.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rowCount).toBe(0))
  })

  it('aborts a hanging webhook before its lease and retries only this interaction delivery', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    let observedAbort = false
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'done' })]])
    const webhook = { editOriginal: async ({ signal }: { readonly signal?: AbortSignal }) => new Promise<{ readonly ok: boolean }>((resolve) => {
      signal?.addEventListener('abort', () => { observedAbort = true; resolve({ ok: false }) }, { once: true })
    }) }
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook, webhookTimeoutMilliseconds: 5 }))
    expect(observedAbort).toBe(true)
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string; readonly delivery: string; readonly failure: string }>('SELECT state,delivery_state AS delivery,delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [id])
      expect(row.rows[0]).toEqual({ state: 'retry', delivery: 'retry', failure: 'webhook_failed' })
    })
  })

  it('uses the interaction retry delay without changing bot notification provider controls', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'done' })]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: false, status: 429, retryAfterMilliseconds: 1_000 }) } }))
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string; readonly delivery: string; readonly wait: number }>("SELECT state,delivery_state AS delivery,EXTRACT(EPOCH FROM next_attempt_at-clock_timestamp())::integer AS wait FROM discord_interaction_inbox WHERE interaction_id=$1", [id])
      expect(row.rows[0]!.state).toBe('retry')
      expect(row.rows[0]!.delivery).toBe('retry')
      expect(row.rows[0]!.wait).toBeLessThanOrEqual(1)
      expect(row.rows[0]!.wait).toBeGreaterThanOrEqual(0)
      expect((await client.query("SELECT 1 FROM notification_provider_controls WHERE provider='discord' AND (credential_blocked_at IS NOT NULL OR global_rate_limited_until IS NOT NULL)")).rowCount).toBe(0)
    })
  })

  it('counts elapsed work toward the 300ms guard and skips waiting for older receipts', async () => {
    await seedMember()
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'private fixture' })]])
    await withClient(async client => {
      vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'assemble-worker')
      const output = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
      try {
        for (const elapsed of [120, 2_000]) {
          const id = interactionId()
          expect((await receiveCommand(id)).status).toBe(200)
          await client.query("UPDATE discord_interaction_inbox SET created_at=clock_timestamp()-$2*interval '1 millisecond' WHERE interaction_id=$1", [id, elapsed])
          const webhook = { editOriginal: async () => {
            const age = await client.query("SELECT clock_timestamp()-created_at >= interval '300 milliseconds' AS ready FROM discord_interaction_inbox WHERE interaction_id=$1", [id])
            expect(age.rows[0].ready).toBe(true)
            return { ok: true, status: 200, messageId: '123' }
          } }
          await runDiscordInteractionBatch({ client, configuration, registry, webhook })
          const log = JSON.parse(String(output.mock.calls.at(-1)?.[0]))
          expect(log).toEqual({ event: 'discord_interaction_delivery', source: 'guild_command',
            elapsed_ms: expect.any(Number), wait_ms: expect.any(Number), http_status: 200, early_404: false })
          expect(log.wait_ms).toBeLessThanOrEqual(Math.max(0, 300 - elapsed))
          expect(log.wait_ms).toBeGreaterThanOrEqual(0)
        }
      } finally {
        output.mockRestore()
        vi.unstubAllEnvs()
      }
    })
  })

  it('retries a fresh webhook 404 using the stored receipt without repeating the command', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    let effects = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { effects++; return { version: 1, content: 'done' } }]])
    await withClient(async client => {
      await runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: false, status: 404 }) } })
      const retry = await client.query("UPDATE discord_interaction_inbox SET next_attempt_at=now() WHERE interaction_id=$1 AND state='retry' AND encrypted_webhook_token IS NOT NULL RETURNING id", [id])
      expect(retry.rowCount).toBe(1)
      await runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123' }) } })
      expect((await client.query('SELECT delivery_state FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0].delivery_state).toBe('delivered')
      expect(effects).toBe(1)
    })
  })

  it.each([401, 404])('treats interaction webhook %i as terminal without changing bot notification controls', async (status) => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'done' })]])
    if (status === 404) await withClient(client => client.query("UPDATE discord_interaction_inbox SET created_at=now()-interval '20 seconds' WHERE interaction_id=$1", [id]))
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: false, status }) } }))
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string; readonly delivery: string; readonly failure: string; readonly token: string | null }>('SELECT state,delivery_state AS delivery,delivery_failure_code AS failure,encrypted_webhook_token AS token FROM discord_interaction_inbox WHERE interaction_id=$1', [id])
      expect(row.rows[0]).toEqual({ state: 'failed', delivery: 'failed', failure: 'webhook_unavailable', token: null })
      expect((await client.query("SELECT 1 FROM notification_provider_controls WHERE provider='discord' AND (credential_blocked_at IS NOT NULL OR global_rate_limited_until IS NOT NULL)")).rowCount).toBe(0)
    })
  })

  it.each([
    ['different encryption key', { ...configuration, encryptionKey: randomBytes(32).toString('base64') }],
    ['different application AAD', { ...configuration, applicationId: 'other-application' }],
  ])('clears ciphertext when %s cannot decrypt an already committed receipt', async (_name, deliveryConfiguration) => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'done' } }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration: deliveryConfiguration, registry }))
    expect(calls).toBe(1)
    await withClient(async (client) => {
      const row = await client.query<{ readonly state: string; readonly delivery: string; readonly failure: string; readonly token: string | null; readonly receipt: string }>('SELECT state,delivery_state AS delivery,delivery_failure_code AS failure,encrypted_webhook_token AS token,receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id])
      expect(row.rows[0]).toEqual({ state: 'failed', delivery: 'failed', failure: 'token_unavailable', token: null, receipt: '{"content":"done","version":1}' })
    })
  })

  it('fences an old webhook failure after a newer lease records delivery', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    let markWebhookStarted: (() => void) | undefined
    const webhookStarted = new Promise<void>((resolve) => { markWebhookStarted = resolve })
    let releaseWebhook: (() => void) | undefined
    const webhook = { editOriginal: async () => {
      markWebhookStarted!()
      return new Promise<{ readonly ok: boolean }>((resolve) => { releaseWebhook = () => resolve({ ok: false }) })
    } }
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'done' })]])
    const first = withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook }))
    await webhookStarted
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET state='completed',delivery_state='delivered',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE interaction_id=$1", [id]))
    releaseWebhook!()
    await first
    await withClient(async (client) => expect((await client.query<{ readonly state: string; readonly delivery: string }>('SELECT state,delivery_state AS delivery FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]).toEqual({ state: 'completed', delivery: 'delivered' }))
  })

  it('expires an undeliverable receipt without deleting its committed business result', async () => {
    await seedMember()
    const id = interactionId()
    expect((await receiveCommand(id)).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET receipt=$2,attempt_count=6,token_expires_at=clock_timestamp()-interval '1 second' WHERE interaction_id=$1", [id, '{"content":"committed"}']))
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map() }))
    await withClient(async (client) => {
      const row = await client.query<{ readonly receipt: string; readonly token: string | null; readonly delivery: string }>('SELECT receipt,encrypted_webhook_token AS token,delivery_state AS delivery FROM discord_interaction_inbox WHERE interaction_id=$1', [id])
      expect(row.rows[0]).toEqual({ receipt: '{"content":"committed"}', token: null, delivery: 'expired' })
    })
  })

  it('uses only the interaction webhook PATCH endpoint with mentions disabled', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: '123456789012345678' }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    try {
      const result = await createInteractionWebhook().editOriginal({ applicationId: 'application id', token: 'secret/token', content: 'result', receipt: { version: 1, content: 'result' } })
      expect(result).toEqual({ ok: true, status: 200, messageId: '123456789012345678' })
      expect(fetch).toHaveBeenCalledWith('https://discord.com/api/v10/webhooks/application%20id/secret%2Ftoken/messages/@original', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ content: 'result', allowed_mentions: { parse: [] } }) }))
    } finally { vi.unstubAllGlobals() }
  })

  it('uses the binding purpose, rejects legacy or unknown purpose, and preserves no inbox row', async () => {
    const memberId = await seedMember('purpose-owner')
    await seedBinding(memberId, 'purpose-ok', 'purpose-message')
    await seedBinding(memberId, 'purpose-null', 'null-message', null)
    await seedBinding(memberId, 'purpose-unknown', 'unknown-message', 'unknown.v1')
    await seedBinding(memberId, 'purpose-slash-name', 'slash-name-message', '약속')
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,guild_id,channel_id,activated_at,expires_at) VALUES ($1,'guild-scope','{}','guild-message','fixture','guild_component',$2,$3,clock_timestamp(),clock_timestamp()+interval '1 hour')", [memberId, configuration.guildId, configuration.commandChannelId]))
    const acceptedId = interactionId()
    expect((await handleDiscordInteraction({ request: signedRequest(component(acceptedId, 'purpose-owner', 'purpose-ok', 'purpose-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    await withClient(async (client) => expect((await client.query<{ readonly commandName: string }>('SELECT command_name AS "commandName" FROM discord_interaction_inbox WHERE interaction_id=$1', [acceptedId])).rows[0]!.commandName).toBe('fixture'))
    expect((await handleDiscordInteraction({ request: signedRequest(component(interactionId(), 'purpose-owner', 'purpose-null', 'null-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(403)
    expect((await handleDiscordInteraction({ request: signedRequest(component(interactionId(), 'purpose-owner', 'purpose-unknown', 'unknown-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(403)
    expect((await handleDiscordInteraction({ request: signedRequest(component(interactionId(), 'purpose-owner', 'purpose-slash-name', 'slash-name-message')), configuration, allowedCommands: new Set(['약속']) })).status).toBe(403)
    const wrongGuildComponent = { ...component(interactionId(), 'purpose-owner', 'guild-scope', 'guild-message') as Record<string, unknown>, guild_id: 'other-guild', channel_id: configuration.commandChannelId }
    expect((await handleDiscordInteraction({ request: signedRequest(wrongGuildComponent), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(403)
  })

  it('acknowledges exact duplicate after consumption but rejects a changed custom id and purpose mutation before worker dispatch', async () => {
    const memberId = await seedMember('purpose-duplicate')
    const id = interactionId()
    await seedBinding(memberId, 'purpose-duplicate', 'duplicate-purpose-message')
    const receive = () => handleDiscordInteraction({ request: signedRequest(component(id, 'purpose-duplicate', 'purpose-duplicate', 'duplicate-purpose-message')), configuration, componentPurposes: new Set(['fixture']) })
    expect((await receive()).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_action_bindings SET consumed_at=clock_timestamp(),purpose='other.v1' WHERE action_key='purpose-duplicate'"))
    expect((await receive()).status).toBe(200)
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'purpose-duplicate', 'changed-custom-id', 'duplicate-purpose-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(409)
    let calls = 0
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'unexpected' } }]]) }))
    expect(calls).toBe(0)
  })

  it('allows only one business execution for concurrent interactions sharing one binding and recovers its consumed receipt', async () => {
    const memberId = await seedMember('claim-owner')
    await seedBinding(memberId, 'claim-binding', 'claim-message')
    const first = interactionId(); const second = interactionId()
    for (const id of [first, second]) expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'claim-owner', 'claim-binding', 'claim-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'claimed' } }]])
    await Promise.all([withClient((client) => runDiscordInteractionBatch({ client, configuration, registry })), withClient((client) => runDiscordInteractionBatch({ client, configuration, registry }))])
    expect(calls).toBe(1)
    await withClient(async (client) => {
      const row = await client.query<{ readonly interactionId: string }>('SELECT interaction_id AS "interactionId" FROM discord_interaction_inbox WHERE interaction_id = ANY($1::text[]) AND receipt IS NOT NULL', [[first, second]])
      const current = row.rows[0]!.interactionId
      await client.query("UPDATE discord_interaction_inbox SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()-interval '1 second',delivery_state='pending' WHERE interaction_id=$1", [current])
    })
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    expect(calls).toBe(1)
  })

  it('fails closed for malformed receipts and retries a successful PATCH without a snowflake id', async () => {
    await seedMember('receipt-owner')
    const id = interactionId()
    expect((await receiveCommand(id, 'receipt-owner')).status).toBe(200)
    await withClient((client) => client.query("UPDATE discord_interaction_inbox SET receipt='{\"version\":1,\"content\":\"ok\",\"unexpected\":true}' WHERE interaction_id=$1", [id]))
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map() }))
    await withClient(async (client) => expect((await client.query<{ readonly failure: string }>('SELECT delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]!.failure).toBe('invalid_receipt'))
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    try { expect(await createInteractionWebhook().editOriginal({ applicationId: 'app', token: 'token', content: 'ok', receipt: { version: 1, content: 'ok' } })).toEqual({ ok: false, status: 200 }) } finally { vi.unstubAllGlobals() }
  })

  it('activates only pending bindings owned by the delivered inbox and fences a lost delivery lease', async () => {
    const memberId = await seedMember('activation-owner')
    const id = interactionId()
    expect((await receiveCommand(id, 'activation-owner')).status).toBe(200)
    let pendingId = ''
    const registry: InteractionRegistry = new Map([['fixture', async ({ client, interactionInboxId }) => {
      pendingId = (await client.query<{ readonly id: string }>("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,purpose,source_kind,channel_id,source_inbox_id,expires_at) VALUES ($1,'pending-action','{}','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp()+interval '15 minutes') RETURNING id", [memberId, interactionInboxId])).rows[0]!.id
      return { version: 1, content: 'pending', bindingTransition: { activateBindingIds: [pendingId], retireSource: false } }
    }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    await withClient(async (client) => expect((await client.query<{ readonly messageId: string | null; readonly activated: Date | null }>('SELECT message_id AS "messageId",activated_at AS activated FROM discord_interaction_action_bindings WHERE id=$1', [pendingId])).rows[0]).toMatchObject({ messageId: '123456789012345678' }))
  })

  it('rolls back a handler that tries to activate another inbox binding', async () => {
    const memberId = await seedMember('foreign-activation-owner')
    const id = interactionId()
    expect((await receiveCommand(id, 'foreign-activation-owner')).status).toBe(200)
    const foreign = await withClient(async (client) => (await client.query<{ readonly id: string }>("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,purpose,source_kind,channel_id,expires_at) VALUES ($1,'foreign-action','{}','fixture','dm_component','fixture-dm-channel',clock_timestamp()+interval '15 minutes') RETURNING id", [memberId])).rows[0]!.id)
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'bad', bindingTransition: { activateBindingIds: [foreign], retireSource: false } })]])
    await expect(withClient((client) => runDiscordInteractionBatch({ client, configuration, registry }))).rejects.toThrow('outside its inbox')
    await withClient(async (client) => expect((await client.query<{ readonly receipt: string | null }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rows[0]!.receipt).toBeNull())
  })

  it('retires every old-card binding after one successful page transition and rejects its queued sibling', async () => {
    const memberId = await seedMember('page-owner')
    const sourceInteraction = interactionId()
    expect((await receiveCommand(sourceInteraction, 'page-owner')).status).toBe(200)
    const sourceInboxId = await withClient(async (client) => {
      const row = await client.query<{ readonly id: string }>('SELECT id FROM discord_interaction_inbox WHERE interaction_id=$1', [sourceInteraction])
      await client.query("UPDATE discord_interaction_inbox SET state='completed',delivery_state='delivered',encrypted_webhook_token=NULL WHERE id=$1", [row.rows[0]!.id])
      return row.rows[0]!.id
    })
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,source_inbox_id,activated_at,expires_at) VALUES ($1,'page-a','{}','old-page','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp(),clock_timestamp()+interval '15 minutes'),($1,'page-b','{}','old-page','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp(),clock_timestamp()+interval '15 minutes')", [memberId, sourceInboxId]))
    const first = interactionId(); const second = interactionId()
    for (const [id, key] of [[first, 'page-a'], [second, 'page-b']] as const) expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'page-owner', key, 'old-page')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    let calls = 0; let pendingId = ''
    const registry: InteractionRegistry = new Map([['fixture', async ({ client, interactionInboxId }) => {
      calls += 1
      pendingId = (await client.query<{ readonly id: string }>("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,purpose,source_kind,channel_id,source_inbox_id,expires_at) VALUES ($1,'new-page','{}','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp()+interval '15 minutes') RETURNING id", [memberId, interactionInboxId])).rows[0]!.id
      return { version: 1, content: 'next', bindingTransition: { activateBindingIds: [pendingId], retireSource: true } }
    }]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    expect(calls).toBe(1)
    await withClient(async (client) => {
      expect((await client.query('SELECT 1 FROM discord_interaction_action_bindings WHERE source_inbox_id=$1 AND consumed_at IS NULL', [sourceInboxId])).rowCount).toBe(0)
      expect((await client.query<{ readonly messageId: string | null }>('SELECT message_id AS "messageId" FROM discord_interaction_action_bindings WHERE id=$1', [pendingId])).rows[0]!.messageId).toBe('123456789012345678')
      expect((await client.query<{ readonly failure: string }>('SELECT delivery_failure_code AS failure FROM discord_interaction_inbox WHERE interaction_id=$1', [second])).rows[0]!.failure).toBe('invalid_binding')
    })
  })

  it('keeps sibling old-card bindings active after an expected failure receipt', async () => {
    const memberId = await seedMember('failure-page-owner')
    const sourceInteraction = interactionId()
    expect((await receiveCommand(sourceInteraction, 'failure-page-owner')).status).toBe(200)
    const sourceInboxId = await withClient(async (client) => {
      const row = await client.query<{ readonly id: string }>('SELECT id FROM discord_interaction_inbox WHERE interaction_id=$1', [sourceInteraction])
      await client.query("UPDATE discord_interaction_inbox SET state='completed',delivery_state='delivered',encrypted_webhook_token=NULL WHERE id=$1", [row.rows[0]!.id])
      return row.rows[0]!.id
    })
    await withClient((client) => client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,source_inbox_id,activated_at,expires_at) VALUES ($1,'failure-a','{}','old-failure','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp(),clock_timestamp()+interval '15 minutes'),($1,'failure-b','{}','old-failure','fixture','dm_component','fixture-dm-channel',$2,clock_timestamp(),clock_timestamp()+interval '15 minutes')", [memberId, sourceInboxId]))
    const id = interactionId()
    expect((await handleDiscordInteraction({ request: signedRequest(component(id, 'failure-page-owner', 'failure-a', 'old-failure')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    const registry: InteractionRegistry = new Map([['fixture', async () => ({ version: 1, content: 'failed', bindingTransition: { activateBindingIds: [], retireSource: false } })]])
    await withClient((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '223456789012345678' }) } }))
    await withClient(async (client) => {
      expect((await client.query('SELECT 1 FROM discord_interaction_action_bindings WHERE action_key=$1 AND consumed_at IS NOT NULL', ['failure-a'])).rowCount).toBe(1)
      expect((await client.query('SELECT 1 FROM discord_interaction_action_bindings WHERE action_key=$1 AND consumed_at IS NULL', ['failure-b'])).rowCount).toBe(1)
    })
  })
})
