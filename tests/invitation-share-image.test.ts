import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isCurrentWorkspaceIcon, partyWorkspaceIcon } from '../src/modules/identity/service'
import { shareImageResponse } from '../src/modules/discord/share-image.server'

vi.mock('../src/modules/identity/service', () => ({ isCurrentWorkspaceIcon: vi.fn(), partyWorkspaceIcon: vi.fn() }))
const guild = '600000000000100001'
const hash = 'ab'.repeat(16)
const template = readFileSync('src/assets/brand/invitation-share.png')
beforeEach(() => vi.mocked(isCurrentWorkspaceIcon).mockResolvedValue(true))
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

const eventId = '68334cd0-948c-4919-909a-62aa4a12c390'
const partyIcon = 'party-' + eventId + '.png'
const discordUrl = 'https://cdn.discordapp.com/icons/' + guild + '/' + hash + '.png?size=128'

it('returns only the server icon and rechecks the current party before using cached pixels', async () => {
  const icon = new PNG({ width: 64, height: 64 })
  icon.data.set([255, 32, 96, 255], 0)
  const fetcher = vi.fn(async () => new Response(new Uint8Array(PNG.sync.write(icon))))
  vi.stubGlobal('fetch', fetcher)
  vi.mocked(partyWorkspaceIcon).mockResolvedValue(discordUrl)
  const response = await shareImageResponse(partyIcon, false)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
  expect(response.headers.get('content-type')).toBe('image/png')
  expect(response.headers.has('location')).toBe(false)
  const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()))
  expect([png.width, png.height]).toEqual([64, 64])
  expect([...png.data.subarray(0, 4)]).toEqual([255, 32, 96, 255])
  const head = await shareImageResponse(partyIcon, true)
  expect(head.body).toBeNull()
  expect(head.headers.get('content-length')).toBe(response.headers.get('content-length'))
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(partyWorkspaceIcon).toHaveBeenCalledWith(eventId)
  vi.mocked(partyWorkspaceIcon).mockResolvedValueOnce(discordUrl.replace(hash, 'cd'.repeat(16)))
  await shareImageResponse(partyIcon, false)
  expect(fetcher).toHaveBeenCalledTimes(2)
  vi.mocked(partyWorkspaceIcon).mockResolvedValueOnce(null)
  expect((await shareImageResponse(partyIcon, false)).status).toBe(204)
  expect(partyWorkspaceIcon).toHaveBeenCalledTimes(4)
})

it('does not proxy arbitrary paths and returns no image for missing icons and upstream failures', async () => {
  const fetcher = vi.fn(async () => new Response('invalid PNG'))
  vi.stubGlobal('fetch', fetcher)
  expect((await shareImageResponse('party-invalid.png', false)).status).toBe(404)
  expect(partyWorkspaceIcon).not.toHaveBeenCalled()
  vi.mocked(partyWorkspaceIcon).mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce(discordUrl.replace(hash, '12'.repeat(16)))
  for (let i = 0; i < 3; i++) {
    const result = await shareImageResponse(partyIcon, false)
    expect(result.status).toBe(204)
    expect(result.body).toBeNull()
    expect(result.headers.get('cache-control')).toContain('no-store')
  }
  expect(fetcher).toHaveBeenCalledTimes(1)
})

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
