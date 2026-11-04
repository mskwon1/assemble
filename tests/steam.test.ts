import { describe, expect, it } from 'vitest'
import { parseSteamAppList, requestSteamPage, steamAppListRequest, SteamCatalogError } from '../src/modules/games/steam'

describe('Steam app-list adapter', () => {
  it('uses the documented public host, separate key, and URL-encoded input_json', () => {
    const request = steamAppListRequest('private-key', 570)
    expect(request.origin).toBe('https://api.steampowered.com')
    expect(request.pathname).toBe('/IStoreService/GetAppList/v1/')
    expect(request.searchParams.get('key')).toBe('private-key')
    expect(JSON.parse(request.searchParams.get('input_json') ?? '')).toEqual({
      include_dlc: false,
      include_games: true,
      include_hardware: false,
      include_software: false,
      include_videos: false,
      last_appid: 570,
      max_results: 10_000,
    })
  })

  it('accepts only the explicit adapter envelope and allows absent display metadata', () => {
    expect(parseSteamAppList({ response: { apps: [{ appid: 123 }, { appid: 570, name: 'Dota 2' }] } })).toEqual([
      { appId: 123, imageUrl: null, name: null },
      { appId: 570, imageUrl: null, name: 'Dota 2' },
    ])
    expect(() => parseSteamAppList({ response: {} })).toThrow(SteamCatalogError)
    expect(() => parseSteamAppList({ response: { apps: [{ appid: 0 }] } })).toThrow(SteamCatalogError)
    expect(() => parseSteamAppList({ response: { apps: [{ appid: 2_147_483_648 }] } })).toThrow(SteamCatalogError)
    expect(() => parseSteamAppList({ response: { apps: [{ appid: 20 }, { appid: 10 }] } })).toThrow(SteamCatalogError)
    expect(() => parseSteamAppList({ response: { apps: [{ appid: 20 }, { appid: 20 }] } })).toThrow(SteamCatalogError)
  })

  it('does not turn a provider failure into an empty result', async () => {
    await expect(requestSteamPage({ apiKey: 'test-key', fetcher: async () => new Response('', { status: 503 }) })).rejects.toThrow('503')
  })

  it('rejects a page that does not advance the requested cursor before persistence', async () => {
    await expect(requestSteamPage({ apiKey: 'test-key', lastAppId: 10, fetcher: async () => Response.json({ response: { apps: [{ appid: 10 }] } }) })).rejects.toThrow('did not advance')
  })
})
