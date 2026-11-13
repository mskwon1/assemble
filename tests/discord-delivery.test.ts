import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { confirmDiscordTestMessage, getDiscordReadiness, requireDiscordReady, sendDiscordTestMessage, setDiscordConsent } from '../src/modules/identity/discord-delivery.js'
import { createDiscordClient } from '../src/modules/notifications/discord-client.js'
import { IdentityError } from '../src/modules/identity/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function query<T extends Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<readonly T[]> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return (await client.query<T>(sql, values)).rows
  } finally {
    await client.end()
  }
}

async function reset(): Promise<void> {
  await query('TRUNCATE enrollment_intents, invitations, members, account, session, verification, "user" CASCADE')
  await query("UPDATE notification_provider_controls SET global_rate_limited_until = NULL, credential_blocked_at = NULL, block_reason = NULL WHERE provider = 'discord'")
}

async function activeMember(subject: string): Promise<string> {
  const userId = randomUUID()
  await query('INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)', [userId, subject, `${subject}@discord.placeholder.invalid`])
  await query('INSERT INTO account (id, account_id, provider_id, user_id) VALUES ($1, $2, $3, $4)', [randomUUID(), subject, 'discord', userId])
  return (await query<{ readonly id: string }>('INSERT INTO members (auth_user_id, discord_subject, display_name) VALUES ($1, $2, $3) RETURNING id', [userId, subject, subject]))[0]!.id
}

describe('Discord delivery readiness', () => {
  beforeAll(async () => {
    await migrateDatabase({ purpose: 'test' })
  })
  beforeEach(reset)
  afterAll(reset)

  it('requires consent and a current owner confirmation, storing only a token hash', async () => {
    const memberId = await activeMember('delivery-subject')
    const otherMemberId = await activeMember('other-subject')
    expect(await getDiscordReadiness(memberId)).toEqual({ status: 'awaiting-consent' })
    await expect(requireDiscordReady(memberId)).rejects.toBeInstanceOf(IdentityError)

    await setDiscordConsent(memberId, true)
    await setDiscordConsent(memberId, true)
    expect((await query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id = $1', [memberId]))[0]?.generation).toBe(1)

    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    let confirmationUrl = ''
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'dm-channel' })
      confirmationUrl = JSON.parse(String(init?.body)).content.match(/https?:[^\s]+/)![0]
      return Response.json({ id: 'message' })
    })
    try {
      expect(await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })).toMatchObject({ status: 'awaiting-confirmation' })
    } finally {
      fetchSpy.mockRestore()
    }
    const token = new URL(confirmationUrl).searchParams.get('token')!
    const hashes = await query<{ readonly token_hash: string }>('SELECT token_hash FROM discord_delivery_challenges WHERE member_id = $1', [memberId])
    expect(hashes).toHaveLength(1)
    expect(hashes[0]!.token_hash).not.toBe(token)
    expect(hashes[0]!.token_hash).toHaveLength(64)
    await expect(confirmDiscordTestMessage({ memberId: otherMemberId, token })).rejects.toBeInstanceOf(IdentityError)
    expect(await confirmDiscordTestMessage({ memberId, token })).toMatchObject({ status: 'ready' })
    await expect(confirmDiscordTestMessage({ memberId, token })).rejects.toBeInstanceOf(IdentityError)
    await expect(requireDiscordReady(memberId)).resolves.toBeUndefined()

    await setDiscordConsent(memberId, false)
    await setDiscordConsent(memberId, true)
    expect((await query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id = $1', [memberId]))[0]?.generation).toBe(3)
    await expect(confirmDiscordTestMessage({ memberId, token })).rejects.toBeInstanceOf(IdentityError)

    let retryToken = ''
    const retryFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'dm-channel' })
      retryToken = new URL(JSON.parse(String(init?.body)).content.match(/https?:[^\s]+/)![0]).searchParams.get('token')!
      return Response.json({ id: 'message' })
    })
    try {
      await sendDiscordTestMessage({ memberId, confirmationUrl: (newToken) => `http://localhost:3000/notifications/confirm?token=${newToken}` })
    } finally {
      retryFetch.mockRestore()
    }
    await query("UPDATE discord_delivery_challenges SET expires_at = now() - interval '1 second' WHERE member_id = $1", [memberId])
    await expect(confirmDiscordTestMessage({ memberId, token: retryToken })).rejects.toBeInstanceOf(IdentityError)

    let raceToken = ''
    const raceFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'dm-channel' })
      raceToken = new URL(JSON.parse(String(init?.body)).content.match(/https?:[^\s]+/)![0]).searchParams.get('token')!
      return Response.json({ id: 'message' })
    })
    try {
      await sendDiscordTestMessage({ memberId, confirmationUrl: (newToken) => `http://localhost:3000/notifications/confirm?token=${newToken}` })
    } finally {
      raceFetch.mockRestore()
    }
    await Promise.allSettled([confirmDiscordTestMessage({ memberId, token: raceToken }), setDiscordConsent(memberId, false)])
    expect(await getDiscordReadiness(memberId)).toEqual({ status: 'awaiting-consent' })
    await expect(requireDiscordReady(memberId)).rejects.toBeInstanceOf(IdentityError)
  })

  it('returns a classified failure while a later successful retry remains unconfirmed', async () => {
    const memberId = await activeMember('failure-subject')
    await setDiscordConsent(memberId, true)
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const failedFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 50007 }, { status: 403 }))
    try {
      expect(await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })).toMatchObject({ status: 'delivery-failed', deliveryFailure: { code: 'dm-blocked' } })
    } finally {
      failedFetch.mockRestore()
    }
    const successfulFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ id: 'dm-channel' })).mockResolvedValueOnce(Response.json({ id: 'message' }))
    try {
      expect(await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })).toMatchObject({ status: 'awaiting-confirmation' })
    } finally {
      successfulFetch.mockRestore()
    }
  })

  it('persists a fractional Discord rate limit without shortening its wait', async () => {
    const memberId = await activeMember('fractional-rate-limit-subject')
    await setDiscordConsent(memberId, true)
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const failedFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ retry_after: 2.5, global: true }, { status: 429 }))
    try {
      expect(await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })).toMatchObject({
        status: 'delivery-failed',
        deliveryFailure: { code: 'rate-limited', retryAfterSeconds: 3 },
      })
    } finally {
      failedFetch.mockRestore()
    }
  })

  it('does not let a late delivery failure overwrite a newer consent generation', async () => {
    const memberId = await activeMember('stale-failure-subject')
    await setDiscordConsent(memberId, true)
    expect(await getDiscordReadiness(memberId)).toMatchObject({ status: 'awaiting-confirmation' })
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    let completeFetch: ((response: Response) => void) | undefined
    let markStarted: (() => void) | undefined
    const delayed = new Promise<Response>((resolve) => { completeFetch = resolve })
    const started = new Promise<void>((resolve) => { markStarted = resolve })
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      markStarted!()
      return delayed
    })
    try {
      const sending = sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })
      await started
      await setDiscordConsent(memberId, false)
      await setDiscordConsent(memberId, true)
      completeFetch!(Response.json({ code: 50007 }, { status: 403 }))
      await sending
    } finally {
      fetchSpy.mockRestore()
    }
    expect(await getDiscordReadiness(memberId)).toMatchObject({ status: 'awaiting-confirmation' })
  })

  it('supersedes an earlier test token in the same consent generation', async () => {
    const memberId = await activeMember('superseded-token-subject')
    await setDiscordConsent(memberId, true)
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const tokens: string[] = []
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'dm-channel' })
      tokens.push(new URL(JSON.parse(String(init?.body)).content.match(/https?:[^\s]+/)![0]).searchParams.get('token')!)
      return Response.json({ id: 'message' })
    })
    try {
      await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })
      await sendDiscordTestMessage({ memberId, confirmationUrl: (token) => `http://localhost:3000/notifications/confirm?token=${token}` })
    } finally {
      fetchSpy.mockRestore()
    }
    await expect(confirmDiscordTestMessage({ memberId, token: tokens[0]! })).rejects.toBeInstanceOf(IdentityError)
    expect(await confirmDiscordTestMessage({ memberId, token: tokens[1]! })).toMatchObject({ status: 'ready' })
  })
})

describe('Discord REST client', () => {
  it('classifies rate limits and disables mentions', async () => {
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: 'dm-channel' }))
      .mockResolvedValueOnce(Response.json({ retry_after: 2.5, global: true }, { status: 429 }))
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const result = await createDiscordClient(fetchImplementation).sendTestMessage({ recipientId: 'subject', confirmationUrl: 'http://localhost/confirm?token=private' })
    expect(result).toEqual({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 2.5, global: true } })
    expect(JSON.parse(String(fetchImplementation.mock.calls[1]?.[1]?.body))).toMatchObject({ allowed_mentions: { parse: [] } })
  })

  it.each([
    [401, {}, 'unauthorized'],
    [403, {}, 'forbidden'],
    [403, { code: 50007 }, 'dm-blocked'],
    [500, {}, 'server'],
  ] as const)('classifies Discord status %i as %s', async (status, payload, expectedCode) => {
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const result = await createDiscordClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json(payload, { status }))).sendTestMessage({ recipientId: 'subject', confirmationUrl: 'http://localhost/confirm?token=private' })
    expect(result).toEqual({ ok: false, failure: { code: expectedCode } })
  })

  it('classifies missing credentials, network errors, and aborts', async () => {
    delete process.env.DISCORD_BOT_TOKEN
    await expect(createDiscordClient().sendTestMessage({ recipientId: 'subject', confirmationUrl: 'http://localhost/confirm?token=private' })).resolves.toEqual({ ok: false, failure: { code: 'configuration' } })
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    await expect(createDiscordClient(vi.fn<typeof fetch>().mockRejectedValue(new Error('network'))).sendTestMessage({ recipientId: 'subject', confirmationUrl: 'http://localhost/confirm?token=private' })).resolves.toEqual({ ok: false, failure: { code: 'network' } })
    await expect(createDiscordClient(vi.fn<typeof fetch>().mockRejectedValue(new DOMException('aborted', 'AbortError'))).sendTestMessage({ recipientId: 'subject', confirmationUrl: 'http://localhost/confirm?token=private' })).resolves.toEqual({ ok: false, failure: { code: 'timeout' } })
  })

  it('sends optional action rows without mentions and clears a source message best-effort', async () => {
    process.env.DISCORD_BOT_TOKEN = 'test-bot-token'
    const fetchImplementation = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: '123456789012345678' }))
      .mockResolvedValueOnce(Response.json({ id: '123456789012345679' }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
    const client = createDiscordClient(fetchImplementation)
    await expect(client.sendMessage({ recipientId: 'subject', content: 'proposal', nonce: 'nonce', components: [{ type: 1, components: [{ type: 2, style: 1, label: '동의', custom_id: 'action' }] }] })).resolves.toMatchObject({ ok: true })
    expect(JSON.parse(String(fetchImplementation.mock.calls[1]?.[1]?.body))).toMatchObject({ allowed_mentions: { parse: [] }, components: [{ type: 1, components: [{ type: 2, style: 1, label: '동의', custom_id: 'action' }] }] })
    await expect(client.clearMessageComponents?.({ channelId: '123456789012345678', messageId: '123456789012345679' })).resolves.toBeUndefined()
    expect(fetchImplementation.mock.calls[2]?.[1]).toMatchObject({ method: 'PATCH' })
    expect(JSON.parse(String(fetchImplementation.mock.calls[2]?.[1]?.body))).toEqual({ components: [], allowed_mentions: { parse: [] } })
  })
})
