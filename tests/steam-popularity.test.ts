import { describe, expect, it } from 'vitest'
import { Client } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'
import { claimPopularityRefresh, completePopularityRefresh } from '../src/modules/games/popularity.server'
import { seedGameSearchMetadata } from '../src/modules/games/search-metadata'
import { requestCurrentPlayers } from '../src/modules/games/popularity.server'

describe('Steam concurrent-player adapter', () => {
  it('uses the public documented endpoint and parses a valid count', async () => {
    let request: URL | undefined
    await expect(requestCurrentPlayers({ appId: 413150, fetcher: async (input) => { request = new URL(String(input)); return Response.json({ response: { result: 1, player_count: 42 } }) } })).resolves.toEqual({ kind: 'ok', players: 42 })
    expect(request?.origin).toBe('https://api.steampowered.com')
    expect(request?.pathname).toBe('/ISteamUserStats/GetNumberOfCurrentPlayers/v1/')
    expect(request?.searchParams.get('appid')).toBe('413150')
  })

  it('rejects invalid ids and provider bodies before persistence', async () => {
    await expect(requestCurrentPlayers({ appId: 0 })).rejects.toThrow('app id')
    await expect(requestCurrentPlayers({ appId: 413150, fetcher: async () => Response.json({ response: { result: 1, player_count: 2_147_483_648 } }) })).rejects.toThrow('unsupported')
  })

  it('turns 429 into a bounded rate-limit signal', async () => {
    await expect(requestCurrentPlayers({ appId: 413150, fetcher: async () => new Response('', { headers: { 'retry-after': '1' }, status: 429 }) })).resolves.toEqual({ kind: 'rate-limited', retryAfterMilliseconds: 15 * 60 * 1000 })
  })
})

describe('Steam popularity persistence', () => {
  const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })

  async function withClient<T>(operation: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client({ connectionString })
    await client.connect()
    try { return await operation(client) } finally { await client.end() }
  }

  it('seeds only catalog games, claims once, and preserves a cached value on a rate limit', async () => {
    await migrateDatabase({ purpose: 'test' })
    await withClient(async (client) => {
      await client.query('TRUNCATE steam_games CASCADE')
      await client.query("UPDATE steam_popularity_control SET next_request_at='epoch' WHERE id=1")
      await client.query("INSERT INTO steam_games (app_id,name) VALUES (413150,'Stardew Valley')")
      expect(await seedGameSearchMetadata(client)).toBe(1)
      const firstAt = new Date('2100-01-01T00:00:00Z')
      const first = await claimPopularityRefresh(client, firstAt)
      expect(first.kind).toBe('claimed')
      if (first.kind !== 'claimed') throw new Error('Expected a popularity claim.')
      await completePopularityRefresh(client, first, { kind: 'ok', players: 12 }, firstAt)
      await client.query("UPDATE steam_game_search_metadata SET next_check_at='epoch' WHERE app_id=413150")
      await client.query("UPDATE steam_popularity_control SET next_request_at='epoch' WHERE id=1")
      const secondAt = new Date('2100-01-01T01:00:00Z')
      const second = await claimPopularityRefresh(client, secondAt)
      if (second.kind !== 'claimed') throw new Error('Expected a second popularity claim.')
      await completePopularityRefresh(client, second, { kind: 'rate-limited', retryAfterMilliseconds: 900_000 }, secondAt)
      expect((await client.query('SELECT current_players,next_check_at FROM steam_game_search_metadata WHERE app_id=413150')).rows[0]).toMatchObject({ current_players: 12 })
      expect((await client.query("SELECT next_request_at > '2100-01-01T01:10:00Z' AS blocked FROM steam_popularity_control")).rows).toEqual([{ blocked: true }])
    })
  })
})
