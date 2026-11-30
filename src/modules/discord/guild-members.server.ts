import type { PoolClient } from 'pg'

export type GuildPerson = { readonly subject: string; readonly displayName: string }

type GuildRecord = { readonly nick?: string | null; readonly user?: { readonly id: string; readonly username: string; readonly global_name?: string | null; readonly bot?: boolean; readonly system?: boolean } }

function person(record: GuildRecord): GuildPerson | undefined {
  const user = record.user
  if (!user || !/^\d{17,20}$/.test(user.id) || user.bot || user.system) return undefined
  return { subject: user.id, displayName: record.nick || user.global_name || user.username }
}

async function readGuild(guildId: string, path: string): Promise<unknown> {
  if (!/^\d{17,20}$/.test(guildId) || !process.env.DISCORD_BOT_TOKEN) throw new Error('Guild directory unavailable.')
  const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members${path}`, {
    headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(3500),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Guild directory unavailable.')
  return response.json()
}

export async function findGuildPerson(subject: string, guildId: string): Promise<GuildPerson | undefined> {
  if (!/^\d{17,20}$/.test(subject)) return undefined
  const record = await readGuild(guildId, '/' + subject) as GuildRecord | null
  const entry = record && person(record)
  return entry?.subject === subject ? entry : undefined
}

export async function searchGuildPeople(query: string, guildId: string): Promise<readonly GuildPerson[]> {
  const name = query.trim()
  if (!name || name.length > 100) return []
  if (/^\d{17,20}$/.test(name)) {
    const entry = await findGuildPerson(name, guildId)
    return entry ? [entry] : []
  }
  const rows = await readGuild(guildId, '/search?' + new URLSearchParams({ query: name, limit: '50' })) as GuildRecord[] | null
  return (rows ?? []).flatMap((row) => person(row) ?? [])
}

export async function refreshWorkspaceName(client: PoolClient, signal?: AbortSignal): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN
  if (!token || signal?.aborted) return
  const claimed = await client.query<{ guildId: string }>(`WITH due AS (
    SELECT id FROM guild_workspaces WHERE guild_id IS NOT NULL AND name=guild_id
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
  const record = await response.json() as { id?: string; name?: string }
  if (record.id === guild && typeof record.name === 'string' && record.name.trim()) {
    await client.query('UPDATE guild_workspaces SET name=$2 WHERE guild_id=$1 AND name=guild_id', [guild, record.name.trim().slice(0, 100)])
  }
}
