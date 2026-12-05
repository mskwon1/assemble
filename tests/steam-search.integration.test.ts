import { Pool, type PoolClient, type QueryResultRow } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { autocompleteGames } from '../src/modules/discord/commands/production.server.js'
import { searchCatalogGames, searchCatalogGamesWith } from '../src/modules/games/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function rows<T extends QueryResultRow>(sql: string, values: readonly unknown[] = []): Promise<readonly T[]> {
  return withClient(async (client) => (await client.query<T>(sql, [...values])).rows)
}

async function seedGame({ aliases = [], appId, checkedAt, currentPlayers, koreanName, name }: {
  readonly aliases?: readonly string[]
  readonly appId: number
  readonly checkedAt?: Date | null
  readonly currentPlayers?: number | null
  readonly koreanName?: string
  readonly name: string
}): Promise<void> {
  await rows('INSERT INTO steam_games (app_id, name) VALUES ($1, $2)', [appId, name])
  if (koreanName) {
    await rows(
      'INSERT INTO steam_game_search_metadata (app_id, korean_name, aliases, current_players, popularity_checked_at) VALUES ($1, $2, $3, $4, $5)',
      [appId, koreanName, aliases, currentPlayers ?? null, checkedAt ?? null],
    )
  }
}

describe('Steam catalog search', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => { await rows('TRUNCATE steam_games CASCADE') })
  afterAll(async () => { await rows('TRUNCATE steam_games CASCADE') })

  it('finds managed Korean names and aliases alongside untracked English catalog names', async () => {
    const now = new Date()
    await seedGame({ appId: 413150, name: 'Stardew Valley', koreanName: '스타듀 밸리', aliases: ['스타듀', '스\u00a0타\u3000듀'], currentPlayers: 7, checkedAt: now })
    await seedGame({ appId: 900001, name: 'Untracked Game' })

    await withClient(async (client) => {
      await expect(searchCatalogGamesWith(client, ' 스타 듀 ')).resolves.toMatchObject([{ appId: 413150, localizedName: '스타듀 밸리', currentPlayers: 7 }])
      await expect(searchCatalogGamesWith(client, '스\u3000타\u00a0듀')).resolves.toMatchObject([{ appId: 413150 }])
      await expect(searchCatalogGamesWith(client, 'untracked')).resolves.toEqual([{ appId: 900001, imageUrl: null, name: 'Untracked Game' }])
    })
  })

  it('ranks unified Minecraft before Steam spin-offs and resolves Korean aliases', async () => {
    await seedGame({ appId: 900004, name: 'Minecraft Dungeons', currentPlayers: 400, checkedAt: new Date() })
    await withClient(async client => {
      for (const query of ['마크', 'Minecraft', '마인크래프트']) {
        const games = await searchCatalogGamesWith(client, query)
        expect(games[0]).toMatchObject({ appId: -1, name: '마인크래프트' })
        expect(games.filter(game => game.appId < 0)).toHaveLength(1)
        expect(games[0]?.officialUrl).toContain('minecraft.net')
        expect(games[0]?.reviewCount).toBeUndefined()
      }
      const { games } = await searchCatalogGames('Minecraft')
      const first = games[0]!
      const remaining = await searchCatalogGames('Minecraft', { matchRank: -1, name: first.name, appId: first.appId, reviewCount: null, currentPlayers: null })
      expect(remaining.games).toEqual(games.slice(1))
      expect((await autocompleteGames(client, '자바')).map(choice => choice.value)).toEqual(['-1'])
      expect((await autocompleteGames(client, '베드락')).map(choice => choice.value)).toEqual(['-1'])
      expect((await autocompleteGames(client, '롤토체스')).map(choice => choice.value)).toEqual(['-5'])
    })
  })

  it('treats percent and underscore literally, not as SQL wildcards', async () => {
    await seedGame({ appId: 900002, name: '100%_Game' })
    await seedGame({ appId: 900003, name: '100AAAGame' })

    await withClient(async (client) => {
      await expect(searchCatalogGamesWith(client, '%_')).resolves.toEqual([{ appId: 900002, imageUrl: null, name: '100%_Game' }])
    })
  })

  it('finds canonically equivalent game titles, localized names and aliases in the same order', async () => {
    const nfd = '스'.normalize('NFD')
    await seedGame({ appId: 901001, name: nfd + '팀' })
    await seedGame({ appId: 901002, name: 'Alpha', koreanName: '스타' })
    await seedGame({ appId: 901003, name: 'Beta', koreanName: '베타', aliases: [nfd + '타'] })

    await withClient(async (client) => {
      const games = await searchCatalogGamesWith(client, '스')
      expect(games.filter(game => game.appId > 0).map(game => game.appId)).toEqual([901002, 901003, 901001])
      expect(games.find(game => game.appId === 901001)?.name).toBe(nfd + '팀')
      expect(await searchCatalogGamesWith(client, nfd)).toEqual(games)
      expect((await autocompleteGames(client, nfd)).map(choice => choice.value)).toEqual(games.map(game => String(game.appId)))
    })
  })

  it('orders every matching candidate by fresh player count before limiting and keeps unknown values searchable', async () => {
    const now = new Date()
    for (let index = 1; index <= 21; index += 1) {
      await seedGame({ appId: 910000 + index, name: `Match ${String(index).padStart(2, '0')}`, koreanName: `매치 ${index}`, currentPlayers: index === 21 ? 500 : index, checkedAt: now })
    }
    await seedGame({ appId: 910100, name: 'Match Unmeasured', koreanName: '매치 미측정' })
    await seedGame({ appId: 910101, name: 'Match Zero', koreanName: '매치 영', currentPlayers: 0, checkedAt: now })
    await seedGame({ appId: 910102, name: 'Match Stale', koreanName: '매치 오래됨', currentPlayers: 9999, checkedAt: new Date(now.getTime() - 6 * 60 * 60 * 1000 - 1) })
    await seedGame({ appId: 910103, name: 'Match Future', koreanName: '매치 미래', currentPlayers: 9998, checkedAt: new Date(now.getTime() + 60_000) })

    await withClient(async (client) => {
      const matches = await searchCatalogGamesWith(client, 'match')
      expect(matches).toHaveLength(20)
      expect(matches[0]).toMatchObject({ appId: 910021, currentPlayers: 500 })
      expect(matches.map((game) => game.appId)).not.toContain(910001)
      expect((await searchCatalogGamesWith(client, 'Match Unmeasured'))[0]).toEqual({ appId: 910100, imageUrl: null, name: 'Match Unmeasured', localizedName: '매치 미측정' })
      expect((await searchCatalogGamesWith(client, 'Match Zero'))[0]).toMatchObject({ appId: 910101, currentPlayers: 0 })
      expect((await searchCatalogGamesWith(client, 'Match Stale'))[0]).toEqual({ appId: 910102, imageUrl: null, name: 'Match Stale', localizedName: '매치 오래됨' })
      expect((await searchCatalogGamesWith(client, 'Match Future'))[0]).toEqual({ appId: 910103, imageUrl: null, name: 'Match Future', localizedName: '매치 미래' })
    })
  })

  it('returns featured games and freshly measured Steam games for an empty search and uses deterministic tie breaks', async () => {
    const now = new Date()
    await seedGame({ appId: 920002, name: 'Beta', koreanName: '베타', currentPlayers: 4, checkedAt: now })
    await seedGame({ appId: 920001, name: 'Alpha', koreanName: '알파', currentPlayers: 4, checkedAt: now })
    await seedGame({ appId: 920003, name: 'Unknown', koreanName: '미측정' })

    await withClient(async (client) => {
      const games = await searchCatalogGamesWith(client, '   ')
      expect(games.slice(0, 2).map(game => game.appId).sort()).toEqual([-1, -3])
      expect(games.slice(2)).toEqual([
        { appId: 920001, imageUrl: null, name: 'Alpha', localizedName: '알파', currentPlayers: 4 },
        { appId: 920002, imageUrl: null, name: 'Beta', localizedName: '베타', currentPlayers: 4 },
      ])
    })
  })

  it('uses the shared ordering and bilingual labels for Discord autocomplete', async () => {
    const now = new Date()
    await seedGame({ appId: 930001, name: 'Stardew Valley', koreanName: '스타듀 밸리', aliases: ['스타듀'], currentPlayers: 100, checkedAt: now })
    await seedGame({ appId: 930002, name: 'Starbound', koreanName: '스타바운드', aliases: ['스타'], currentPlayers: 1, checkedAt: now })

    await withClient(async (client) => {
      await expect(autocompleteGames(client, '스타')).resolves.toEqual([
        { name: '스타듀 밸리 · Stardew Valley (930001)', value: '930001' },
        { name: '스타바운드 · Starbound (930002)', value: '930002' },
      ])
    })
  })

  it('uses published Korean titles, managed aliases and review counts in the shared ranking', async () => {
    await seedGame({ appId: 931001, name: 'Hero Cleanup', koreanName: '히어로', aliases: ['청소왕'] })
    await seedGame({ appId: 931002, name: 'Hero Toy' })
    await seedGame({ appId: 931003, name: 'Superhero Forever' })
    await rows(`INSERT INTO steam_kr_store_items(app_id,store_name,review_count,checked_at)
      VALUES (931001,'영웅 청소부',18200,now()),(931002,NULL,0,now()),(931003,NULL,90000,now())`)
    await withClient(async client => {
      for (const query of ['영웅','히어로','청소왕']) {
        expect(await searchCatalogGamesWith(client, query)).toMatchObject([{ appId: 931001, localizedName: '영웅 청소부' }])
      }
      expect((await searchCatalogGamesWith(client, 'hero')).map(g=>g.appId)).toEqual([931001,931002,931003])
      expect((await autocompleteGames(client, 'hero')).map(g=>g.value)).toEqual(['931001','931002','931003'])
    })
  })

  it('caps Discord labels while retaining the selected app id value', async () => {
    const now = new Date()
    await seedGame({ appId: 940001, name: 'A'.repeat(120), koreanName: '긴 이름 게임', currentPlayers: 1, checkedAt: now })

    await withClient(async (client) => {
      const choices = await autocompleteGames(client, '긴 이름')
      expect(choices).toHaveLength(1)
      expect(choices[0]?.name).toHaveLength(100)
      expect(choices[0]?.value).toBe('940001')
    })
  })
})
