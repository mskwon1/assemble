import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { handleDiscordInteraction, runDiscordInteractionBatch, type InteractionConfiguration, type InteractionRegistry } from '../src/modules/discord/interactions.server.js'
import { createEvent } from '../src/modules/events/service.js'
import { Route } from '../src/routes/api/discord/interactions.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const configuration: InteractionConfiguration = {
  applicationId: 'application-fixture', publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), guildId: 'guild-fixture', commandChannelId: 'channel-fixture', encryptionKey: randomBytes(32).toString('base64'),
}
const timestamp = String(Math.floor(Date.now() / 1000))
const allowedCommands = new Set(['fixture'])
const discordEpochMilliseconds = 1_420_070_400_000
function fixtureId(label: string): string {
  let hash = 0
  for (const character of label) hash = (hash * 31 + character.charCodeAt(0)) & 0x3fffff
  return ((BigInt(Number(timestamp) * 1000 - discordEpochMilliseconds) << 22n) | BigInt(hash)).toString()
}

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString }); const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await db(async (client) => { await client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, members, account, session, verification, "user" CASCADE') })
}

async function member(subject = 'discord-user'): Promise<string> {
  return db(async (client) => {
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [`user-${subject}`, subject, `${subject}@fixture.invalid`])
    return (await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [`user-${subject}`, subject, subject])).rows[0]!.id
  })
}

function request(body: unknown, options: { readonly raw?: string; readonly signature?: boolean } = {}): Request {
  const raw = options.raw ?? JSON.stringify(body)
  const signature = options.signature === false ? '00'.repeat(64) : sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex')
  return new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature } })
}

function command(id: string, subject = 'discord-user', options: unknown = { value: 'one' }, scope: { readonly guildId?: string; readonly channelId?: string } = {}): object {
  const interactionId = fixtureId(id)
  return { id: interactionId, application_id: configuration.applicationId, token: `secret-${id}`, type: 2, guild_id: scope.guildId ?? configuration.guildId, channel_id: scope.channelId ?? configuration.commandChannelId, member: { user: { id: subject } }, data: { name: 'fixture', options } }
}

function component(id: string, subject: string, customId: string, messageId: string): object {
  return { id: fixtureId(id), application_id: configuration.applicationId, token: `secret-${id}`, type: 3, user: { id: subject }, message: { id: messageId }, data: { custom_id: customId, values: ['untrusted'] } }
}

beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); await reset() })
beforeEach(reset)
afterAll(reset)

describe('Discord interaction ingress and worker', () => {
  it('verifies raw bytes before parsing and only accepts the configured active guild actor', async () => {
    await member()
    await expect(handleDiscordInteraction({ request: request(command('raw-reject'), { raw: '{', signature: true }), configuration, allowedCommands })).resolves.toMatchObject({ status: 400 })
    await expect(handleDiscordInteraction({ request: request(command('bad-signature'), { signature: false }), configuration, allowedCommands })).resolves.toMatchObject({ status: 401 })
    await expect(handleDiscordInteraction({ request: request(command('wrong-channel', 'discord-user', { value: 'one' }, { channelId: 'other-channel' })), configuration, allowedCommands })).resolves.toMatchObject({ status: 403 })
    await expect(handleDiscordInteraction({ request: request(command('unknown-member', 'not-enrolled')), configuration, allowedCommands })).resolves.toMatchObject({ status: 403 })
    const accepted = await handleDiscordInteraction({ request: request(command('accepted')), configuration, allowedCommands })
    expect(accepted.status).toBe(200)
    expect(await accepted.json()).toEqual({ type: 5, data: { flags: 64 } })
    await db(async (client) => {
      const row = await client.query<{ readonly encrypted: string; readonly token: string }>('SELECT encrypted_webhook_token AS encrypted,encrypted_webhook_token AS token FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('accepted')])
      expect(row.rows[0]!.encrypted).not.toContain('secret-accepted')
    })
  })

  it('returns PONG only after a valid raw signature and does not persist it', async () => {
    const pong = { id: 'ping-fixture', application_id: configuration.applicationId, token: 'ping-secret', type: 1 }
    const response = await handleDiscordInteraction({ request: request(pong), configuration })
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ type: 1 })
    await db(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0))
  })

  it('exercises the framework POST route with a signed PING', async () => {
    process.env.DISCORD_APPLICATION_ID = configuration.applicationId
    process.env.DISCORD_PUBLIC_KEY = configuration.publicKey
    process.env.DISCORD_GUILD_ID = configuration.guildId
    process.env.DISCORD_COMMAND_CHANNEL_ID = configuration.commandChannelId
    process.env.DISCORD_INTERACTION_ENCRYPTION_KEY = configuration.encryptionKey
    const handler = (Route.options.server!.handlers as { readonly POST: (input: { readonly request: Request }) => Promise<Response> }).POST
    const response = await handler({ request: request({ id: 'route-ping', application_id: configuration.applicationId, token: 'route-token', type: 1 }) } as never)
    expect(response.status).toBe(200); expect(await response.json()).toEqual({ type: 1 })
  })

  it('acknowledges exact duplicates but rejects altered content without another inbox row', async () => {
    await member()
    expect((await handleDiscordInteraction({ request: request(command('duplicate')), configuration, allowedCommands })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: request(command('duplicate')), configuration, allowedCommands })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: request(command('duplicate', 'discord-user', { value: 'changed' })), configuration, allowedCommands })).status).toBe(409)
    await db(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('duplicate')])).rowCount).toBe(1))
  })

  it('uses a recipient and message-bound DM payload instead of component client data', async () => {
    const actor = await member('dm-owner')
    await member('dm-other')
    await db(async (client) => { await client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,activated_at,expires_at) VALUES ($1,$2,$3,$4,'fixture','dm_component',now(),now()+interval '1 hour')", [actor, 'opaque-action', '{"purpose":"bound"}', 'message-owner']) })
    expect((await handleDiscordInteraction({ request: request(component('dm-ok', 'dm-owner', 'opaque-action', 'message-owner')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: request(component('dm-other', 'dm-other', 'opaque-action', 'message-owner')), configuration })).status).toBe(403)
    expect((await handleDiscordInteraction({ request: request(component('dm-message', 'dm-owner', 'opaque-action', 'wrong-message')), configuration })).status).toBe(403)
    await db(async (client) => expect((await client.query<{ readonly payload: string }>('SELECT normalized_payload AS payload FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('dm-ok')])).rows[0]!.payload).toBe('{"purpose":"bound"}'))
  })

  it('rolls back a timed-out acknowledgement without a late inbox commit', async () => {
    const actor = await member('locked')
    const pool = new Pool({ connectionString }); const lock = await pool.connect()
    try {
      await lock.query('BEGIN'); await lock.query('SELECT id FROM members WHERE id=$1 FOR UPDATE', [actor])
      const response = await handleDiscordInteraction({ request: request(command('lock-timeout', 'locked')), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: 20 })
      expect(response.status).toBe(503)
      await lock.query('ROLLBACK')
      await new Promise((resolve) => setTimeout(resolve, 30))
      await db(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', ['lock-timeout'])).rowCount).toBe(0))
    } finally { await lock.query('ROLLBACK').catch(() => undefined); lock.release(); await pool.end() }
  })

  it('runs an injected handler and receipt in one transaction, then retries delivery without rerunning it', async () => {
    const actor = await member()
    expect((await handleDiscordInteraction({ request: request(command('worker')), configuration, allowedCommands })).status).toBe(200)
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async ({ client, commandId }) => {
      calls += 1
      await client.query('INSERT INTO event_commands (actor_member_id,command_id,kind,normalized_payload,result) VALUES ($1,$2,$3,$4,$5)', [actor, commandId, 'fixture', '{}', '{}'])
      return { version: 1, content: 'done' }
    }]])
    let deliveries = 0
    const webhook = { editOriginal: async () => { deliveries += 1; return deliveries > 1 ? { ok: true, messageId: '123456789012345678' } : { ok: false } } }
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook }))
    expect(calls).toBe(1); expect(deliveries).toBe(1)
    await db(async (client) => { await client.query('UPDATE discord_interaction_inbox SET next_attempt_at=now() WHERE interaction_id=$1', [fixtureId('worker')]) })
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook }))
    expect(calls).toBe(1); expect(deliveries).toBe(2)
    await db(async (client) => {
      const inbox = await client.query<{ readonly state: string; readonly delivery: string; readonly token: string | null }>('SELECT state,delivery_state AS delivery,encrypted_webhook_token AS token FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('worker')])
      expect(inbox.rows).toEqual([{ state: 'completed', delivery: 'delivered', token: null }])
      expect((await client.query('SELECT 1 FROM event_commands WHERE command_id=$1', [`discord:application-fixture:${fixtureId('worker')}`])).rowCount).toBe(1)
    })
  })

  it('rolls back handler work when it fails and leaves no receipt', async () => {
    const actor = await member()
    expect((await handleDiscordInteraction({ request: request(command('rollback')), configuration, allowedCommands })).status).toBe(200)
    const registry: InteractionRegistry = new Map([['fixture', async ({ client, commandId }) => {
      await client.query('INSERT INTO event_commands (actor_member_id,command_id,kind,normalized_payload,result) VALUES ($1,$2,$3,$4,$5)', [actor, commandId, 'fixture', '{}', '{}'])
      throw new Error('fixture rollback')
    }]])
    await expect(db((client) => runDiscordInteractionBatch({ client, configuration, registry }))).rejects.toThrow('fixture rollback')
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM event_commands WHERE command_id=$1', ['discord:application-fixture:rollback'])).rowCount).toBe(0)
      expect((await client.query('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('rollback')])).rows[0]!.receipt).toBeNull()
    })
  })

  it('rolls back a caller-owned existing event command when the inbox fencing update loses its lease', async () => {
    const actor = await member()
    await db(async (client) => {
      await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [actor])
      await client.query("INSERT INTO steam_games (app_id,name) VALUES (98765,'Inbox transaction fixture') ON CONFLICT (app_id) DO NOTHING")
    })
    expect((await handleDiscordInteraction({ request: request(command('fenced')), configuration, allowedCommands })).status).toBe(200)
    const registry: InteractionRegistry = new Map([['fixture', async ({ client, actorMemberId, commandId }) => {
      const result = await createEvent({ commandId, gameAppId: 98765, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 2, durationMinutes: 60 }, { actorMemberId, client })
      await client.query('UPDATE discord_interaction_inbox SET lease_token=gen_random_uuid() WHERE interaction_id=$1', [fixtureId('fenced')])
      return { version: 1, content: result.eventId }
    }]])
    await expect(db((client) => runDiscordInteractionBatch({ client, configuration, registry }))).rejects.toThrow('Lost interaction lease.')
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0)
      expect((await client.query('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('fenced')])).rows[0]!.receipt).toBeNull()
    })
  })

  it('reclaims an expired lease once and does no business work after token expiry', async () => {
    await member()
    expect((await handleDiscordInteraction({ request: request(command('reclaim')), configuration, allowedCommands })).status).toBe(200)
    await db(async (client) => { await client.query("UPDATE discord_interaction_inbox SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=now()-interval '1 second' WHERE interaction_id=$1", [fixtureId('reclaim')]) })
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'reclaimed' } }]])
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    expect(calls).toBe(1)
    expect((await handleDiscordInteraction({ request: request(command('expired')), configuration, allowedCommands })).status).toBe(200)
    await db(async (client) => { await client.query("UPDATE discord_interaction_inbox SET token_expires_at=now()-interval '1 second' WHERE interaction_id=$1", [fixtureId('expired')]) })
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry }))
    expect(calls).toBe(1)
    await db(async (client) => expect((await client.query<{ readonly token: string | null }>('SELECT encrypted_webhook_token AS token FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('expired')])).rows[0]!.token).toBeNull())
  })

  it('lets concurrent workers claim the same interaction only once', async () => {
    await member()
    expect((await handleDiscordInteraction({ request: request(command('concurrent')), configuration, allowedCommands })).status).toBe(200)
    let calls = 0
    const registry: InteractionRegistry = new Map([['fixture', async () => { calls += 1; return { version: 1, content: 'once' } }]])
    await Promise.all([
      db((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } })),
      db((client) => runDiscordInteractionBatch({ client, configuration, registry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } })),
    ])
    expect(calls).toBe(1)
  })
})
