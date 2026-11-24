import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { refreshCommunityTags } from '../src/modules/games/community-tags.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
const now = new Date('2099-01-01T00:00:00Z')

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release() }
}

async function insertGame(appId: number): Promise<void> {
  await db((client) => client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [appId, 'Tag fixture']))
}

function fixtureFetcher(input: RequestInfo | URL): Promise<Response> {
  const url = new URL(String(input))
  if (url.origin === 'https://store.steampowered.com') return Promise.resolve(Response.json([{ tagid: 3859, name: '멀티플레이어' }]))
  return Promise.resolve(Response.json({ response: { store_items: [{ appid: 413150, success: 1, tags: [{ tagid: 3859, weight: 780 }] }] } }))
}

describe('Steam community tag cache', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => { await db((client) => client.query('TRUNCATE steam_games CASCADE')) })
  afterAll(async () => { await db((client) => client.query('TRUNCATE steam_games CASCADE')); await pool.end() })

  it('stores a successful snapshot and reuses it before seven days', async () => {
    await insertGame(413150)
    const original = process.env.DATABASE_URL
    process.env.DATABASE_URL = connectionString
    try {
      await expect(refreshCommunityTags(413150, { fetcher: fixtureFetcher, now })).resolves.toEqual([{ id: 3859, name: '멀티플레이어' }])
      await expect(refreshCommunityTags(413150, { fetcher: async () => { throw new Error('should not request') }, now: new Date(now.getTime() + 1_000) })).resolves.toEqual([{ id: 3859, name: '멀티플레이어' }])
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = original
    }
  })

  it('keeps the last valid snapshot and defers a failed refresh', async () => {
    await insertGame(413150)
    await db((client) => client.query("UPDATE steam_games SET community_tags=$1::jsonb,community_tags_checked_at=$2", [JSON.stringify([{ id: 3859, name: '멀티플레이어' }]), new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000)]))
    const original = process.env.DATABASE_URL
    process.env.DATABASE_URL = connectionString
    try {
      await expect(refreshCommunityTags(413150, { fetcher: async () => { throw new Error('Steam unavailable') }, now })).resolves.toEqual([{ id: 3859, name: '멀티플레이어' }])
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = original
    }
    expect((await db((client) => client.query('SELECT community_tags,community_tags_retry_at > $1 AS deferred FROM steam_games WHERE app_id=413150', [now]))).rows).toEqual([{ community_tags: [{ id: 3859, name: '멀티플레이어' }], deferred: true }])
  })

  it('does not let an expired claimant overwrite a newer tag snapshot', async () => {
    await insertGame(413150)
    let resolveFirst: ((response: Response) => void) | undefined
    let startedFirst: (() => void) | undefined
    const firstItem = new Promise<Response>((resolve) => { resolveFirst = resolve })
    const firstStarted = new Promise<void>((resolve) => { startedFirst = resolve })
    const original = process.env.DATABASE_URL
    process.env.DATABASE_URL = connectionString
    try {
      const first = refreshCommunityTags(413150, {
        now,
        fetcher: async (input) => {
          const url = new URL(String(input))
          if (url.origin === 'https://store.steampowered.com') return Response.json([{ tagid: 3859, name: '멀티플레이어' }])
          startedFirst!()
          return firstItem
        },
      })
      await firstStarted
      const secondTags = await refreshCommunityTags(413150, {
        now: new Date(now.getTime() + 31_000),
        fetcher: async (input) => {
          const url = new URL(String(input))
          if (url.origin === 'https://store.steampowered.com') return Response.json([{ tagid: 3859, name: '멀티플레이어' }])
          return Response.json({ response: { store_items: [{ appid: 413150, success: 1, tags: [] }] } })
        },
      })
      resolveFirst!(Response.json({ response: { store_items: [{ appid: 413150, success: 1, tags: [{ tagid: 3859, weight: 900 }] }] } }))
      await expect(first).resolves.toEqual(secondTags)
      expect(secondTags).toEqual([])
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = original
    }
  })
})
