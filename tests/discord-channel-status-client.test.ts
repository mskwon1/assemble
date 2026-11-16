import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDiscordChannelStatusClient } from '../src/modules/discord-channel-status/client.server.js'
import type { ChannelStatusMessage } from '../src/modules/discord-channel-status/types.js'

const channelId = '12345678901234567'
const messageId = '23456789012345678'
const message: ChannelStatusMessage = { content: '<@12345678901234567>', components: [], allowed_mentions: { parse: [], users: ['12345678901234567'] } }

afterEach(() => { delete process.env.DISCORD_BOT_TOKEN; vi.useRealTimers() })

describe('Discord channel status client', () => {
  it('creates with the fixed API, explicit user-only mentions, and nonce deduplication', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: messageId, channel_id: channelId }))
    const result = await createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).create({ channelId, message, nonce: 'nonce-1' })
    expect(result).toEqual({ ok: true, messageId })
    expect(fetcher).toHaveBeenCalledWith(`https://discord.com/api/v10/channels/${channelId}/messages`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ ...message, nonce: 'nonce-1', enforce_nonce: true }) }))
  })

  it('forces edits to be silent even if a caller supplied allowed users', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: messageId, channel_id: channelId }))
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).edit({ channelId, messageId, message })).resolves.toEqual({ ok: true, messageId })
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ allowed_mentions: { parse: [] } })
  })

  it('validates configured text channel responses and classifies provider errors', async () => {
    const guildId = '34567890123456789'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: channelId, guild_id: guildId, type: 0 }))
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).getChannel({ channelId })).resolves.toEqual({ ok: true, channel: { id: channelId, guildId, type: 0 } })
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockResolvedValue(Response.json({ retry_after: 2, global: true }, { status: 429 })) }).getChannel({ channelId })).resolves.toEqual({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 2, global: true } })
  })

  it('does not send without a token and rejects unsafe identifiers or nonces', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createDiscordChannelStatusClient({ fetcher })
    await expect(client.getChannel({ channelId })).resolves.toEqual({ ok: false, failure: { code: 'configuration' } })
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).create({ channelId: 'bad', message, nonce: 'x' })).resolves.toEqual({ ok: false, failure: { code: 'invalid-request' } })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('rejects malformed message and channel successes instead of accepting mismatched remote IDs', async () => {
    const malformedMessage = await createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: '34567890123456789', channel_id: '34567890123456789' })) }).create({ channelId, message, nonce: 'nonce-1' })
    expect(malformedMessage).toEqual({ ok: false, failure: { code: 'malformed-response' } })
    const mismatchedChannel = await createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: '34567890123456789', guild_id: '34567890123456789', type: 0 })) }).getChannel({ channelId })
    expect(mismatchedChannel).toEqual({ ok: false, failure: { code: 'malformed-response' } })
  })

  it.each([
    [401, { code: 'unauthorized' }],
    [403, { code: 'forbidden' }],
    [404, { code: 'not-found' }],
  ] as const)('classifies HTTP %i channel failures', async (status, failure) => {
    const client = createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status })) })
    await expect(client.getChannel({ channelId })).resolves.toEqual({ ok: false, failure })
  })

  it('returns a network failure without retrying the same request', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('network down'))
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).getChannel({ channelId })).resolves.toEqual({ ok: false, failure: { code: 'network' } })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('rejects a PATCH response whose message ID differs from the request', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: '34567890123456789', channel_id: channelId }))
    await expect(createDiscordChannelStatusClient({ token: 'fixture-token', fetcher }).edit({ channelId, messageId, message })).resolves.toEqual({ ok: false, failure: { code: 'malformed-response' } })
  })

  it('bounds both a hanging request and a hanging success body', async () => {
    vi.useFakeTimers()
    const hangingRequest = createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {})) })
    const pendingRequest = hangingRequest.getChannel({ channelId })
    await vi.advanceTimersByTimeAsync(5_000)
    await expect(pendingRequest).resolves.toEqual({ ok: false, failure: { code: 'timeout' } })

    const hangingBody = createDiscordChannelStatusClient({ token: 'fixture-token', fetcher: vi.fn<typeof fetch>().mockResolvedValue({ ok: true, json: () => new Promise(() => {}) } as unknown as Response) })
    const pendingBody = hangingBody.getChannel({ channelId })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(5_000)
    await expect(pendingBody).resolves.toEqual({ ok: false, failure: { code: 'timeout' } })
  })
})
