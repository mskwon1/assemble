export type GuildPerson = { readonly subject: string; readonly displayName: string }

type GuildRecord = { readonly nick?: string | null; readonly user?: { readonly id: string; readonly username: string; readonly global_name?: string | null; readonly bot?: boolean; readonly system?: boolean } }

export function configuredGuild(): string {
  const guild = process.env.DISCORD_GUILD_ID
  if (!guild || !process.env.DISCORD_BOT_TOKEN) throw new Error('Guild directory unavailable.')
  return guild
}

function person(record: GuildRecord): GuildPerson | undefined {
  const user = record.user
  if (!user || !/^\d{17,20}$/.test(user.id) || user.bot || user.system) return undefined
  return { subject: user.id, displayName: record.nick || user.global_name || user.username }
}

async function readGuild(path: string): Promise<unknown> {
  const response = await fetch(`https://discord.com/api/v10/guilds/${configuredGuild()}/members${path}`, {
    headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(3500),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Guild directory unavailable.')
  return response.json()
}

export async function findGuildPerson(subject: string): Promise<GuildPerson | undefined> {
  if (!/^\d{17,20}$/.test(subject)) return undefined
  const record = await readGuild('/' + subject) as GuildRecord | null
  const entry = record && person(record)
  return entry?.subject === subject ? entry : undefined
}

export async function searchGuildPeople(query: string): Promise<readonly GuildPerson[]> {
  const name = query.trim()
  if (!name || name.length > 100) return []
  if (/^\d{17,20}$/.test(name)) {
    const entry = await findGuildPerson(name)
    return entry ? [entry] : []
  }
  const rows = await readGuild('/search?' + new URLSearchParams({ query: name, limit: '50' })) as GuildRecord[] | null
  return (rows ?? []).flatMap((row) => person(row) ?? [])
}
