import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

function queryValue(value: unknown): string {
  if (typeof value !== 'string') throw new Error('검색어를 입력하십시오.')
  const query = value.trim().normalize('NFC')
  if (query.length > 80) throw new Error('검색어는 80자 이하로 입력하십시오.')
  return query
}

function searchInput(value: unknown): { readonly query: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { query: queryValue(undefined) }
  return { query: queryValue(Reflect.get(value, 'query')) }
}

export const searchGames = createServerFn({ method: 'GET' })
  .validator(searchInput)
  .handler(async ({ data }) => {
    const [{ getViewerForRequest }, { searchCatalogGames }] = await gamesModules()
    if (!(await getViewerForRequest(getRequest()))) throw new Error('An active member is required.')
    return searchCatalogGames(data.query)
  })

const gamesModules = createServerOnlyFn(() => Promise.all([
  import('./identity.functions.js'),
  import('../modules/games/service.js'),
]))
