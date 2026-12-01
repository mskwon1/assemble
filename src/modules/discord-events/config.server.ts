import { EventError } from '../events/internal/command.server.js'

function configuredOrigin(): string | undefined { return process.env.DISCORD_EVENTS_PUBLIC_ORIGIN ?? process.env.BETTER_AUTH_URL }

export function discordEventsPublicOrigin(): string | undefined {
  const value = configuredOrigin()?.trim()
  if (!value) return undefined
  let parsed: URL
  try { parsed = new URL(value) } catch { throw new EventError('Discord event public origin is invalid.') }
  const host = parsed.hostname.toLowerCase()
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash || host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '[::1]' || host.startsWith('127.')) throw new EventError('Discord event public origin is invalid.')
  return parsed.origin
}

export function publicationConfiguration(guildId: string | null): { readonly guildId: string; readonly publicOrigin: string } | undefined {
  const publicOrigin = discordEventsPublicOrigin()
  return guildId && publicOrigin ? { guildId, publicOrigin } : undefined
}
