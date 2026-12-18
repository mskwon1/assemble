import { imageSize } from 'image-size'
import { findPartyCard } from './party-share.server.js'

const coverHosts = new Set([
  'shared.fastly.steamstatic.com', 'shared.akamai.steamstatic.com', 'cdn.akamai.steamstatic.com',
  'cdn.cloudflare.steamstatic.com', 'shared.cloudflare.steamstatic.com', 'store-images.s-microsoft.com',
  'gmedia.playstation.com', 'www.riotgames.com', 'www.nexongames.co.kr', 'rs.nxfs.nexon.com',
])
type ReadImage = (url: string, limit: number, timeout: number) => Promise<Buffer>
const cache = new Map<string, { bytes: Uint8Array; expires: number }>()

async function image(source: string | null, icon: boolean, read: ReadImage) {
  if (!source || source.length > 2048) return
  try {
    const url = new URL(source)
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return
    if (icon ? url.hostname !== 'cdn.discordapp.com' : !coverHosts.has(url.hostname)) return
    const data = await read(url.href, icon ? 256 * 1024 : 2 * 1024 * 1024, 2200)
    const png = data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    if (!png && (icon || data[0] !== 0xff || data[1] !== 0xd8)) return
    const { width, height, type } = imageSize(data)
    const max = icon ? 128 : 2400
    if (type !== (png ? 'png' : 'jpg') || !width || !height || width > max || height > max || width * height > 3_000_000) return
    return `data:image/${png ? 'png' : 'jpeg'};base64,${data.toString('base64')}`
  } catch { return }
}

export async function recruitmentImage(id: string, version: string, read: ReadImage) {
  const card = await findPartyCard(id)
  if (!card || card === 'cancelled' || card.version !== version) return
  const hit = cache.get(version)
  if (hit && hit.expires > Date.now()) return hit.bytes
  const [cover, icon, { renderPoster }] = await Promise.all([
    image(card.cover, false, read), image(card.icon, true, read), import('./party-poster.server.js'),
  ])
  const bytes = await renderPoster(card, cover, icon)
  if ((!card.cover || cover) && (!card.icon || icon)) {
    if (cache.size >= 12) cache.delete(cache.keys().next().value!)
    cache.set(version, { bytes, expires: Date.now() + 300_000 })
  }
  return bytes
}
