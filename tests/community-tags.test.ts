import { describe, expect, it, vi } from 'vitest'
import { parseSteamTagDictionary, parseSteamTagIds, requestSteamCommunityTags, steamTagItemsRequest } from '../src/modules/games/community-tags.server.js'

describe('Steam Korean community tags', () => {
  it('requests the Korean store item data and joins tag IDs in Steam order', async () => {
    const dictionary = parseSteamTagDictionary([{ tagid: 3859, name: '멀티플레이어' }, { tagid: 1685, name: '협동' }])
    let request: URL | undefined
    const tags = await requestSteamCommunityTags({
      appId: 413150,
      dictionary,
      fetcher: async (input) => {
        request = new URL(String(input))
        return Response.json({ response: { store_items: [{ appid: 413150, success: 1, tags: [{ tagid: 3859, weight: 780 }, { tagid: 1685, weight: 500 }, { tagid: 3859, weight: 1 }] }] } })
      },
    })
    expect(tags).toEqual([{ id: 3859, name: '멀티플레이어' }, { id: 1685, name: '협동' }])
    expect(request?.origin).toBe('https://api.steampowered.com')
    expect(request?.pathname).toBe('/IStoreBrowseService/GetItems/v1/')
    expect(JSON.parse(request?.searchParams.get('input_json') ?? '')).toEqual({
      ids: [{ appid: 413150 }],
      context: { language: 'koreana', country_code: 'KR' },
      data_request: { include_tag_count: 20 },
    })
  })

  it('accepts a real empty tag array and rejects unknown, malformed, or incomplete results', async () => {
    expect(parseSteamTagIds(413150, { response: { store_items: [{ appid: 413150, success: 1, tags: [] }] } })).toEqual([])
    expect(() => parseSteamTagIds(413150, { response: { store_items: [{ appid: 413150, success: 1, tags: [{ tagid: 'bad', weight: 1 }] }] } })).toThrow('unsupported')
    expect(() => parseSteamTagIds(413150, { response: { store_items: [] } })).toThrow('unsupported')
    expect(() => steamTagItemsRequest(0)).toThrow('unsupported')
    await expect(requestSteamCommunityTags({
      appId: 413150,
      dictionary: new Map(),
      fetcher: async () => Response.json({ response: { store_items: [{ appid: 413150, success: 1, tags: [{ tagid: 3859, weight: 780 }] }] } }),
    })).rejects.toThrow('incomplete')
  })

  it('uses the public request timeout signal', async () => {
    const timeout = new AbortController()
    const spy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    try {
      const request = requestSteamCommunityTags({
        appId: 413150,
        dictionary: new Map([[3859, '멀티플레이어']]),
        fetcher: async (_input, init) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timed out')), { once: true })),
      })
      timeout.abort()
      await expect(request).rejects.toThrow('timed out')
      expect(spy).toHaveBeenCalledWith(10_000)
    } finally {
      spy.mockRestore()
    }
  })
})
