import { Resvg, initWasm } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm?url&inline'
import font from '../../assets/og/NanumGothic-ExtraBold.ttf?inline'
import fox from '../../assets/brand/fox-logo.png?inline'
import type { PartyCardData } from './party-share.server.js'

const decode = (uri: string) => Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
const fontBytes = decode(font)
let ready: Promise<void> | undefined

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

// Conservative glyph widths for NanumGothic. Prefer word breaks on mixed titles.
function fit(value: string, units: number, last = true) {
  let count = 0, used = 0
  for (const ch of value) {
    const width = /[ilI.,:'!| ]/.test(ch) ? 0.36 : /[mwMW]/.test(ch) ? 1 : /[a-z0-9]/.test(ch) ? 0.65 : /[A-Z]/.test(ch) ? 0.82 : 1
    if (used + width > units) break
    count += ch.length
    used += width
  }
  if (count === value.length) return value
  if (last) return Array.from(value.slice(0, count)).slice(0, -1).join('').trimEnd() + '…'
  const space = value.lastIndexOf(' ', count)
  return value.slice(0, space > count / 2 ? space : count).trimEnd()
}

function heading(game: string) {
  const single = fit(game, 10) === game
  const size = single ? 55 : fit(game, 19) === game ? 48 : 40
  const first = fit(game, 550 / size, false)
  const second = fit(game.slice(first.length).trimStart(), 550 / size)
  return `<text x="585" y="${second ? 267 : 294}" font-size="${size}" fill="#fff">${escape(first)}</text>
    ${second ? `<text x="585" y="330" font-size="${size}" fill="#fff">${escape(second)}</text>` : ''}`
}

function rasterize(svg: InstanceType<typeof Resvg>) {
  try {
    const rendered = svg.render()
    try { return rendered.asPng() } finally { rendered.free() }
  } finally { svg.free() }
}

// Only the out-of-focus background needs a blur. At 1/5 scale the filter
// touches 1/25 as many pixels. The foreground still uses the source cover.
function blurredBackdrop(cover: string) {
  try {
    const pixels = rasterize(new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="240" height="126">
      <defs><filter id="blur"><feGaussianBlur stdDeviation="5.8"/></filter></defs>
      <image x="-16" y="-16" width="272" height="158" preserveAspectRatio="xMidYMid slice" xlink:href="${cover}" filter="url(#blur)"/>
    </svg>`))
    return `<image width="1200" height="630" image-rendering="optimizeSpeed" xlink:href="data:image/png;base64,${Buffer.from(pixels).toString('base64')}"/>`
  } catch { return '' }
}

function poster(card: PartyCardData, cover?: string, icon?: string) {
  const active = card.status === '모집 중' || card.status === '추가 모집'
  const accent = active ? '#80EDBD' : card.status === '모집 마감' ? '#D0D5E4' : card.status === '일정 확정' ? '#8FCEFF' : '#C7BBFF'
  const server = fit(card.server, 17)
  const dateLabel = card.status === '일정 확정' || card.status === '추가 모집' ? '확정 일정' : '플레이 기간'
  const detail: [string, string][] = card.date ? [
    [dateLabel, card.date], ['플레이 시간', card.duration ?? '미정'], ['참여 인원', card.players],
  ] : [['참가 방법', '방장이 초대한 멤버만 참가할 수 있습니다'], ['참여 인원', card.players]]
  const badgeWidth = 66 + card.status.replaceAll(' ', '').length * 25
  const positions = card.date ? [64, 583, 910] : [64, 910]
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" font-family="NanumGothic" font-weight="800">
    <defs>
      <linearGradient id="base" x2="1" y2="1"><stop stop-color="#393864"/><stop offset="1" stop-color="#171826"/></linearGradient>
      <linearGradient id="shade" x2="0" y2="1"><stop stop-color="#111424" stop-opacity=".68"/><stop offset="1" stop-color="#0E101D" stop-opacity=".96"/></linearGradient>
      <clipPath id="cover"><rect x="64" y="153" width="470" height="222" rx="21"/></clipPath>
      <clipPath id="icon"><circle cx="1113" cy="76" r="26"/></clipPath>
    </defs>
    <rect width="1200" height="630" fill="url(#base)"/>
    ${cover ? `${blurredBackdrop(cover)}
      <rect width="1200" height="630" fill="url(#shade)"/>` : ''}
    <image x="59" y="42" width="64" height="64" xlink:href="${fox}"/>
    <text x="137" y="89" font-size="34" fill="#FFF">어셈블</text>
    <text x="${icon ? 1070 : 1136}" y="86" text-anchor="end" font-size="27" fill="#F1F2FF">${escape(server)}</text>
    ${icon ? `<image x="1087" y="50" width="52" height="52" clip-path="url(#icon)" xlink:href="${icon}"/>` : ''}
    <g clip-path="url(#cover)">
      <rect x="64" y="153" width="470" height="222" fill="url(#base)"/>
      <image x="${cover ? 64 : 220}" y="${cover ? 153 : 185}" width="${cover ? 470 : 158}" height="${cover ? 222 : 158}" preserveAspectRatio="xMidYMid slice" xlink:href="${cover || fox}"/>
    </g>
    <rect x="64" y="153" width="470" height="222" rx="21" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="2"/>
    <g transform="translate(0 ${fit(card.game, 10) === card.game ? 36 : 18})">
      <rect x="585" y="154" width="${badgeWidth}" height="50" rx="25" fill="${accent}" fill-opacity=".15"/>
      <circle cx="610" cy="179" r="6" fill="${accent}"/>
      <text x="627" y="188" font-size="25" fill="${accent}">${card.status}</text>
      <text x="${607 + badgeWidth}" y="188" font-size="25" fill="#E2E3EF">${card.mode}</text>
      ${heading(card.game)}
    </g>
    <path d="M64 429H1136" stroke="#fff" stroke-opacity=".24" stroke-width="2"/>
    ${detail.map(([label, value], i) => `<g transform="translate(${positions[i]} 0)">
      <text y="496" font-size="24" fill="#BCC1D7">${label}</text>
      <text y="554" font-size="${i === 0 ? 33 : 39}" fill="#fff">${escape(value)}</text>
    </g>`).join('')}
  </svg>`
}

export async function renderPoster(card: PartyCardData, cover?: string, icon?: string) {
  ready ??= initWasm(new Uint8Array(decode(wasm))).catch(error => { ready = undefined; throw error })
  await ready
  return rasterize(new Resvg(poster(card, cover, icon), {
    font: { fontBuffers: [fontBytes], defaultFontFamily: 'NanumGothic' },
  }))
}
