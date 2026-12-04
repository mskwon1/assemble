const discordApi = 'https://discord.com/api/v10'
const timeoutMilliseconds = 8_000

export type DiscordDeliveryFailure = {
  readonly code: 'configuration' | 'rate-limited' | 'dm-blocked' | 'unauthorized' | 'forbidden' | 'timeout' | 'network' | 'server'
  readonly global?: boolean
  readonly retryAfterSeconds?: number
}

export type InviteCardEdit = { readonly channelId: string; readonly messageId: string; readonly status: string; readonly signal?: AbortSignal }
export type InviteCardResult = { readonly ok: true } | { readonly ok: false; readonly missing?: boolean; readonly failure: DiscordDeliveryFailure }

export type DiscordClient = {
  readonly updateInviteCard?: (input: InviteCardEdit) => Promise<InviteCardResult>
  readonly sendTestMessage: (input: { readonly confirmationUrl: string; readonly recipientId: string }) => Promise<{ readonly ok: true } | { readonly ok: false; readonly failure: DiscordDeliveryFailure }>
  readonly sendMessage: (input: { readonly content: string; readonly nonce: string; readonly recipientId: string; readonly components?: readonly { readonly type: 1; readonly components: readonly { readonly type: 2; readonly style: 1 | 2 | 4; readonly label: string; readonly custom_id: string }[] }[]; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly channelId: string; readonly messageId: string } | { readonly ok: false; readonly failure: DiscordDeliveryFailure }>
  readonly clearMessageComponents?: (input: { readonly channelId: string; readonly messageId: string; readonly signal?: AbortSignal }) => Promise<void>
}

function configuredToken(): string | undefined {
  const token = process.env.DISCORD_BOT_TOKEN?.trim()
  return token || undefined
}

export function hasDiscordBotToken(): boolean { return configuredToken() !== undefined }

export async function failureFromResponse(response: Response): Promise<DiscordDeliveryFailure> {
  const payload = await response.clone().json().catch(() => undefined) as { readonly code?: unknown; readonly global?: unknown; readonly retry_after?: unknown } | undefined
  if (response.status === 429) {
    const retryAfterSeconds = typeof payload?.retry_after === 'number' ? payload.retry_after : Number(response.headers.get('retry-after') ?? 0)
    const global = payload?.global === true || response.headers.get('x-ratelimit-global') === 'true' || response.headers.get('x-ratelimit-scope') === 'global'
    return { code: 'rate-limited', ...(Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? { retryAfterSeconds } : {}), ...(global ? { global: true } : {}) }
  }
  if (response.status === 403 && payload?.code === 50007) return { code: 'dm-blocked' }
  if (response.status === 401) return { code: 'unauthorized' }
  if (response.status === 403) return { code: 'forbidden' }
  return { code: 'server' }
}

export function createDiscordClient(fetchImplementation: typeof fetch = fetch): DiscordClient {
  async function sendMessage({ content, nonce, recipientId, components, signal }: { readonly content: string; readonly nonce?: string; readonly recipientId: string; readonly components?: readonly { readonly type: 1; readonly components: readonly { readonly type: 2; readonly style: 1 | 2 | 4; readonly label: string; readonly custom_id: string }[] }[]; readonly signal?: AbortSignal }): Promise<{ readonly ok: true; readonly channelId: string; readonly messageId: string } | { readonly ok: false; readonly failure: DiscordDeliveryFailure }> {
    const token = configuredToken()
    if (!token) return { ok: false, failure: { code: 'configuration' } }
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMilliseconds)
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) controller.abort()
    const headers = { authorization: `Bot ${token}`, 'content-type': 'application/json' }
    try {
      const channel = await fetchImplementation(`${discordApi}/users/@me/channels`, { method: 'POST', headers, signal: controller.signal, body: JSON.stringify({ recipient_id: recipientId }) })
      if (!channel.ok) return { ok: false, failure: await failureFromResponse(channel) }
      const channelPayload = await channel.json() as { readonly id?: unknown }
      if (typeof channelPayload.id !== 'string') return { ok: false, failure: { code: 'server' } }
      const message = await fetchImplementation(`${discordApi}/channels/${encodeURIComponent(channelPayload.id)}/messages`, { method: 'POST', headers, signal: controller.signal, body: JSON.stringify({ content, allowed_mentions: { parse: [] }, ...(components?.length ? { components } : {}), ...(nonce ? { nonce, enforce_nonce: true } : {}) }) })
      if (!message.ok) return { ok: false, failure: await failureFromResponse(message) }
      const messagePayload = await message.json() as { readonly id?: unknown }
      if (typeof messagePayload.id !== 'string') return { ok: false, failure: { code: 'server' } }
      return { ok: true, channelId: channelPayload.id, messageId: messagePayload.id }
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') return { ok: false, failure: { code: 'timeout' } }
      return { ok: false, failure: { code: 'network' } }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }

  return {
    sendMessage,
    async updateInviteCard({ channelId, messageId, status, signal }) {
      const token = configuredToken()
      if (!token) return { ok: false, failure: { code: 'configuration' } }
      const url = `${discordApi}/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`
      const headers = { authorization: `Bot ${token}`, 'content-type': 'application/json' }
      const timeout = AbortSignal.timeout(timeoutMilliseconds)
      const deadline = signal ? AbortSignal.any([signal, timeout]) : timeout
      try {
        const original = await fetchImplementation(url, { headers, signal: deadline })
        if (!original.ok) return { ok: false, missing: original.status === 404, failure: await failureFromResponse(original) }
        const message = await original.json() as { content?: string }
        if (typeof message.content !== 'string' || !message.content.includes('모집 보기: ')) return { ok: false, missing: true, failure: { code: 'server' } }
        const body = message.content.replace(/\n\n모집 상태: [^\n]*$/, '')
        const content = body + '\n\n모집 상태: ' + status
        if (message.content === content) return { ok: true }
        const changed = await fetchImplementation(url, { headers, method: 'PATCH', body: JSON.stringify({ content, allowed_mentions: { parse: [] } }), signal: deadline })
        return changed.ok ? { ok: true } : { ok: false, missing: changed.status === 404, failure: await failureFromResponse(changed) }
      } catch { return { ok: false, failure: { code: deadline.aborted ? 'timeout' : 'network' } } }
    },
    async clearMessageComponents({ channelId, messageId, signal }) {
      const token = configuredToken(); if (!token) return
      try { await fetchImplementation(`${discordApi}/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}`, { method: 'PATCH', headers: { authorization: `Bot ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ components: [], allowed_mentions: { parse: [] } }), signal }) } catch { /* cosmetic only */ }
    },
    async sendTestMessage({ confirmationUrl, recipientId }) {
      const result = await sendMessage({ content: `Discord 수신 확인: ${confirmationUrl}`, recipientId })
      return result.ok ? { ok: true } : result
    },
  }
}
