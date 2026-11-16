import { EventError } from '../events/internal/command.server.js'

function publicOrigin(): string | undefined { return process.env.DISCORD_EVENTS_PUBLIC_ORIGIN ?? process.env.BETTER_AUTH_URL }

export function channelStatusConfiguration(): { readonly guildId: string; readonly channelId: string; readonly publicOrigin: string } | undefined {
  const guildId = process.env.DISCORD_GUILD_ID?.trim()
  const channelId = process.env.DISCORD_COMMAND_CHANNEL_ID?.trim()
  const origin = publicOrigin()?.trim()
  if (!guildId || !channelId || !origin) return undefined
  let url: URL
  try { url = new URL(origin) } catch { throw new EventError('Discord channel status public origin is invalid.') }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '[::1]' || host.startsWith('127.')) throw new EventError('Discord channel status public origin is invalid.')
  return { guildId, channelId, publicOrigin: url.origin }
}
