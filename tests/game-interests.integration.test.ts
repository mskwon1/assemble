import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { interestGame, listInterestGames, setInterest } from '../src/modules/games/interests.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
const pool = new Pool({ connectionString })

type Member = { readonly id: string }

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release() }
}

async function reset(): Promise<void> {
  await db((client) => client.query('TRUNCATE game_interests, steam_games, members, account, session, verification, "user" CASCADE').then(() => undefined))
}

async function member(name: string, { profileImageUrl, status = 'active' }: { readonly profileImageUrl?: string; readonly status?: string } = {}): Promise<Member> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const created = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name,profile_image_url,status) VALUES ($1,$2,$3,$4,$5) RETURNING id', [userId, `subject-${userId}`, name, profileImageUrl ?? null, status])
    return { id: created.rows[0]!.id }
  })
}

async function game(appId: number, name: string, tags: readonly unknown[] = []): Promise<void> {
  await db(async (client) => {
    await client.query('INSERT INTO steam_games (app_id,name,community_tags) VALUES ($1,$2,$3::jsonb)', [appId, name, JSON.stringify(tags)])
  })
}

beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
beforeEach(reset)
afterAll(async () => { await reset(); await pool.end() })

describe('game interests (real PostgreSQL)', () => {
  it('keeps one interest per member and exposes active interested members without identifiers', async () => {
    const viewer = await member('viewer', { profileImageUrl: 'https://cdn.example/viewer.png' })
    const friend = await member('friend')
    await game(413150, 'Stardew Valley', [{ id: 3859, name: '멀티플레이어' }])
    await db((client) => client.query('INSERT INTO steam_game_search_metadata (app_id,korean_name,aliases) VALUES (413150,$1,$2)', ['스타듀 밸리', ['스타듀']]).then(() => undefined))

    await expect(Promise.all([setInterest(viewer.id, 413150, true), setInterest(viewer.id, 413150, true)])).resolves.toEqual([
      expect.objectContaining({ appId: 413150, interested: true, interestCount: 1, interestedMembers: [{ displayName: 'viewer', profileImageUrl: 'https://cdn.example/viewer.png' }], localizedName: '스타듀 밸리', tags: [{ id: 3859, name: '멀티플레이어' }] }),
      expect.objectContaining({ interested: true, interestCount: 1 }),
    ])
    await setInterest(friend.id, 413150, true)

    const detail = await interestGame(viewer.id, 413150)
    expect(detail).toEqual(expect.objectContaining({
      appId: 413150,
      interested: true,
      interestCount: 2,
      interestedMembers: [
        { displayName: 'friend', profileImageUrl: null },
        { displayName: 'viewer', profileImageUrl: 'https://cdn.example/viewer.png' },
      ],
    }))
    expect(Object.keys(detail!.interestedMembers[0]!).sort()).toEqual(['displayName', 'profileImageUrl'])
    await expect(listInterestGames(viewer.id)).resolves.toEqual([expect.objectContaining({ appId: 413150, interestCount: 2, interested: true, interestedMembers: [
      { displayName: 'friend', profileImageUrl: null },
      { displayName: 'viewer', profileImageUrl: 'https://cdn.example/viewer.png' },
    ] })])
    await expect(setInterest(viewer.id, 413150, false)).resolves.toMatchObject({ interested: false, interestCount: 1, interestedMembers: [{ displayName: 'friend', profileImageUrl: null }] })
    await expect(setInterest(friend.id, 413150, false)).resolves.toMatchObject({ interested: false, interestCount: 0 })
    await expect(listInterestGames(viewer.id)).resolves.toEqual([])
  })

  it('retains per-source foreign keys and merges older Minecraft selections', async () => {
    const viewer = await member('viewer')
    await expect(setInterest(viewer.id, -1, true)).resolves.toMatchObject({ interested: true, officialUrl: expect.stringContaining('minecraft.net') })
    await expect(interestGame(viewer.id, -2)).resolves.toMatchObject({ appId: -1, interested: true })
    await expect(setInterest(viewer.id, -987654, true)).rejects.toThrow('Game is unavailable')
    await db(async client => {
      await client.query('BEGIN')
      try {
        const insert = 'INSERT INTO game_interests(member_id,app_id) VALUES($1,$2)'
        for (const missing of [-987654, 987654, 0]) {
          await client.query('SAVEPOINT invalid')
          await expect(client.query(insert, [viewer.id, missing])).rejects.toMatchObject({ code: missing === 0 ? '23514' : '23503' })
          await client.query('ROLLBACK TO invalid')
        }
        await client.query('DELETE FROM curated_games WHERE app_id=-1')
        expect((await client.query('SELECT 1 FROM game_interests WHERE member_id=$1', [viewer.id])).rowCount).toBe(0)
        await client.query("INSERT INTO events(game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes) VALUES(-3,$1,'undecided',2,4,60)", [viewer.id])
        await expect(client.query('DELETE FROM curated_games WHERE app_id=-3')).rejects.toMatchObject({ code: '23503' })
      } finally { await client.query('ROLLBACK') }
    })
  })

  it('moves existing Bedrock events and preserves each member’s earliest interest', async () => {
    const both = await member('both')
    const bedrock = await member('bedrock')
    const migration = await readFile(new URL('../drizzle/0029_unify_minecraft_covers.sql', import.meta.url), 'utf8')
    await db(async client => {
      await client.query('BEGIN')
      try {
        await client.query("INSERT INTO curated_games(app_id,name,aliases,official_url) VALUES(-2,'베드락',ARRAY['Bedrock'],'https://www.minecraft.net/')")
        await client.query("INSERT INTO game_interests(member_id,app_id,created_at) VALUES($1,-1,'2026-01-02'),($1,-2,'2026-01-01'),($2,-2,'2026-01-03')", [both.id,bedrock.id])
        const event = await client.query("INSERT INTO events(game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes) VALUES(-2,$1,'undecided',2,4,60) RETURNING id", [both.id])
        await client.query(migration)
        expect((await client.query('SELECT game_app_id FROM events WHERE id=$1',[event.rows[0].id])).rows[0].game_app_id).toBe(-1)
        expect((await client.query("SELECT app_id,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day FROM game_interests ORDER BY created_at")).rows).toEqual([
          { app_id: -1, day: '2026-01-01' }, { app_id: -1, day: '2026-01-03' },
        ])
        expect((await client.query('SELECT 1 FROM curated_games WHERE app_id=-2')).rowCount).toBe(0)
      } finally { await client.query('ROLLBACK') }
    })
  })

  it('does not count inactive member interests and rejects games outside the catalog', async () => {
    const viewer = await member('viewer')
    const inactive = await member('inactive', { status: 'inactive' })
    await game(730, 'Counter-Strike')
    await db((client) => client.query('INSERT INTO game_interests (member_id,app_id) VALUES ($1,730)', [inactive.id]).then(() => undefined))

    await expect(interestGame(viewer.id, 730)).resolves.toMatchObject({ interestCount: 0, interested: false, interestedMembers: [], tags: [] })
    await expect(listInterestGames(viewer.id)).resolves.toEqual([])
    await expect(setInterest(viewer.id, 999999, true)).rejects.toThrow('Game is unavailable')
  })

  it('keeps same-name members separate and removes a changed inactive member from current interests', async () => {
    const viewer = await member('viewer')
    const first = await member('같은 이름', { profileImageUrl: 'https://cdn.example/first.png' })
    const second = await member('같은 이름', { profileImageUrl: 'https://cdn.example/second.png' })
    await game(440, 'Team Fortress 2')
    await db((client) => client.query('INSERT INTO game_interests (member_id,app_id) VALUES ($1,440),($2,440)', [first.id, second.id]).then(() => undefined))

    await expect(interestGame(viewer.id, 440)).resolves.toMatchObject({
      interestCount: 2,
      interestedMembers: expect.arrayContaining([
        { displayName: '같은 이름', profileImageUrl: 'https://cdn.example/first.png' },
        { displayName: '같은 이름', profileImageUrl: 'https://cdn.example/second.png' },
      ]),
    })
    await db((client) => client.query("UPDATE members SET status = 'inactive' WHERE id = $1", [first.id]).then(() => undefined))
    await expect(interestGame(viewer.id, 440)).resolves.toEqual(expect.objectContaining({
      interestCount: 1,
      interestedMembers: [{ displayName: '같은 이름', profileImageUrl: 'https://cdn.example/second.png' }],
    }))
  })
})
