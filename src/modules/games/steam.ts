const steamAppListUrl = 'https://api.steampowered.com/IStoreService/GetAppList/v1/'
const maximumPostgresInteger = 2_147_483_647

export type SteamGame = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly name: string | null
}

export class SteamCatalogError extends Error {}

function steamAppId(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= maximumPostgresInteger ? value : undefined
}

function optionalText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

export function steamAppListRequest(apiKey: string, lastAppId?: number, pageSize = 10_000): URL {
  if (!apiKey) throw new SteamCatalogError('STEAM_API_KEY is required to synchronize games.')
  const input = {
    include_dlc: false,
    include_games: true,
    include_hardware: false,
    include_software: false,
    include_videos: false,
    last_appid: lastAppId,
    max_results: pageSize,
  }
  const url = new URL(steamAppListUrl)
  url.searchParams.set('key', apiKey)
  url.searchParams.set('input_json', JSON.stringify(input))
  return url
}

export function parseSteamAppList(value: unknown, lastAppId?: number): readonly SteamGame[] {
  if (!value || typeof value !== 'object' || !('response' in value) || !value.response || typeof value.response !== 'object') {
    throw new SteamCatalogError('Steam returned an unsupported game list response.')
  }
  if (lastAppId !== undefined && !Array.isArray(value.response) && Object.keys(value.response).length === 0) return []
  const apps = (value.response as { readonly apps?: unknown }).apps
  if (!Array.isArray(apps)) throw new SteamCatalogError('Steam returned an unsupported game list response.')
  const games = apps.map((item) => {
    if (!item || typeof item !== 'object') throw new SteamCatalogError('Steam returned an invalid game entry.')
    const appId = steamAppId((item as { readonly appid?: unknown }).appid)
    if (!appId) throw new SteamCatalogError('Steam returned an invalid game entry.')
    return {
      appId,
      name: optionalText((item as { readonly name?: unknown }).name),
      imageUrl: optionalText((item as { readonly image_url?: unknown }).image_url),
    }
  })
  for (let index = 1; index < games.length; index += 1) {
    if (games[index - 1]!.appId >= games[index]!.appId) throw new SteamCatalogError('Steam returned an unordered game list response.')
  }
  return games
}

export async function requestSteamPage({ apiKey, fetcher = fetch, lastAppId, signal, pageSize }: { readonly pageSize?: number; readonly apiKey: string; readonly fetcher?: typeof fetch; readonly lastAppId?: number; readonly signal?: AbortSignal }): Promise<readonly SteamGame[]> {
  const timeout = AbortSignal.timeout(10_000)
  const response = await fetcher(steamAppListRequest(apiKey, lastAppId, pageSize), {
    headers: { accept: 'application/json' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw new SteamCatalogError(`Steam game list request failed (${response.status}).`)
  const games = parseSteamAppList(await response.json(), lastAppId)
  if (lastAppId !== undefined && games.some((game) => game.appId <= lastAppId)) {
    throw new SteamCatalogError('Steam returned a game page that did not advance the cursor.')
  }
  return games
}
