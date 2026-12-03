import { Client, type QueryResultRow } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'
import { catalogGameByAppId, synchronizeSteamCatalogPage } from '../src/modules/games/service'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString
process.env.STEAM_API_KEY = 'test-steam-key'

function page(apps: readonly Record<string, unknown>[]): Response {
  return Response.json({ response: { apps } })
}

async function query<T extends QueryResultRow>(sql: string, values: readonly unknown[] = []): Promise<readonly T[]> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return (await client.query<T>(sql, [...values])).rows } finally { await client.end() }
}

async function resetSteam(): Promise<void> {
  await query('TRUNCATE steam_games CASCADE')
  await query('UPDATE steam_catalog_sync SET last_app_id = NULL, last_success_at = NULL, next_sync_at = NULL WHERE id = 1')
}

describe('Steam catalog synchronization', () => {
  beforeAll(async () => {
    await migrateDatabase({ purpose: 'test' })
    await resetSteam()
  })
  afterAll(resetSteam)

  it('upserts a page, permits absent display metadata, and completes on an empty page', async () => {
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 10, name: 'First' }, { appid: 20 }]) })).resolves.toBe('next')
    expect(await query<{ readonly appId: number; readonly name: string | null }>('SELECT app_id AS "appId", name FROM steam_games ORDER BY app_id')).toEqual([{ appId: 10, name: 'First' }, { appId: 20, name: null }])
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([]) })).resolves.toBe('complete')
    await expect(catalogGameByAppId(10)).resolves.toEqual({ appId: 10, imageUrl: null, name: 'First' })
    await expect(catalogGameByAppId(0)).resolves.toBeUndefined()
    const state = await query<{ readonly lastAppId: number | null; readonly nextSyncAt: Date | null }>('SELECT last_app_id AS "lastAppId", next_sync_at AS "nextSyncAt" FROM steam_catalog_sync')
    expect(state[0]?.lastAppId).toBeNull()
    expect(state[0]?.nextSyncAt).toBeInstanceOf(Date)
  })

  it('preserves the cursor and cache when a page fails, then resumes from the saved cursor', async () => {
    await resetSteam()
    await synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 30, name: 'Resume' }]) })
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => new Response('', { status: 503 }) })).rejects.toThrow('503')
    expect(await query<{ readonly appId: number }>('SELECT app_id AS "appId" FROM steam_games')).toEqual([{ appId: 30 }])
    expect(await query<{ readonly lastAppId: number }>('SELECT last_app_id AS "lastAppId" FROM steam_catalog_sync')).toEqual([{ lastAppId: 30 }])
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 40, name: 'Resumed' }]) })).resolves.toBe('next')
  })

  it('rejects an invalid envelope and a non-advancing page without changing stored state', async () => {
    await resetSteam()
    await query('UPDATE steam_catalog_sync SET last_app_id = 50 WHERE id = 1')
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => Response.json({ response: { apps: null } }) })).rejects.toThrow('unsupported')
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 50, name: 'Duplicate' }]) })).rejects.toThrow('did not advance')
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 52, name: 'Later' }, { appid: 51, name: 'Earlier' }]) })).rejects.toThrow('unordered')
    expect(await query<{ readonly count: string; readonly lastAppId: number }>('SELECT count(*) AS count, (SELECT last_app_id FROM steam_catalog_sync) AS "lastAppId" FROM steam_games')).toEqual([{ count: '0', lastAppId: 50 }])
  })

  it('finishes a resumed catalog when Steam returns an empty terminal response', async () => {
    await resetSteam()
    await query('UPDATE steam_catalog_sync SET last_app_id=50 WHERE id=1')
    expect(await synchronizeSteamCatalogPage({ fetcher: async () => Response.json({ response: {} }) })).toBe('complete')
    expect(await query('SELECT last_app_id, last_success_at IS NOT NULL AS completed FROM steam_catalog_sync')).toEqual([{ last_app_id: null, completed: true }])
  })

  it('starts the next due cycle from the first page and refreshes existing metadata', async () => {
    await resetSteam()
    await query("INSERT INTO steam_games (app_id, name) VALUES (70, 'Before')")
    await query("UPDATE steam_catalog_sync SET next_sync_at = now() - interval '1 second' WHERE id = 1")
    await synchronizeSteamCatalogPage({ fetcher: async () => page([{ appid: 70, name: 'After' }]) })
    expect(await query<{ readonly name: string }>('SELECT name FROM steam_games WHERE app_id = 70')).toEqual([{ name: 'After' }])
  })

  it('fences a delayed first page after another worker completes the same scan', async () => {
    await resetSteam()
    let release: ((response: Response) => void) | undefined
    const delayed = new Promise<Response>((resolve) => { release = resolve })
    let beginFetch!: () => void
    const fetchStarted = new Promise<void>((resolve) => { beginFetch = resolve })
    const first = synchronizeSteamCatalogPage({ fetcher: async () => {
      beginFetch()
      return delayed
    } })
    await fetchStarted
    await expect(synchronizeSteamCatalogPage({ fetcher: async () => page([]) })).resolves.toBe('complete')
    release?.(page([{ appid: 99, name: 'Stale' }]))
    await expect(first).rejects.toThrow('state changed')
    expect(await query<{ readonly count: string }>('SELECT count(*) AS count FROM steam_games')).toEqual([{ count: '0' }])
    expect(await query<{ readonly lastAppId: number | null; readonly nextSyncAt: Date | null }>('SELECT last_app_id AS "lastAppId", next_sync_at AS "nextSyncAt" FROM steam_catalog_sync')).toEqual([{ lastAppId: null, nextSyncAt: expect.any(Date) }])
  })

  it('leaves the sync row available to an independent PostgreSQL task while external HTTP is pending', async () => {
    await resetSteam()
    let beginFetch: (() => void) | undefined
    let release: ((response: Response) => void) | undefined
    const fetchStarted = new Promise<void>((resolve) => { beginFetch = resolve })
    const delayedResponse = new Promise<Response>((resolve) => { release = resolve })
    const synchronization = synchronizeSteamCatalogPage({ fetcher: async () => {
      beginFetch?.()
      return delayedResponse
    } })
    await fetchStarted

    const client = new Client({ connectionString })
    await client.connect()
    try {
      await client.query('BEGIN')
      await expect(client.query('SELECT id FROM steam_catalog_sync WHERE id = 1 FOR UPDATE NOWAIT')).resolves.toBeDefined()
      await client.query('ROLLBACK')
    } finally {
      await client.end()
    }

    release?.(page([]))
    await expect(synchronization).resolves.toBe('complete')
  })
})
