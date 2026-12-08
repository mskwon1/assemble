import { validGuildIcon } from '../../lib/guild-icon.js'
import { failureFromResponse, type DiscordDeliveryFailure } from '../notifications/discord-client.js'
import type { PoolClient } from 'pg'

export type GuildPerson = { readonly subject: string; readonly displayName: string; readonly username?: string; readonly profileImageUrl?: string }

export type GuildProfile = GuildPerson & { readonly profileImageUrl: string }

type GuildRecord = {
  readonly nick?: string | null
  readonly avatar?: string | null
  readonly user?: {
    readonly id: string; readonly username: string; readonly global_name?: string | null; readonly avatar: string | null
    readonly discriminator: string; readonly bot?: boolean; readonly system?: boolean
  }
}

export class GuildDirectoryError extends Error {
  constructor(readonly failure: DiscordDeliveryFailure) { super('Guild directory unavailable.') }
}

function person(record: GuildRecord, guildId: string): GuildProfile | undefined {
  const user = record.user
  if (!user || typeof user.id !== 'string' || !/^\d{17,20}$/.test(user.id) || user.bot || user.system) return undefined
  if (typeof user.username !== 'string' || !user.username.trim() || !/^\d{1,4}$/.test(user.discriminator)
    || [record.nick, user.global_name].some(value => value != null && typeof value !== 'string')
    || user.avatar === undefined || [record.avatar, user.avatar].some(hash => hash != null && (typeof hash !== 'string' || !/^[a-z0-9_-]+$/i.test(hash)))) {
    throw new Error('Guild directory returned an invalid profile.')
  }
  const cdn = 'https://cdn.discordapp.com'
  const hash = record.avatar || user.avatar
  const avatarBase = record.avatar ? `guilds/${guildId}/users/${user.id}/avatars` : `avatars/${user.id}`
  const defaultIndex = user.discriminator === '0' ? Number((BigInt(user.id) >> 22n) % 6n) : Number(user.discriminator) % 5
  const profileImageUrl = hash ? `${cdn}/${avatarBase}/${hash}.${hash.startsWith('a_') ? 'gif' : 'webp'}?size=128` : `${cdn}/embed/avatars/${defaultIndex}.png`
  return { subject: user.id, username: user.username, displayName: record.nick?.trim() || user.global_name?.trim() || user.username, profileImageUrl }
}

async function readGuild(guildId: string, path: string, signal?: AbortSignal): Promise<unknown> {
  if (!/^\d{17,20}$/.test(guildId) || !process.env.DISCORD_BOT_TOKEN) throw new Error('Guild directory unavailable.')
  const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members${path}`, {
    headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(3500)]) : AbortSignal.timeout(3500),
  })
  if (response.status === 404) {
    const reason = await response.clone().json().catch(() => null)
    if (reason?.code === 10007) return null
  }
  if (!response.ok) throw new GuildDirectoryError(await failureFromResponse(response))
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object') throw new Error('Guild directory returned an invalid response.')
  return data
}

// Only Discord's Unknown Member response confirms that this account is outside the guild.
export async function lookupGuildPerson(subject: string, guildId: string, signal?: AbortSignal): Promise<GuildProfile | null | undefined> {
  if (!/^\d{17,20}$/.test(subject)) return undefined
  const record = await readGuild(guildId, '/' + subject, signal) as GuildRecord | null
  if (record === null) return null
  if (record.user?.id !== subject) throw new Error('Guild directory returned an unexpected member.')
  return person(record, guildId)
}

export async function findGuildPerson(subject: string, guildId: string): Promise<GuildPerson | undefined> {
  return await lookupGuildPerson(subject, guildId) ?? undefined
}

export async function listGuildPeoplePage(guildId: string, after?: string) {
  const pageSize = 100
  const params = new URLSearchParams({ limit: String(pageSize) })
  if (after) params.set('after', after)
  const rows = await readGuild(guildId, '?' + params) as GuildRecord[]
  if (!Array.isArray(rows)) throw new Error('Guild directory returned an invalid page.')
  const next = rows.length === pageSize ? rows.at(-1)?.user?.id : undefined
  if (rows.length === pageSize && (!next || !/^\d{17,20}$/.test(next) || BigInt(next) <= BigInt(after ?? '0'))) {
    throw new Error('Guild directory returned an invalid cursor.')
  }
  return { people: rows.flatMap(row => person(row, guildId) ?? []), after: next }
}

export async function searchGuildPeople(query: string, guildId: string): Promise<readonly GuildPerson[]> {
  const name = query.trim()
  if (!name || name.length > 100) return []
  if (/^\d{17,20}$/.test(name)) {
    const entry = await findGuildPerson(name, guildId)
    return entry ? [entry] : []
  }
  const rows = await readGuild(guildId, '/search?' + new URLSearchParams({ query: name, limit: '50' })) as GuildRecord[] | null
  return (rows ?? []).flatMap((row) => person(row, guildId) ?? [])
}

export async function refreshWorkspaceName(client: PoolClient, signal?: AbortSignal): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN
  if (!token || signal?.aborted) return
  const claimed = await client.query<{ guildId: string }>(`WITH due AS (
    SELECT id FROM guild_workspaces WHERE guild_id IS NOT NULL
      AND (name_checked_at IS NULL OR name_checked_at<now()-interval '1 day')
    ORDER BY name_checked_at NULLS FIRST, id LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE guild_workspaces w SET name_checked_at=now() FROM due WHERE w.id=due.id RETURNING w.guild_id AS "guildId"`)
  const guild = claimed.rows[0]?.guildId
  if (!guild) return
  const timeout = AbortSignal.timeout(3500)
  const response = await fetch(`https://discord.com/api/v10/guilds/${guild}`, {
    headers: { authorization: `Bot ${token}` }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => undefined)
  if (!response?.ok) return
  const record = await response.json().catch(() => null) as { id?: string; name?: string; icon?: unknown } | null
  if (record?.id === guild && typeof record.name === 'string' && record.name.trim()) {
    const hasIcon = record.icon === null || validGuildIcon(guild, record.icon)
    await client.query('UPDATE guild_workspaces SET name=$2,icon_hash=CASE WHEN $3 THEN $4 ELSE icon_hash END WHERE guild_id=$1',
      [guild, record.name.trim().slice(0, 100), hasIcon, hasIcon ? record.icon : null])
  }
}
