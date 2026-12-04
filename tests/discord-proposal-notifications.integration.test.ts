import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { prepareOutboxActionBindings } from '../src/modules/discord/action-bindings.server.js'
import { enqueueNotification, reevaluateReadiness, runNotificationBatch, type NotificationHandler } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString }); const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function member(subject: string): Promise<string> {
  return withClient(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, subject, `${subject}@example.invalid`])
    const row = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name) VALUES ($1,$2,$3) RETURNING id', [userId, subject, subject])
    await client.query("INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())", [row.rows[0]!.id])
    return row.rows[0]!.id
  })
}

let deadline = new Date(Date.now() + 60_000)
const actionHandler: NotificationHandler = {
  kind: 'proposal-fixture', payloadVersion: 1,
  resolve: async ({ recipientKey }) => ({
    status: 'send', recipientMemberId: recipientKey.slice('member:'.length), content: 'proposal',
    actions: [
      { purpose: 'proposal.agree.v1', label: '동의', style: 1, normalizedPayload: JSON.stringify({ v: 1, eventId: 'event', proposalId: 'proposal', participationId: 'participation' }), expiresAt: deadline },
      { purpose: 'proposal.reject.v1', label: '거절', style: 4, normalizedPayload: JSON.stringify({ v: 1, eventId: 'event', proposalId: 'proposal', participationId: 'participation' }), expiresAt: deadline },
    ],
  }),
}
const registry = new Map([['proposal-fixture:1', actionHandler]])

async function enqueue(memberId: string, key: string): Promise<void> {
  await withClient((client) => enqueueNotification(client, { kind: 'proposal-fixture', payload: {}, payloadVersion: 1, semanticKey: key, recipientKey: `member:${memberId}`, recipientMemberId: memberId, deliveryGeneration: 1, scheduledAt: new Date(Date.now() - 1_000), expiresAt: new Date(Date.now() + 10 * 60_000) }))
}

async function bindings(outboxKey: string): Promise<readonly { readonly id: string; readonly purpose: string; readonly key: string; readonly payload: string; readonly expires: Date; readonly active: Date | null; readonly consumed: Date | null }[]> {
  return withClient(async (client) => (await client.query<{ readonly id: string; readonly purpose: string; readonly key: string; readonly payload: string; readonly expires: Date; readonly active: Date | null; readonly consumed: Date | null }>(`SELECT b.id,b.purpose,b.action_key AS key,b.normalized_payload AS payload,b.expires_at AS expires,b.activated_at AS active,b.consumed_at AS consumed
    FROM discord_interaction_action_bindings b JOIN notification_outbox n ON n.id=b.source_outbox_id WHERE n.semantic_key=$1 ORDER BY b.purpose`, [outboxKey])).rows)
}

async function outbox(key: string): Promise<{ readonly state: string; readonly failure: string | null; readonly lease: string | null }> {
  return withClient(async (client) => (await client.query<{ readonly state: string; readonly failure: string | null; readonly lease: string | null }>('SELECT state,failure_code AS failure,lease_token AS lease FROM notification_outbox WHERE semantic_key=$1', [key])).rows[0]!)
}

describe('proposal notification action delivery', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => {
    deadline = new Date(Date.now() + 60_000); process.env.DISCORD_BOT_TOKEN = 'fixture'
    await withClient((client) => client.query('TRUNCATE notification_outbox, notification_provider_controls, members, account, session, verification, "user" CASCADE').then(() => client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")))
  })
  afterAll(async () => { delete process.env.DISCORD_BOT_TOKEN; await withClient((client) => client.query('TRUNCATE notification_outbox, notification_provider_controls, members, account, session, verification, "user" CASCADE').then(() => undefined)) })

  it('keeps pending keys stable, refreshes only pending expiry, and activates atomically with numeric IDs', async () => {
    const memberId = await member('stable'); await enqueue(memberId, 'stable')
    await withClient((client) => reevaluateReadiness(client, registry))
    expect(await bindings('stable')).toEqual([])
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => ({ ok: false as const, failure: { code: 'server' as const } }) } }))
    const first = await bindings('stable'); expect(first).toHaveLength(2); expect(first.every((row) => row.active === null)).toBe(true)
    deadline = new Date(Date.now() + 120_000)
    await withClient((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()-interval '1 second'"))
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => ({ ok: false as const, failure: { code: 'server' as const } }) } }))
    const second = await bindings('stable'); expect(second.map((row) => row.key)).toEqual(first.map((row) => row.key)); expect(second.every((row) => row.expires.getTime() > first[0]!.expires.getTime())).toBe(true)
    await withClient((client) => client.query("UPDATE notification_outbox SET next_attempt_at=now()-interval '1 second'"))
    let components: unknown
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async (input) => { components = input.components; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
    expect(components).toEqual([{ type: 1, components: expect.arrayContaining([{ type: 2, style: 1, label: '동의', custom_id: first[0]!.key }]) }])
    const delivered = await bindings('stable'); expect(delivered.every((row) => row.active !== null)).toBe(true)
    const outbox = await withClient((client) => client.query<{ readonly id: string; readonly expires: Date }>('SELECT id,expires_at AS expires FROM notification_outbox WHERE semantic_key=$1', ['stable']))
    const beforeExpiry = delivered[0]!.expires
    await withClient((client) => prepareOutboxActionBindings(client, { outboxId: outbox.rows[0]!.id, memberId, deliveryGeneration: 1, outboxExpiresAt: outbox.rows[0]!.expires, actions: [{ purpose: 'proposal.agree.v1', label: '동의', style: 1, normalizedPayload: JSON.stringify({ v: 1, eventId: 'event', proposalId: 'proposal', participationId: 'participation' }), expiresAt: new Date(Date.now() + 9 * 60_000) }] }))
    expect((await bindings('stable'))[0]!.expires.getTime()).toBe(beforeExpiry.getTime())
  })

  it('fences in-flight delivery after consent changes and keeps it valid when only a diagnostic is cleared', async () => {
    for (const field of ['consent_at', 'confirmed_at'] as const) {
      const memberId = await member(`fenced-${field}`); const key = `fenced-${field}`; await enqueue(memberId, key)
      let entered!: () => void; const enteredProvider = new Promise<void>((resolve) => { entered = resolve })
      let release!: () => void; const releaseProvider = new Promise<void>((resolve) => { release = resolve })
      let sends = 0
      const running = withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; entered(); await releaseProvider; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
      await enteredProvider
      await withClient((client) => client.query(`UPDATE discord_delivery_preferences SET ${field}=NULL${field === 'consent_at' ? ',generation=2' : ''} WHERE member_id=$1`, [memberId]))
      release(); await running
      expect(sends).toBe(1)
      const revoked = field === 'consent_at'
      expect((await bindings(key)).every(row => (row.active === null) === revoked)).toBe(true)
      expect(await outbox(key)).toMatchObject(revoked ? { state: 'retry_wait', failure: 'completion_fenced' } : { state: 'delivered' })
    }
  })

  it('keeps bindings pending when Discord returns malformed success IDs', async () => {
    const memberId = await member('malformed'); await enqueue(memberId, 'malformed'); let sends = 0
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: 'bad', messageId: 'also-bad' } } } }))
    expect(sends).toBe(1); expect((await bindings('malformed')).every((row) => row.active === null)).toBe(true)
    expect(await outbox('malformed')).toMatchObject({ state: 'retry_wait', failure: 'completion_fenced' })
  })

  it('does not activate an in-flight delivery after the current proposal deadline expires', async () => {
    const memberId = await member('deadline'); await enqueue(memberId, 'deadline')
    let entered!: () => void; const enteredProvider = new Promise<void>((resolve) => { entered = resolve })
    let release!: () => void; const releaseProvider = new Promise<void>((resolve) => { release = resolve })
    const running = withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { entered(); await releaseProvider; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
    await enteredProvider; deadline = new Date(Date.now() - 1_000); release(); await running
    expect((await bindings('deadline')).every((row) => row.active === null)).toBe(true)
    expect(await outbox('deadline')).toMatchObject({ state: 'retry_wait', failure: 'completion_fenced' })
  })

  it('rolls activation back when an outbox sibling is consumed while the provider is in flight', async () => {
    const memberId = await member('partial'); await enqueue(memberId, 'partial')
    let entered!: () => void; const enteredProvider = new Promise<void>((resolve) => { entered = resolve })
    let release!: () => void; const releaseProvider = new Promise<void>((resolve) => { release = resolve })
    const running = withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { entered(); await releaseProvider; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
    await enteredProvider
    const rows = await bindings('partial'); expect(rows).toHaveLength(2)
    await withClient((client) => client.query('UPDATE discord_interaction_action_bindings SET consumed_at=clock_timestamp() WHERE id=$1', [rows[0]!.id]))
    release(); await running
    expect((await bindings('partial')).every((row) => row.active === null)).toBe(true)
    expect(await outbox('partial')).toMatchObject({ state: 'retry_wait', failure: 'completion_fenced' })
  })

  it('rolls activation back when final outbox completion affects no rows', async () => {
    const memberId = await member('zero-row'); await enqueue(memberId, 'zero-row')
    const nonces: string[] = []
    const transport = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async (input: { readonly nonce: string }) => { nonces.push(input.nonce); return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } }
    await withClient((client) => client.query(`CREATE FUNCTION block_proposal_delivery() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.state='delivered' THEN RETURN NULL; END IF; RETURN NEW; END $$; CREATE TRIGGER block_proposal_delivery BEFORE UPDATE ON notification_outbox FOR EACH ROW EXECUTE FUNCTION block_proposal_delivery()`))
    try {
      await withClient((client) => runNotificationBatch({ client, registry, discord: transport }))
      expect((await bindings('zero-row')).every((row) => row.active === null)).toBe(true)
      expect(await outbox('zero-row')).toMatchObject({ state: 'retry_wait', failure: 'completion_fenced' })
    } finally { await withClient((client) => client.query('DROP TRIGGER IF EXISTS block_proposal_delivery ON notification_outbox; DROP FUNCTION IF EXISTS block_proposal_delivery()')) }
    const pendingKeys = (await bindings('zero-row')).map((row) => row.key)
    await withClient((client) => runNotificationBatch({ client, registry, discord: transport }))
    expect(nonces).toHaveLength(2); expect(nonces[1]).toBe(nonces[0])
    expect((await bindings('zero-row')).map((row) => row.key)).toEqual(pendingKeys)
    expect((await bindings('zero-row')).every((row) => row.active !== null)).toBe(true)
    expect(await outbox('zero-row')).toMatchObject({ state: 'delivered' })
  })

  it('fences a replaced lease without activating bindings', async () => {
    const memberId = await member('lease'); await enqueue(memberId, 'lease')
    let entered!: () => void; const enteredProvider = new Promise<void>((resolve) => { entered = resolve })
    let release!: () => void; const releaseProvider = new Promise<void>((resolve) => { release = resolve })
    const running = withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { entered(); await releaseProvider; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
    await enteredProvider; await withClient((client) => client.query("UPDATE notification_outbox SET lease_token=gen_random_uuid(),lease_expires_at=clock_timestamp()+interval '1 minute' WHERE semantic_key='lease'")); release(); await running
    expect((await bindings('lease')).every((row) => row.active === null)).toBe(true)
    expect(await outbox('lease')).toMatchObject({ state: 'leased' })
  })

  it('keeps action keys and nonce stable across an HTTP failure retry', async () => {
    const memberId = await member('crash'); await enqueue(memberId, 'crash'); const nonces: string[] = []
    const first = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async (input: { readonly nonce: string }) => { nonces.push(input.nonce); return { ok: false as const, failure: { code: 'server' as const } } } }
    await withClient((client) => runNotificationBatch({ client, registry, discord: first })); const actionKeys = (await bindings('crash')).map((row) => row.key)
    await withClient((client) => client.query("UPDATE notification_outbox SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE semantic_key='crash'"))
    const second = { sendTestMessage: async () => ({ ok: true as const }), sendMessage: async (input: { readonly nonce: string }) => { nonces.push(input.nonce); return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } }
    await withClient((client) => runNotificationBatch({ client, registry, discord: second }))
    expect(nonces).toHaveLength(2); expect(nonces[1]).toBe(nonces[0]); expect((await bindings('crash')).map((row) => row.key)).toEqual(actionKeys)
  })

  it('cancels a retry whose persisted binding actor no longer matches the target', async () => {
    const memberId = await member('actor'); const other = await member('other'); await enqueue(memberId, 'actor')
    await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => ({ ok: false as const, failure: { code: 'server' as const } }) } }))
    await withClient((client) => client.query("UPDATE discord_interaction_action_bindings SET member_id=$1 WHERE source_outbox_id=(SELECT id FROM notification_outbox WHERE semantic_key='actor')", [other]))
    await withClient((client) => client.query("UPDATE notification_outbox SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE semantic_key='actor'"))
    let sends = 0; await withClient((client) => runNotificationBatch({ client, registry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async () => { sends += 1; return { ok: true as const, channelId: '123456789012345678', messageId: '123456789012345679' } } } }))
    expect(sends).toBe(0); expect(await outbox('actor')).toMatchObject({ state: 'cancelled', failure: 'invalid_actions' })
  })
})
