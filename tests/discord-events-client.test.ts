import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDiscordScheduledEventClient } from '../src/modules/discord-events/client.server.js'

const fixture = { id: 'event-1', guild_id: 'guild-1', creator_id: 'bot-1', name: '게임 약속', description: '[game-schedule:marker]', scheduled_start_time: '2099-01-01T10:00:00.000Z', scheduled_end_time: '2099-01-01T11:00:00.000Z', status: 1, entity_type: 3, entity_metadata: { location: 'https://game-schedule.example/parties/event-1' } }

afterEach(() => { delete process.env.DISCORD_BOT_TOKEN })

describe('Discord scheduled event client', () => {
  it('uses the fixed Discord API host and valid External create payload', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(fixture))
    const result = await createDiscordScheduledEventClient(fetcher).createExternal({ guildId: 'guild-1', name: '게임 약속', description: '[game-schedule:marker]', scheduledStartAt: fixture.scheduled_start_time, scheduledEndAt: fixture.scheduled_end_time, location: fixture.entity_metadata.location })
    expect(result).toMatchObject({ ok: true, event: { id: 'event-1', creatorId: 'bot-1', status: 'SCHEDULED', url: 'https://discord.com/events/guild-1/event-1' } })
    expect(fetcher).toHaveBeenCalledWith('https://discord.com/api/v10/guilds/guild-1/scheduled-events', expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: '게임 약속', description: '[game-schedule:marker]', privacy_level: 2, scheduled_start_time: fixture.scheduled_start_time, scheduled_end_time: fixture.scheduled_end_time, entity_type: 3, channel_id: null, entity_metadata: { location: fixture.entity_metadata.location } }) }))
  })

  it('verifies bot identity and classifies provider failures without exposing a token', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const identity = await createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'bot-1', bot: true }))).getCurrentBot()
    expect(identity).toEqual({ ok: true, userId: 'bot-1' })
    const failure = await createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ retry_after: 1.2, global: true }, { status: 429 }))).list({ guildId: 'guild-1' })
    expect(failure).toEqual({ ok: false, failure: { code: 'rate-limited', global: true, retryAfterSeconds: 2 } })
  })

  it('recognizes the real Discord unknown scheduled event error envelope', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 10070, message: 'Unknown Guild Scheduled Event' }, { status: 404 }))
    expect(await createDiscordScheduledEventClient(fetcher).get({ guildId: 'guild-1', eventId: 'deleted' })).toEqual({ ok: false, failure: { code: 'not-found' } })
  })

  it('does not accept malformed or cross-guild responses as a successful event', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const malformed = await createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...fixture, guild_id: 'other-guild' }))).get({ guildId: 'guild-1', eventId: 'event-1' })
    expect(malformed).toEqual({ ok: false, failure: { code: 'malformed-response' } })
  })

  it('uses PATCH to restore a known future External event', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(fixture))
    await expect(createDiscordScheduledEventClient(fetcher).restoreExternal({ guildId: 'guild-1', eventId: 'event-1', name: '게임 약속', description: fixture.description, scheduledStartAt: fixture.scheduled_start_time, scheduledEndAt: fixture.scheduled_end_time, location: fixture.entity_metadata.location })).resolves.toMatchObject({ ok: true })
    expect(fetcher).toHaveBeenCalledWith('https://discord.com/api/v10/guilds/guild-1/scheduled-events/event-1', expect.objectContaining({ method: 'PATCH' }))
  })

  it('ignores unrelated non-External events while rejecting malformed External events', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const client = createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json([{ id: 'voice', entity_type: 2 }, fixture])))
    await expect(client.list({ guildId: 'guild-1' })).resolves.toMatchObject({ ok: true, events: [{ id: 'event-1' }] })
    const malformed = await createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json([{ ...fixture, entity_metadata: null }]))).list({ guildId: 'guild-1' })
    expect(malformed).toEqual({ ok: false, failure: { code: 'malformed-response' } })
  })

  it('rejects an ordinary user identity and aborts a hanging request', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    await expect(createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: 'user-1', bot: false }))).getCurrentBot()).resolves.toEqual({ ok: false, failure: { code: 'malformed-response' } })
    const controller = new AbortController()
    const client = createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockImplementation(async (_input, init) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }))))
    const pending = client.getCurrentBot({ signal: controller.signal })
    controller.abort()
    await expect(pending).resolves.toEqual({ ok: false, failure: { code: 'network' } })
  })

  it.each([
    [400, { code: 'invalid-request' }],
    [401, { code: 'unauthorized' }],
    [403, { code: 'forbidden' }],
    [404, { code: 'not-found' }],
    [500, { code: 'server' }],
  ] as const)('classifies HTTP %i without treating it as success', async (status, failure) => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const client = createDiscordScheduledEventClient(vi.fn<typeof fetch>().mockResolvedValue(Response.json({}, { status })))
    await expect(client.get({ guildId: 'guild-1', eventId: 'event-1' })).resolves.toEqual({ ok: false, failure })
  })

  it('does not retry a failed create request inside the transport adapter', async () => {
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('response lost'))
    const result = await createDiscordScheduledEventClient(fetcher).createExternal({ guildId: 'guild-1', name: '게임 약속', description: fixture.description, scheduledStartAt: fixture.scheduled_start_time, scheduledEndAt: fixture.scheduled_end_time, location: fixture.entity_metadata.location })
    expect(result).toEqual({ ok: false, failure: { code: 'network' } })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('does not issue a request without a bot token', async () => {
    const fetcher = vi.fn<typeof fetch>()
    await expect(createDiscordScheduledEventClient(fetcher).getCurrentBot()).resolves.toEqual({ ok: false, failure: { code: 'configuration' } })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
