import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { handleDiscordInteraction } from '../src/modules/discord/interactions.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const configuration: GuildFixtureConfiguration = {
  applicationId: 'deadline-application',
  publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
  guildId: 'deadline-guild',
  commandChannelId: 'deadline-channel',
  encryptionKey: randomBytes(32).toString('base64'),
}
const allowedCommands = new Set(['fixture'])
const acknowledgementBudgetMilliseconds = 250
const schedulerToleranceMilliseconds = 100
const discordEpochMilliseconds = 1_420_070_400_000
let sequence = 0n

function interactionId(at = Date.now()): string {
  sequence = (sequence + 1n) & ((1n << 22n) - 1n)
  return ((BigInt(at - discordEpochMilliseconds) << 22n) | sequence).toString()
}

function wait(milliseconds: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, milliseconds)) }

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function seedMember(subject: string): Promise<string> {
  return withClient(async (client) => {
    const userId = `deadline-user-${subject}`
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, subject, `${subject}@fixture.invalid`])
    return (await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, subject, subject])).rows[0]!.id
  })
}

function command(id: string, subject: string): object {
  return { id, application_id: configuration.applicationId, token: `token-${id}`, type: 2, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: 'fixture', options: { value: 'one' } } }
}

function autocomplete(id: string, subject: string): object {
  return { id, application_id: configuration.applicationId, token: `token-${id}`, type: 4, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: 'fixture', options: [{ name: 'query', type: 3, value: 'game', focused: true }] } }
}

function signedRequest(body: object): Request {
  const raw = JSON.stringify(body)
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex')
  return new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature } })
}

function delayedSignedRequest(body: object, delayMilliseconds: number): Request {
  const raw = JSON.stringify(body)
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex')
  let timer: ReturnType<typeof setTimeout> | undefined
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      timer = setTimeout(() => {
        controller.enqueue(Buffer.from(raw))
        controller.close()
      }, delayMilliseconds)
    },
    cancel() { if (timer) clearTimeout(timer) },
  })
  return new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body: stream, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature }, duplex: 'half' } as RequestInit & { readonly duplex: 'half' })
}

function expectBeforeDeadline(elapsedMilliseconds: number): void {
  expect(elapsedMilliseconds).toBeLessThanOrEqual(acknowledgementBudgetMilliseconds + schedulerToleranceMilliseconds)
}

beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); return bindTestDiscordWorkspace(configuration) })
beforeEach(() => withClient((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, members, account, session, verification, "user" CASCADE').then(() => undefined)))
afterAll(() => withClient((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, members, account, session, verification, "user" CASCADE').then(() => undefined)))

describe('Discord interaction acknowledgement deadline', () => {
  it('commits an unlocked command within the same acknowledgement budget', async () => {
    await seedMember('control')
    const id = interactionId()
    const started = performance.now()
    const response = await handleDiscordInteraction({ request: signedRequest(command(id, 'control')), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: acknowledgementBudgetMilliseconds })
    expect(response.status).toBe(200)
    expectBeforeDeadline(performance.now() - started)
    await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rowCount).toBe(1))
  })

  it('bounds a slow signed body followed by a member-row lock and never commits after the lock is released', async () => {
    const memberId = await seedMember('slow-body')
    const id = interactionId()
    const pool = new Pool({ connectionString })
    const lock = await pool.connect()
    try {
      await lock.query('BEGIN')
      await lock.query('SELECT id FROM members WHERE id=$1 FOR UPDATE', [memberId])
      const started = performance.now()
      const response = await handleDiscordInteraction({ request: delayedSignedRequest(command(id, 'slow-body'), 130), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: acknowledgementBudgetMilliseconds })
      expect(response.status).toBe(503)
      expectBeforeDeadline(performance.now() - started)
      await lock.query('ROLLBACK')
      await wait(50)
      await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rowCount).toBe(0))
    } finally {
      await lock.query('ROLLBACK').catch(() => undefined)
      lock.release()
      await pool.end()
    }
  })

  it('uses one transaction-wide deadline across sequential member and inbox locks', async () => {
    const memberId = await seedMember('cumulative')
    const id = interactionId()
    expect((await handleDiscordInteraction({ request: signedRequest(command(id, 'cumulative')), configuration, allowedCommands })).status).toBe(200)
    const memberPool = new Pool({ connectionString })
    const inboxPool = new Pool({ connectionString })
    const memberLock = await memberPool.connect()
    const inboxLock = await inboxPool.connect()
    let memberReleased = false
    try {
      await memberLock.query('BEGIN')
      await memberLock.query('SELECT id FROM members WHERE id=$1 FOR UPDATE', [memberId])
      await inboxLock.query('BEGIN')
      await inboxLock.query('SELECT interaction_id FROM discord_interaction_inbox WHERE application_id=$1 AND interaction_id=$2 FOR UPDATE', [configuration.applicationId, id])
      const releaseMember = wait(125).then(async () => {
        await memberLock.query('ROLLBACK')
        memberReleased = true
      })
      const started = performance.now()
      const response = await handleDiscordInteraction({ request: signedRequest(command(id, 'cumulative')), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: acknowledgementBudgetMilliseconds })
      expect(response.status).toBe(503)
      expectBeforeDeadline(performance.now() - started)
      await releaseMember
      await inboxLock.query('ROLLBACK')
      await wait(50)
      await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE application_id=$1 AND interaction_id=$2', [configuration.applicationId, id])).rowCount).toBe(1))
    } finally {
      if (!memberReleased) await memberLock.query('ROLLBACK').catch(() => undefined)
      await inboxLock.query('ROLLBACK').catch(() => undefined)
      memberLock.release()
      inboxLock.release()
      await memberPool.end()
      await inboxPool.end()
    }
  })

  it('applies the deadline to autocomplete member lookup locks', async () => {
    const memberId = await seedMember('autocomplete-lock')
    const id = interactionId()
    const pool = new Pool({ connectionString })
    const lock = await pool.connect()
    try {
      await lock.query('BEGIN')
      await lock.query('SELECT id FROM members WHERE id=$1 FOR UPDATE', [memberId])
      const started = performance.now()
      const response = await handleDiscordInteraction({ request: signedRequest(autocomplete(id, 'autocomplete-lock')), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: acknowledgementBudgetMilliseconds })
      expect(await response.json()).toEqual({ type: 8, data: { choices: [] } })
      expectBeforeDeadline(performance.now() - started)
      await lock.query('ROLLBACK')
      await wait(50)
      await withClient(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox WHERE interaction_id=$1', [id])).rowCount).toBe(0))
    } finally {
      await lock.query('ROLLBACK').catch(() => undefined)
      lock.release()
      await pool.end()
    }
  })

  it('returns before the acknowledgement deadline when database connection fails', async () => {
    const originalDatabaseUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'postgresql://game_schedule:game_schedule_test@[::1]:1/game_schedule_test'
    try {
      const started = performance.now()
      const response = await handleDiscordInteraction({ request: signedRequest(command(interactionId(), 'connection-failure')), configuration, allowedCommands, acknowledgementTimeoutMilliseconds: acknowledgementBudgetMilliseconds })
      expect(response.status).toBe(503)
      expectBeforeDeadline(performance.now() - started)
    } finally {
      process.env.DATABASE_URL = originalDatabaseUrl
    }
  })
})
