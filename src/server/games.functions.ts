import { isCatalogGameId } from '../modules/games/catalog-id.js'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import type { CatalogCursor } from '../modules/games/service'
import { getRequest } from '@tanstack/react-start/server'

function queryValue(value: unknown): string {
  if (typeof value !== 'string') throw new Error('검색어를 입력하십시오.')
  const query = value.trim().normalize('NFC')
  if (query.length > 80) throw new Error('검색어는 80자 이하로 입력하십시오.')
  return query
}

function searchInput(value: unknown): { query: string; after?: CatalogCursor } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('검색어를 입력하십시오.')
  const query = queryValue(Reflect.get(value, 'query'))
  const after = Reflect.get(value, 'after')
  if (after === undefined) return { query }
  const count = (n: unknown) => n === null || typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2_147_483_647
  if (!after || typeof after !== 'object' || !isCatalogGameId(after.appId)
    || !(after.name === null || typeof after.name === 'string') || ![-1, 0, 1].includes(after.matchRank)
    || !count(after.reviewCount) || !count(after.currentPlayers)) throw new Error('다음 검색 위치가 올바르지 않습니다.')
  return { query, after: { appId: after.appId, name: after.name, matchRank: after.matchRank,
    reviewCount: after.reviewCount, currentPlayers: after.currentPlayers } }
}

export const searchGames = createServerFn({ method: 'GET' })
  .validator(searchInput)
  .handler(async ({ data }) => {
    const [{ getViewerForRequest }, { searchCatalogGames }] = await gamesModules()
    if (!(await getViewerForRequest(getRequest()))) throw new Error('An active member is required.')
    return searchCatalogGames(data.query, data.after)
  })

const gamesModules = createServerOnlyFn(() => Promise.all([
  import('./identity.functions.js'),
  import('../modules/games/service.js'),
]))
