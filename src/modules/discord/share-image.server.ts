import { PNG } from 'pngjs'
import { guildIconUrl } from '../../lib/guild-icon.js'
import { isCurrentWorkspaceIcon, partyWorkspaceIcon } from '../identity/service.js'
import template from '../../assets/brand/invitation-share.png?inline'

const base = () => Buffer.from(template.slice(template.indexOf(',') + 1), 'base64')
const cache = new Map<string, Buffer>()
const iconCache = new Map<string, Buffer>()
const imageLimit = 256 * 1024

async function readImageBytes(url: string, limit: number, timeout: number) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(timeout) })
  const reader = response.body?.getReader()
  if (!response.ok || !reader) throw new Error('Image unavailable')
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) { await reader.cancel(); throw new Error('Oversized image') }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

async function readIcon(url: string): Promise<PNG> {
  const bytes = await readImageBytes(url, imageLimit, 3000)
  if (bytes.length < 33 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.toString('ascii', 12, 16) !== 'IHDR') throw new Error('Invalid icon')
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  if (!width || width > 128 || !height || height > 128) throw new Error('Invalid icon size')
  return PNG.sync.read(bytes)
}

function compose(icon: PNG) {
  const image = PNG.sync.read(base())
  const radius = 65, border = 5
  for (let y = -radius; y < radius; y++) {
    for (let x = -radius; x < radius; x++) {
      const distance = Math.hypot(x + 0.5, y + 0.5)
      if (distance >= radius) continue
      const edge = Math.min(1, radius - distance)
      const inner = radius - border
      const at = ((y + 229) * image.width + x + 1005) * 4
      const sx = Math.min(icon.width - 1, Math.max(0, Math.floor((x + inner) * icon.width / (2 * inner))))
      const sy = Math.min(icon.height - 1, Math.max(0, Math.floor((y + inner) * icon.height / (2 * inner))))
      const from = (sy * icon.width + sx) * 4
      const opacity = Math.max(0, Math.min(1, inner - distance)) * icon.data[from + 3]! / 255
      for (let c = 0; c < 3; c++) {
        const inside = icon.data[from + c]! * opacity + 255 * (1 - opacity)
        image.data[at + c] = Math.round(inside * edge + image.data[at + c]! * (1 - edge))
      }
    }
  }
  return PNG.sync.write(image)
}

async function partyIconResponse(eventId: string, head: boolean) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex',
  })
  try {
    // Resolve on every request so a removed party cannot reuse an old image.
    const url = await partyWorkspaceIcon(eventId)
    if (url) {
      let icon = iconCache.get(url)
      if (!icon) {
        icon = PNG.sync.write(await readIcon(url))
        if (iconCache.size >= 16) iconCache.delete(iconCache.keys().next().value!)
        iconCache.set(url, icon)
      }
      headers.set('Content-Type', 'image/png')
      headers.set('Content-Length', String(icon.length))
      return new Response(head ? null : new Uint8Array(icon), { headers })
    }
  } catch { /* An optional image must not interrupt login or expose lookup errors. */ }
  return new Response(null, { status: 204, headers })
}

export async function shareImageResponse(card: string, head: boolean) {
  const recruit = /^recruit-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})-([\da-f]{16})\.png$/i.exec(card)
  if (recruit) {
    let bytes: Uint8Array | undefined
    try {
      const { recruitmentImage } = await import('./party-image.server.js')
      bytes = await recruitmentImage(recruit[1]!, recruit[2]!, readImageBytes)
    } catch { /* A preview must still work if the catalogue or renderer is unavailable. */ }
    const image = bytes ?? base()
    return new Response(head ? null : new Uint8Array(image), { headers: {
      'Content-Type': 'image/png', 'Content-Length': String(image.byteLength),
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
    } })
  }
  const party = /^party-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.png$/i.exec(card)
  if (party) return partyIconResponse(party[1]!, head)
  const match = /^v1-(\d{1,20})-((?:a_)?[a-f0-9]{32})\.png$/.exec(card)
  const url = match && guildIconUrl(match[1]!, match[2]!)
  if (!match || !url) return new Response(null, { status: 404 })
  let bytes = cache.get(card)
  if (!bytes) {
    const current = await isCurrentWorkspaceIcon(match[1]!, match[2]!)
    if (current) {
      try {
        bytes = compose(await readIcon(url))
        if (cache.size >= 8) cache.delete(cache.keys().next().value!)
        cache.set(card, bytes)
      } catch { /* A removed or temporarily unavailable icon falls back to the brand card. */ }
    }
  }
  const image = bytes ?? base()
  return new Response(head ? null : new Uint8Array(image), { headers: {
    'Content-Type': 'image/png', 'Content-Length': String(image.length),
    'Cache-Control': bytes ? 'public, max-age=86400' : 'public, max-age=60',
    'X-Content-Type-Options': 'nosniff',
  } })
}
