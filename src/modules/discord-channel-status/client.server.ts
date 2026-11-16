import type { ChannelStatusMessage, DiscordChannelStatusClient, DiscordChannelStatusFailure, DiscordTextChannel } from './types.js'

const discordApi = 'https://discord.com/api/v10'
const timeoutMilliseconds = 5_000
const snowflake = /^[0-9]{17,20}$/

function configuredToken(token?: string): string | undefined {
  const value = token ?? process.env.DISCORD_BOT_TOKEN
  return value?.trim() || undefined
}

function isFailure(value: unknown): value is DiscordChannelStatusFailure { return typeof value === 'object' && value !== null && 'code' in value }

async function withTimeout<T>(input: { readonly signal?: AbortSignal; readonly request: (signal: AbortSignal) => Promise<T> }): Promise<T | DiscordChannelStatusFailure> {
  const controller = new AbortController()
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<DiscordChannelStatusFailure>((resolve) => {
    timer = setTimeout(() => { timedOut = true; controller.abort(); resolve({ code: 'timeout' }) }, timeoutMilliseconds)
  })
  const abort = () => controller.abort()
  input.signal?.addEventListener('abort', abort, { once: true })
  if (input.signal?.aborted) controller.abort()
  try { return await Promise.race([input.request(controller.signal), timeout]) } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return { code: timedOut ? 'timeout' : 'network' }
    return { code: 'network' }
  } finally { if (timer) clearTimeout(timer); input.signal?.removeEventListener('abort', abort) }
}

async function decode(response: Response, signal?: AbortSignal): Promise<unknown | DiscordChannelStatusFailure> {
  return withTimeout({ signal, request: () => response.json() })
}

async function failureFromResponse(response: Response, signal?: AbortSignal): Promise<DiscordChannelStatusFailure> {
  const decoded = await decode(response.clone(), signal)
  const payload = !isFailure(decoded) && typeof decoded === 'object' && decoded !== null ? decoded as { readonly global?: unknown; readonly retry_after?: unknown } : undefined
  if (response.status === 401) return { code: 'unauthorized' }
  if (response.status === 403) return { code: 'forbidden' }
  if (response.status === 404) return { code: 'not-found' }
  if (response.status === 400) return { code: 'invalid-request' }
  if (response.status === 429) {
    const retryAfter = typeof payload?.retry_after === 'number' ? payload.retry_after : Number(response.headers.get('retry-after') ?? 0)
    const global = payload?.global === true || response.headers.get('x-ratelimit-global') === 'true' || response.headers.get('x-ratelimit-scope') === 'global'
    return { code: 'rate-limited', ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: Math.ceil(retryAfter) } : {}), ...(global ? { global: true } : {}) }
  }
  return { code: 'server' }
}

function parseChannel(value: unknown, expectedChannelId: string): DiscordTextChannel | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const channel = value as { readonly id?: unknown; readonly guild_id?: unknown; readonly type?: unknown }
  return channel.id === expectedChannelId && typeof channel.guild_id === 'string' && snowflake.test(channel.guild_id) && typeof channel.type === 'number' ? { id: channel.id, guildId: channel.guild_id, type: channel.type } : undefined
}

function parseMessageId(value: unknown, expectedChannelId: string, expectedMessageId?: string): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const message = value as { readonly id?: unknown; readonly channel_id?: unknown }
  return typeof message.id === 'string' && snowflake.test(message.id) && message.channel_id === expectedChannelId && (expectedMessageId === undefined || message.id === expectedMessageId) ? message.id : undefined
}

function quietMessage(message: ChannelStatusMessage): ChannelStatusMessage {
  return { ...message, allowed_mentions: { parse: [] } }
}

export function createDiscordChannelStatusClient(input: { readonly token?: string; readonly fetcher?: typeof fetch } = {}): DiscordChannelStatusClient {
  const fetcher = input.fetcher ?? fetch
  async function request(requestInput: { readonly path: string; readonly method?: 'GET' | 'POST' | 'PATCH'; readonly body?: unknown; readonly signal?: AbortSignal }): Promise<Response | DiscordChannelStatusFailure> {
    const token = configuredToken(input.token)
    if (!token) return { code: 'configuration' }
    return withTimeout({ signal: requestInput.signal, request: (signal) => fetcher(`${discordApi}${requestInput.path}`, { method: requestInput.method ?? 'GET', headers: { authorization: `Bot ${token}`, ...(requestInput.body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(requestInput.body === undefined ? {} : { body: JSON.stringify(requestInput.body) }), signal }) })
  }
  async function messageRequest(requestInput: { readonly path: string; readonly method: 'POST' | 'PATCH'; readonly body: unknown; readonly channelId: string; readonly messageId?: string; readonly signal?: AbortSignal }): Promise<{ readonly ok: true; readonly messageId: string } | { readonly ok: false; readonly failure: DiscordChannelStatusFailure }> {
    const response = await request(requestInput)
    if (isFailure(response)) return { ok: false, failure: response }
    if (!response.ok) return { ok: false, failure: await failureFromResponse(response, requestInput.signal) }
    const payload = await decode(response, requestInput.signal)
    if (isFailure(payload)) return { ok: false, failure: payload }
    const messageId = parseMessageId(payload, requestInput.channelId, requestInput.messageId)
    return messageId ? { ok: true, messageId } : { ok: false, failure: { code: 'malformed-response' } }
  }
  return {
    async getChannel({ channelId, signal }) {
      if (!snowflake.test(channelId)) return { ok: false, failure: { code: 'invalid-request' } }
      const response = await request({ path: `/channels/${encodeURIComponent(channelId)}`, signal })
      if (isFailure(response)) return { ok: false, failure: response }
      if (!response.ok) return { ok: false, failure: await failureFromResponse(response, signal) }
      const payload = await decode(response, signal)
      if (isFailure(payload)) return { ok: false, failure: payload }
      const channel = parseChannel(payload, channelId)
      return channel ? { ok: true, channel } : { ok: false, failure: { code: 'malformed-response' } }
    },
    create: ({ channelId, message, nonce, signal }) => {
      if (!snowflake.test(channelId) || !nonce || nonce.length > 25) return Promise.resolve({ ok: false as const, failure: { code: 'invalid-request' as const } })
      return messageRequest({ path: `/channels/${encodeURIComponent(channelId)}/messages`, method: 'POST', body: { ...message, nonce, enforce_nonce: true }, channelId, signal })
    },
    edit: ({ channelId, messageId, message, signal }) => {
      if (!snowflake.test(channelId) || !snowflake.test(messageId)) return Promise.resolve({ ok: false as const, failure: { code: 'invalid-request' as const } })
      return messageRequest({ path: `/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`, method: 'PATCH', body: quietMessage(message), channelId, messageId, signal })
    },
  }
}
