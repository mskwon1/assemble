import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isCurrentWorkspaceIcon } from '../src/modules/identity/service'
import { shareImageResponse } from '../src/modules/discord/share-image.server'

vi.mock('../src/modules/identity/service', () => ({ isCurrentWorkspaceIcon: vi.fn() }))
const guild = '600000000000100001'
const hash = 'ab'.repeat(16)
const template = readFileSync('src/assets/brand/invitation-share.png')
beforeEach(() => vi.mocked(isCurrentWorkspaceIcon).mockResolvedValue(true))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

it('composes the guild icon inside the social card and reuses the rendered PNG', async () => {
  const icon = new PNG({ width: 64, height: 64 })
  for (let at = 0; at < icon.data.length; at += 4) icon.data.set([255, 32, 96, 255], at)
  const fetcher = vi.fn(async () => new Response(new Uint8Array(PNG.sync.write(icon))))
  vi.stubGlobal('fetch', fetcher)
  const card = 'v1-' + guild + '-' + hash + '.png'
  const response = await shareImageResponse(card, false)
  const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()))
  expect([png.width, png.height]).toEqual([1200, 630])
  const offset = (229 * png.width + 1005) * 4
  expect([...png.data.subarray(offset, offset + 4)]).toEqual([255, 32, 96, 255])
  expect(fetcher).toHaveBeenCalledWith('https://cdn.discordapp.com/icons/' + guild + '/' + hash + '.png?size=128', expect.anything())
  const head = await shareImageResponse(card, true)
  expect(head.headers.get('content-length')).toBe(response.headers.get('content-length'))
  expect(head.body).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('returns the original brand artwork for unknown or unavailable icons', async () => {
  const card = 'v1-' + guild + '-' + 'ef'.repeat(16) + '.png'
  const fetcher = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetcher)
  vi.mocked(isCurrentWorkspaceIcon).mockResolvedValueOnce(false)
  expect(Buffer.from(await (await shareImageResponse(card, false)).arrayBuffer()).equals(template)).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
  expect(Buffer.from(await (await shareImageResponse(card, false)).arrayBuffer()).equals(template)).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect((await shareImageResponse('invalid.png', false)).status).toBe(404)
})
