import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { handleDiscordInteraction, runDiscordInteractionBatch, type InteractionRegistry } from '../src/modules/discord/interactions.server.js'
import { createEvent } from '../src/modules/events/service.js'
import { productionInteractionCommands } from '../src/modules/discord/commands/production.server.js'
import { processDueWork } from '../src/worker/lambda.js'
import { Route } from '../src/routes/api/discord/interactions.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const configuration: GuildFixtureConfiguration = {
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

async function proposalOutbox(client: PoolClient, memberId: string, key: string): Promise<string> {
  const row = await client.query<{ readonly id: string }>(`INSERT INTO notification_outbox (kind,payload_version,payload,semantic_key,recipient_key,resolved_recipient_member_id,resolved_delivery_generation,scheduled_at,next_attempt_at,expires_at)
    VALUES ('proposal-fixture',1,'{}',$1,$2,$3,1,now(),now(),now()+interval '1 hour') RETURNING id`, [key, `member:${memberId}`, memberId])
  return row.rows[0]!.id
}

async function proposalBinding(input: { readonly actorId: string; readonly key: string; readonly actionKey: string; readonly messageId: string; readonly expired?: boolean }): Promise<void> {
  await db(async (client) => {
    const outboxId = await proposalOutbox(client, input.actorId, input.key)
    await client.query(`INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,source_outbox_id,activated_at,expires_at)
      VALUES ($1,$2,'{"v":1}',$3,'proposal.agree.v1','dm_component','fixture-dm-channel',$4,now(),CASE WHEN $5 THEN now()-interval '1 second' ELSE now()+interval '1 hour' END)`, [input.actorId, input.actionKey, input.messageId, outboxId, input.expired === true])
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
  return { id: fixtureId(id), application_id: configuration.applicationId, token: `secret-${id}`, type: 3, channel_id: 'fixture-dm-channel', user: { id: subject }, message: { id: messageId }, data: { custom_id: customId, values: ['untrusted'] } }
}

beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); await reset(); return bindTestDiscordWorkspace(configuration) })
beforeEach(reset)
afterAll(reset)

describe('Discord interaction ingress and worker', () => {
  it('recovers a committed slash command on the minute sweep and ignores a later duplicate wake', async () => {
    await member()
    for (let index = 0; index < 7; index++) {
      const body = { ...command('minute-recovery-' + index), data: { name: '약속', options: [{ name: '목록', type: 1 }] } }
      const response = await handleDiscordInteraction({ request: request(body), configuration, allowedCommands: productionInteractionCommands })
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ type: 5 })
    }
    const calls: string[] = []
    vi.stubEnv('DISCORD_APPLICATION_ID', configuration.applicationId)
    vi.stubEnv('DISCORD_PUBLIC_KEY', configuration.publicKey)
    vi.stubEnv('DISCORD_GUILD_ID', configuration.guildId)
    vi.stubEnv('DISCORD_COMMAND_CHANNEL_ID', configuration.commandChannelId)
    vi.stubEnv('DISCORD_INTERACTION_ENCRYPTION_KEY', configuration.encryptionKey)
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url))
      return Response.json({ id: '100000000000000001' })
    })
    try {
      await processDueWork(AbortSignal.timeout(10_000))
      await processDueWork(AbortSignal.timeout(10_000), 'wake')
      await processDueWork(AbortSignal.timeout(10_000), 'wake')
      expect(calls.filter(url => url.endsWith('/messages/@original'))).toHaveLength(7)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    }
  })

  it('verifies raw bytes before parsing and only accepts the configured active guild actor', async () => {
    await member()
    await expect(handleDiscordInteraction({ request: request(command('raw-reject'), { raw: '{', signature: true }), configuration, allowedCommands })).resolves.toMatchObject({ status: 400 })
    await expect(handleDiscordInteraction({ request: request(command('bad-signature'), { signature: false }), configuration, allowedCommands })).resolves.toMatchObject({ status: 401 })
    await expect(handleDiscordInteraction({ request: request(command('wrong-channel', 'discord-user', { value: 'one' }, { channelId: 'other-channel' })), configuration, allowedCommands })).resolves.toMatchObject({ status: 403 })
    const memberGuidance = await handleDiscordInteraction({ request: request(command('unknown-member', 'not-enrolled')), configuration, allowedCommands })
    expect(await memberGuidance.json()).toMatchObject({ type: 4, data: { flags: 64, content: expect.stringContaining('모집 방장이 보낸 내 계정 전용 링크') } })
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
    await db(async (client) => { await client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'fixture','dm_component','fixture-dm-channel',now(),now()+interval '1 hour')", [actor, 'opaque-action', '{"purpose":"bound"}', 'message-owner']) })
    expect((await handleDiscordInteraction({ request: request(component('dm-ok', 'dm-owner', 'opaque-action', 'message-owner')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(200)
    expect((await handleDiscordInteraction({ request: request(component('dm-other', 'dm-other', 'opaque-action', 'message-owner')), configuration })).status).toBe(403)
    expect((await handleDiscordInteraction({ request: request(component('dm-message', 'dm-owner', 'opaque-action', 'wrong-message')), configuration })).status).toBe(403)
    await db(async (client) => expect((await client.query<{ readonly payload: string }>('SELECT normalized_payload AS payload FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('dm-ok')])).rows[0]!.payload).toBe('{"purpose":"bound"}'))
  })

  it('does not admit ownerless or guild-sourced proposal status actions through the DM status policy', async () => {
    const actor = await member('proposal-ownerless')
    await db(async (client) => {
      await client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'proposal.agree.v1','dm_component','fixture-dm-channel',now(),now()-interval '1 second')", [actor, 'ownerless-proposal', '{"v":1}', 'proposal-message'])
      await client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,guild_id,channel_id,activated_at,expires_at) VALUES ($1,$2,$3,$4,'proposal.agree.v1','guild_component',$5,$6,now(),now()-interval '1 second')", [actor, 'guild-proposal', '{"v":1}', 'guild-message', configuration.guildId, configuration.commandChannelId])
    })
    const policy = new Set(['proposal.agree.v1'])
    expect((await handleDiscordInteraction({ request: request(component('ownerless-proposal', 'proposal-ownerless', 'ownerless-proposal', 'proposal-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(403)
    expect((await handleDiscordInteraction({ request: request(component('guild-proposal', 'proposal-ownerless', 'guild-proposal', 'guild-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(403)
  })

  it('persists a status admission and never upgrades it to an action after the binding becomes live', async () => {
    const actor = await member('status-persisted')
    await proposalBinding({ actorId: actor, key: 'status-persisted', actionKey: 'status-persisted-action', messageId: 'status-persisted-message', expired: true })
    const policy = new Set(['proposal.agree.v1'])
    expect((await handleDiscordInteraction({ request: request(component('status-persisted', 'status-persisted', 'status-persisted-action', 'status-persisted-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(200)
    await db((client) => client.query("UPDATE discord_interaction_action_bindings SET expires_at=now()+interval '1 hour' WHERE action_key='status-persisted-action'"))
    let actions = 0; let statuses = 0
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map([['proposal.agree.v1', async () => { actions += 1; return { version: 1 as const, content: 'action' } }]]), statusRegistry: new Map([['proposal.agree.v1', async () => { statuses += 1; return { version: 1 as const, content: 'status' } }]]), webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    expect({ actions, statuses }).toEqual({ actions: 0, statuses: 1 })
    await db(async (client) => expect((await client.query<{ readonly mode: string }>('SELECT component_mode AS mode FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('status-persisted')])).rows).toEqual([{ mode: 'status' }]))
  })

  it('downgrades an admitted action to status when the binding is consumed before the worker runs', async () => {
    const actor = await member('action-downgrade')
    await proposalBinding({ actorId: actor, key: 'action-downgrade', actionKey: 'action-downgrade-action', messageId: 'action-downgrade-message' })
    const policy = new Set(['proposal.agree.v1'])
    expect((await handleDiscordInteraction({ request: request(component('action-downgrade', 'action-downgrade', 'action-downgrade-action', 'action-downgrade-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(200)
    await db((client) => client.query("UPDATE discord_interaction_action_bindings SET consumed_at=now() WHERE action_key='action-downgrade-action'"))
    let actions = 0; let statuses = 0
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map([['proposal.agree.v1', async () => { actions += 1; return { version: 1 as const, content: 'action' } }]]), statusRegistry: new Map([['proposal.agree.v1', async () => { statuses += 1; return { version: 1 as const, content: 'status' } }]]), webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))
    expect({ actions, statuses }).toEqual({ actions: 0, statuses: 1 })
  })

  it('keeps D02-style expired component bindings strict without an explicit status policy', async () => {
    const actor = await member('strict-component')
    await db(async (client) => { await client.query("INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,channel_id,activated_at,expires_at) VALUES ($1,'strict-action','{}','strict-message','fixture','dm_component','fixture-dm-channel',now(),now()-interval '1 second')", [actor]) })
    expect((await handleDiscordInteraction({ request: request(component('strict-component', 'strict-component', 'strict-action', 'strict-message')), configuration, componentPurposes: new Set(['fixture']) })).status).toBe(403)
  })

  it('rejects a mutating receipt from a status handler and rolls its transaction back', async () => {
    const actor = await member('status-mutating')
    await proposalBinding({ actorId: actor, key: 'status-mutating', actionKey: 'status-mutating-action', messageId: 'status-mutating-message', expired: true })
    const policy = new Set(['proposal.agree.v1'])
    expect((await handleDiscordInteraction({ request: request(component('status-mutating', 'status-mutating', 'status-mutating-action', 'status-mutating-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(200)
    const statusRegistry = new Map([['proposal.agree.v1', async ({ client }: { readonly client: PoolClient }) => { await client.query("INSERT INTO event_commands (actor_member_id,command_id,kind,normalized_payload,result) VALUES ($1,'status-mutating','fixture','{}','{}')", [actor]); return { version: 1 as const, content: 'bad', bindingTransition: { activateBindingIds: [], retireSource: false } } }]])
    await expect(db((client) => runDiscordInteractionBatch({ client, configuration, statusRegistry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))).rejects.toThrow('Status receipt cannot mutate bindings.')
    await db(async (client) => {
      expect((await client.query("SELECT 1 FROM event_commands WHERE command_id='status-mutating'")).rowCount).toBe(0)
      expect((await client.query('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('status-mutating')])).rows[0]!.receipt).toBeNull()
    })
  })

  it('isolates a failed source-message cleanup after retiring all outbox siblings', async () => {
    const actor = await member('cleanup-failure')
    await proposalBinding({ actorId: actor, key: 'cleanup-failure', actionKey: 'cleanup-failure-action', messageId: 'cleanup-failure-message' })
    await db(async (client) => { await client.query(`INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,source_outbox_id,activated_at,expires_at)
      SELECT member_id,'cleanup-failure-sibling',normalized_payload,message_id,'proposal.reject.v1',source_kind,source_outbox_id,activated_at,expires_at FROM discord_interaction_action_bindings WHERE action_key='cleanup-failure-action'`) })
    const policy = new Set(['proposal.agree.v1', 'proposal.reject.v1'])
    expect((await handleDiscordInteraction({ request: request(component('cleanup-failure', 'cleanup-failure', 'cleanup-failure-action', 'cleanup-failure-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(200)
    await db((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map([['proposal.agree.v1', async () => ({ version: 1 as const, content: 'done', bindingTransition: { activateBindingIds: [], retireSource: true } })]]), webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) }, sourceMessageUpdater: { clearMessageComponents: async () => { throw new Error('cosmetic failure') } } }))
    await db(async (client) => {
      expect((await client.query<{ readonly state: string; readonly receipt: string }>('SELECT state,receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [fixtureId('cleanup-failure')])).rows[0]).toMatchObject({ state: 'completed' })
      expect((await client.query("SELECT 1 FROM discord_interaction_action_bindings WHERE action_key IN ('cleanup-failure-action','cleanup-failure-sibling') AND consumed_at IS NULL")).rowCount).toBe(0)
    })
  })

  it('rolls back source retirement when final interaction completion loses its row', async () => {
    const actor = await member('completion-fence')
    await proposalBinding({ actorId: actor, key: 'completion-fence', actionKey: 'completion-fence-action', messageId: 'completion-fence-message' })
    await db(async (client) => { await client.query(`INSERT INTO discord_interaction_action_bindings (member_id,action_key,normalized_payload,message_id,purpose,source_kind,source_outbox_id,activated_at,expires_at)
      SELECT member_id,'completion-fence-sibling',normalized_payload,message_id,'proposal.reject.v1',source_kind,source_outbox_id,activated_at,expires_at FROM discord_interaction_action_bindings WHERE action_key='completion-fence-action'`)
      await client.query("CREATE FUNCTION block_interaction_completion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.state='completed' THEN RETURN NULL; END IF; RETURN NEW; END $$; CREATE TRIGGER block_interaction_completion BEFORE UPDATE ON discord_interaction_inbox FOR EACH ROW EXECUTE FUNCTION block_interaction_completion()") })
    try {
      const policy = new Set(['proposal.agree.v1', 'proposal.reject.v1'])
      expect((await handleDiscordInteraction({ request: request(component('completion-fence', 'completion-fence', 'completion-fence-action', 'completion-fence-message')), configuration, componentPurposes: policy, statusComponentPurposes: policy })).status).toBe(200)
      await expect(db((client) => runDiscordInteractionBatch({ client, configuration, registry: new Map([['proposal.agree.v1', async () => ({ version: 1 as const, content: 'done', bindingTransition: { activateBindingIds: [], retireSource: true } })]]), webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } }))).rejects.toThrow('Lost interaction lease.')
      await db(async (client) => {
        expect((await client.query("SELECT 1 FROM discord_interaction_action_bindings WHERE action_key='completion-fence-sibling' AND consumed_at IS NOT NULL")).rowCount).toBe(0)
        expect((await client.query("SELECT 1 FROM discord_interaction_action_bindings WHERE action_key='completion-fence-action' AND consumed_at IS NOT NULL")).rowCount).toBe(1)
      })
    } finally { await db((client) => client.query('DROP TRIGGER IF EXISTS block_interaction_completion ON discord_interaction_inbox; DROP FUNCTION IF EXISTS block_interaction_completion()')) }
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
      const result = await createEvent({ commandId, gameAppId: 98765, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 2, durationMinutes: 60 }, { actorMemberId, client })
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
