import { nextDiscordProfileDay } from '../src/modules/discord/member-profile-day.server'
import { Pool, type PoolClient } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'
import { lookupGuildPerson, refreshWorkspaceName, searchGuildPeople } from '../src/modules/discord/guild-members.server'
import { refreshOneMemberProfile } from '../src/modules/discord/member-profile-sync.server'

const guild = '600000000000100001'
const secondGuild = '600000000000100002'
const subject = '100000000000000051'
const user = { id: subject, username: 'account', global_name: 'Global', discriminator: '0', avatar: 'face' }
const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'test' }) })
let db: PoolClient

beforeAll(() => migrateDatabase({ purpose: 'test' }))
afterAll(() => pool.end())
beforeEach(async () => {
  db = await pool.connect()
  await db.query('BEGIN')
  await db.query("UPDATE members SET discord_profile_sync_after=now()+interval '5 days'")
  await db.query("DELETE FROM notification_provider_controls WHERE provider='discord-member-profile'")
  await db.query("UPDATE notification_provider_controls SET credential_blocked_at=NULL,global_rate_limited_until=NULL WHERE provider='discord'")
  await db.query(`INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ($1,$1,'A'),($2,$2,'B')`,[guild, secondGuild])
  await db.query(`INSERT INTO "user"(id,name,email) VALUES ($1,'global login','profile-sync@fixture.invalid')`,[subject])
  vi.stubEnv('DISCORD_BOT_TOKEN','fixture-token')
})
afterEach(async () => {
  try { await db.query('ROLLBACK') } finally { db.release(); vi.unstubAllGlobals(); vi.unstubAllEnvs() }
})

async function addMember(server = guild) {
  return (await db.query<{ id: string }>(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,profile_image_url,role)
    SELECT id,$2,$2,'previous','previous.png','admin' FROM guild_workspaces WHERE guild_id=$1 RETURNING id`, [server, subject])).rows[0]!.id
}

async function stored(id: string) {
  return (await db.query(`SELECT display_name,profile_image_url,role,status,discord_profile_sync_after-now() AS delay
    FROM members WHERE id=$1`,[id])).rows[0]
}

describe('Discord guild display profiles', () => {
  it('refreshes the guild icon daily and preserves it on failed lookup until Discord removes it', async () => {
    const hash = 'ab'.repeat(16)
    await db.query('UPDATE guild_workspaces SET name_checked_at=now()')
    const due = () => db.query('UPDATE guild_workspaces SET name_checked_at=NULL WHERE guild_id=$1', [guild])
    const profile = async () => (await db.query('SELECT name,icon_hash FROM guild_workspaces WHERE guild_id=$1', [guild])).rows[0]
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ id: guild, name: '게임방', icon: hash }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ id: guild, name: '새 게임방', icon: null }))
    vi.stubGlobal('fetch', fetcher)
    await due()
    await refreshWorkspaceName(db)
    await refreshWorkspaceName(db)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(await profile()).toEqual({ name: '게임방', icon_hash: hash })
    await due()
    await refreshWorkspaceName(db)
    expect((await profile()).icon_hash).toBe(hash)
    await due()
    await refreshWorkspaceName(db)
    expect(await profile()).toEqual({ name: '새 게임방', icon_hash: null })
  })

  it.each([['2026-12-04T14:59:59Z','2026-12-04T15:00:00.000Z'],['2026-12-04T15:00:00Z','2026-12-05T15:00:00.000Z']])('uses the next Korean midnight for %s', async (now, expected) => {
    const result = await db.query(`SELECT ${nextDiscordProfileDay.replace('now()', '$1::timestamptz')} AS boundary`,[now])
    expect(result.rows[0].boundary.toISOString()).toBe(expected)
  })

  it('uses the same per-server name and photo in the directory and the cached member, including resets', async () => {
    const first = await addMember()
    const second = await addMember(secondGuild)
    let reset = false
    const fetcher = vi.fn(async (target: string) => {
      const entry = target.includes(secondGuild) ? { user } : reset ? { nick: null, avatar: null, user: { ...user, global_name: null, avatar: null } }
        : { nick: 'Local', avatar: 'a_cafe', user }
      return Response.json(target.includes('/search?') ? [entry] : entry)
    })
    vi.stubGlobal('fetch', fetcher)
    const matches = await searchGuildPeople('Local',guild)
    await refreshOneMemberProfile(db)
    await refreshOneMemberProfile(db)
    expect(await stored(first)).toMatchObject({ display_name: 'Local',profile_image_url: `https://cdn.discordapp.com/guilds/${guild}/users/${subject}/avatars/a_cafe.gif?size=128`,role: 'admin' })
    expect(matches[0]?.displayName).toEqual((await stored(first)).display_name)
    expect(await stored(second)).toMatchObject({ display_name: 'Global',profile_image_url: `https://cdn.discordapp.com/avatars/${subject}/face.webp?size=128` })
    await refreshOneMemberProfile(db)
    expect(fetcher).toHaveBeenCalledTimes(3)
    reset = true
    await db.query('UPDATE members SET discord_profile_sync_after=NULL WHERE id=$1',[first])
    await refreshOneMemberProfile(db)
    expect(await stored(first)).toMatchObject({ display_name: 'account',profile_image_url: `https://cdn.discordapp.com/embed/avatars/${(BigInt(subject) >> 22n) % 6n}.png` })
    expect((await stored(second)).display_name).toBe('Global')
    vi.stubGlobal('fetch',async () => Response.json({ user: { ...user, avatar: null, discriminator: '1234' } }))
    expect((await lookupGuildPerson(subject,guild))?.profileImageUrl).toBe('https://cdn.discordapp.com/embed/avatars/4.png')
  })

  it.each([
    [404, { code: 10007 }], [404, { code: 10004 }], [503, {}],
    [200, { user: { ...user, id: '100000000000000052' } }],
    [200, { user: { id: subject, username: 'partial' } }],
  ] as const)('preserves the last profile and access on %s %j', async (status, body) => {
    const id = await addMember()
    vi.stubGlobal('fetch',async () => Response.json(body,{ status }))
    await refreshOneMemberProfile(db)
    expect(await stored(id)).toMatchObject({ display_name: 'previous',profile_image_url: 'previous.png',status: 'active',role: 'admin' })
    const row = await db.query(`SELECT discord_profile_sync_after=(${nextDiscordProfileDay}) AS tomorrow FROM members WHERE id=$1`,[id])
    expect(row.rows[0].tomorrow).toBe(true)
  })

  it.each([true,false])('honors a 429 across memberships (global %s)', async (global) => {
    await addMember()
    await addMember(secondGuild)
    const fetcher = vi.fn(async () => Response.json({ retry_after: 420, global },{ status: 429 }))
    vi.stubGlobal('fetch',fetcher)
    await refreshOneMemberProfile(db)
    await refreshOneMemberProfile(db)
    expect(fetcher).toHaveBeenCalledTimes(1)
    const rows = await db.query(`SELECT provider FROM notification_provider_controls WHERE global_rate_limited_until >= now()+interval '419 seconds' ORDER BY provider`)
    expect(rows.rows.map(row => row.provider)).toEqual(global ? ['discord','discord-member-profile'] : ['discord-member-profile'])
  })

  it('keeps an enrollment update that supersedes an in-flight lease and skips inactive members', async () => {
    const id = await addMember()
    const late = vi.fn(async () => {
      await db.query(`UPDATE members SET display_name='fresh',discord_profile_sync_after=now()+interval '1 hour' WHERE id=$1`,[id])
      return { subject, displayName: 'stale',profileImageUrl: 'stale.png' }
    })
    await refreshOneMemberProfile(db,undefined,late)
    expect((await stored(id)).display_name).toBe('fresh')
    await db.query("UPDATE members SET discord_profile_sync_after=NULL,status='inactive' WHERE id=$1",[id])
    await refreshOneMemberProfile(db,undefined,late)
    expect(late).toHaveBeenCalledTimes(1)
  })
})
