const discordApi = 'https://discord.com/api/v10'
const timeoutMilliseconds = 5_000

export type DiscordScheduledEventStatus = 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELED'

export type DiscordScheduledEventFailure = {
  readonly code: 'configuration' | 'unauthorized' | 'forbidden' | 'not-found' | 'rate-limited' | 'invalid-request' | 'timeout' | 'network' | 'server' | 'malformed-response'
  readonly global?: boolean
  readonly retryAfterSeconds?: number
}

export type DiscordScheduledEvent = {
  readonly id: string
  readonly guildId: string
  readonly creatorId: string | undefined
  readonly name: string
  readonly description: string | undefined
  readonly scheduledStartAt: string
  readonly scheduledEndAt: string
  readonly status: DiscordScheduledEventStatus
  readonly location: string
  readonly url: string
}

export type DiscordScheduledEventClient = {
  readonly getCurrentBot: (input?: { readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly userId: string } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
  readonly list: (input: { readonly guildId: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly events: readonly DiscordScheduledEvent[] } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
  readonly get: (input: { readonly guildId: string; readonly eventId: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly event: DiscordScheduledEvent } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
  readonly createExternal: (input: { readonly guildId: string; readonly name: string; readonly description: string; readonly scheduledStartAt: string; readonly scheduledEndAt: string; readonly location: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly event: DiscordScheduledEvent } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
  readonly restoreExternal: (input: { readonly guildId: string; readonly eventId: string; readonly name: string; readonly description: string; readonly scheduledStartAt: string; readonly scheduledEndAt: string; readonly location: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly event: DiscordScheduledEvent } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
  readonly updateStatus: (input: { readonly guildId: string; readonly eventId: string; readonly status: 'COMPLETED' | 'CANCELED'; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly event: DiscordScheduledEvent } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }>
}

type DiscordResponse = {
  readonly id?: unknown
  readonly guild_id?: unknown
  readonly creator_id?: unknown
  readonly name?: unknown
  readonly description?: unknown
  readonly scheduled_start_time?: unknown
  readonly scheduled_end_time?: unknown
  readonly status?: unknown
  readonly entity_type?: unknown
  readonly entity_metadata?: { readonly location?: unknown } | null
  readonly code?: unknown
  readonly global?: unknown
  readonly retry_after?: unknown
}

function configuredToken(): string | undefined {
  const token = process.env.DISCORD_BOT_TOKEN?.trim()
  return token || undefined
}

function eventUrl(guildId: string, eventId: string): string {
  return `https://discord.com/events/${encodeURIComponent(guildId)}/${encodeURIComponent(eventId)}`
}

function asStatus(value: unknown): DiscordScheduledEventStatus | undefined {
  if (value === 1) return 'SCHEDULED'
  if (value === 2) return 'ACTIVE'
  if (value === 3) return 'COMPLETED'
  if (value === 4) return 'CANCELED'
  return undefined
}

function parseEvent(value: unknown, expectedGuildId: string): DiscordScheduledEvent | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const response = value as DiscordResponse
  const status = asStatus(response.status)
  const location = response.entity_metadata?.location
  if (
    response.entity_type !== 3 || typeof response.id !== 'string' || response.guild_id !== expectedGuildId || typeof response.name !== 'string' ||
    typeof response.scheduled_start_time !== 'string' || typeof response.scheduled_end_time !== 'string' ||
    typeof location !== 'string' || !status
  ) return undefined
  return {
    id: response.id,
    guildId: expectedGuildId,
    creatorId: typeof response.creator_id === 'string' ? response.creator_id : undefined,
    name: response.name,
    description: typeof response.description === 'string' ? response.description : undefined,
    scheduledStartAt: response.scheduled_start_time,
    scheduledEndAt: response.scheduled_end_time,
    status,
    location,
    url: eventUrl(expectedGuildId, response.id),
  }
}

async function failureFromResponse(response: Response): Promise<DiscordScheduledEventFailure> {
  const decoded = await jsonWithTimeout(response.clone())
  if (isFailure(decoded)) return decoded
  const payload = decoded as DiscordResponse | undefined
  if (response.status === 401) return { code: 'unauthorized' }
  if (response.status === 403) return { code: 'forbidden' }
  if (response.status === 404) return { code: 'not-found' }
  if (response.status === 400) return { code: 'invalid-request' }
  if (response.status === 429) {
    const retryAfter = typeof payload?.retry_after === 'number' ? payload.retry_after : Number(response.headers.get('retry-after') ?? 0)
    const global = payload?.global === true || response.headers.get('x-ratelimit-global') === 'true' || response.headers.get('x-ratelimit-scope') === 'global'
    return {
      code: 'rate-limited',
      ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: Math.ceil(retryAfter) } : {}),
      ...(global ? { global: true } : {}),
    }
  }
  return { code: 'server' }
}

async function withTimeout<T>(input: { readonly signal?: AbortSignal; readonly request: (signal: AbortSignal) => Promise<T> }): Promise<T | DiscordScheduledEventFailure> {
  const controller = new AbortController()
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<DiscordScheduledEventFailure>((resolve) => {
    timer = setTimeout(() => { timedOut = true; controller.abort(); resolve({ code: 'timeout' }) }, timeoutMilliseconds)
  })
  const abort = () => controller.abort()
  input.signal?.addEventListener('abort', abort, { once: true })
  if (input.signal?.aborted) controller.abort()
  try {
    return await Promise.race([input.request(controller.signal), timeout])
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') return { code: timedOut ? 'timeout' : 'network' }
    return { code: 'network' }
  } finally {
    if (timer) clearTimeout(timer)
    input.signal?.removeEventListener('abort', abort)
  }
}

async function jsonWithTimeout(response: Response, signal?: AbortSignal): Promise<unknown | DiscordScheduledEventFailure> {
  return withTimeout({ signal, request: async () => response.json() })
}

function isFailure(value: unknown): value is DiscordScheduledEventFailure {
  return typeof value === 'object' && value !== null && 'code' in value && (value.code === 'timeout' || value.code === 'network' || value.code === 'configuration')
}

export function createDiscordScheduledEventClient(fetchImplementation: typeof fetch = fetch): DiscordScheduledEventClient {
  async function request(input: { readonly path: string; readonly method?: 'GET' | 'POST' | 'PATCH'; readonly body?: unknown; readonly signal?: AbortSignal }): Promise<Response | DiscordScheduledEventFailure> {
    const token = configuredToken()
    if (!token) return { code: 'configuration' }
    return withTimeout({
      signal: input.signal,
      request: async (signal) => fetchImplementation(`${discordApi}${input.path}`, {
        method: input.method ?? 'GET',
        headers: { authorization: `Bot ${token}`, ...(input.body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
        signal,
      }),
    })
  }

  async function eventRequest(input: { readonly guildId: string; readonly path: string; readonly method?: 'GET' | 'POST' | 'PATCH'; readonly body?: unknown; readonly signal?: AbortSignal }): Promise<{ readonly ok: true; readonly event: DiscordScheduledEvent } | { readonly ok: false; readonly failure: DiscordScheduledEventFailure }> {
    const response = await request(input)
    if (isFailure(response)) return { ok: false, failure: response }
    if (!response.ok) return { ok: false, failure: await failureFromResponse(response) }
    const payload = await jsonWithTimeout(response, input.signal)
    if (isFailure(payload)) return { ok: false, failure: payload }
    const event = parseEvent(payload, input.guildId)
    return event ? { ok: true, event } : { ok: false, failure: { code: 'malformed-response' } }
  }

  return {
    async getCurrentBot(input = {}) {
      const response = await request({ path: '/users/@me', signal: input.signal })
      if (isFailure(response)) return { ok: false, failure: response }
      if (!response.ok) return { ok: false, failure: await failureFromResponse(response) }
      const payload = await jsonWithTimeout(response, input.signal)
      if (isFailure(payload)) return { ok: false, failure: payload }
      const identity = payload as { readonly id?: unknown; readonly bot?: unknown } | undefined
      return typeof identity?.id === 'string' && identity.bot === true ? { ok: true, userId: identity.id } : { ok: false, failure: { code: 'malformed-response' } }
    },
    async list({ guildId, signal }) {
      const response = await request({ path: `/guilds/${encodeURIComponent(guildId)}/scheduled-events`, signal })
      if (isFailure(response)) return { ok: false, failure: response }
      if (!response.ok) return { ok: false, failure: await failureFromResponse(response) }
      const payload = await jsonWithTimeout(response, signal)
      if (isFailure(payload)) return { ok: false, failure: payload }
      if (!Array.isArray(payload)) return { ok: false, failure: { code: 'malformed-response' } }
      const external = payload.filter((entry) => typeof entry === 'object' && entry !== null && (entry as DiscordResponse).entity_type === 3)
      const events = external.map((entry) => parseEvent(entry, guildId))
      return events.every((event) => event !== undefined) ? { ok: true, events } : { ok: false, failure: { code: 'malformed-response' } }
    },
    get: ({ guildId, eventId, signal }) => eventRequest({ guildId, path: `/guilds/${encodeURIComponent(guildId)}/scheduled-events/${encodeURIComponent(eventId)}`, signal }),
    createExternal: ({ guildId, name, description, scheduledStartAt, scheduledEndAt, location, signal }) => eventRequest({
      guildId,
      path: `/guilds/${encodeURIComponent(guildId)}/scheduled-events`,
      method: 'POST',
      signal,
      body: { name, description, privacy_level: 2, scheduled_start_time: scheduledStartAt, scheduled_end_time: scheduledEndAt, entity_type: 3, channel_id: null, entity_metadata: { location } },
    }),
    restoreExternal: ({ guildId, eventId, name, description, scheduledStartAt, scheduledEndAt, location, signal }) => eventRequest({
      guildId,
      path: `/guilds/${encodeURIComponent(guildId)}/scheduled-events/${encodeURIComponent(eventId)}`,
      method: 'PATCH',
      signal,
      body: { name, description, scheduled_start_time: scheduledStartAt, scheduled_end_time: scheduledEndAt, entity_metadata: { location } },
    }),
    updateStatus: ({ guildId, eventId, status, signal }) => eventRequest({
      guildId,
      path: `/guilds/${encodeURIComponent(guildId)}/scheduled-events/${encodeURIComponent(eventId)}`,
      method: 'PATCH',
      signal,
      body: { status: status === 'COMPLETED' ? 3 : 4 },
    }),
  }
}
