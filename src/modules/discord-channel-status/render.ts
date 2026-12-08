import type { ChannelStatusMessage, DiscordLinkButton, StatusSnapshot } from './types.js'
import { publicRecruitmentCard, removedRecruitmentMessage } from '../discord/public-recruitment-card.js'
import { formatSteamPrice, steamStoreUrl } from '../games/store-price.js'

const maxParticipants = 40
const maxContentLength = 2_000
const snowflake = /^[0-9]{17,20}$/

export type RenderResult = { readonly ok: true; readonly message: ChannelStatusMessage } | { readonly ok: false; readonly code: 'participant_limit_exceeded' | 'invalid_discord_identity' | 'invalid_public_origin' | 'message_too_long' }

function escapeText(value: string): string {
  return value.replace(/[@\\`*_~>|]/g, (character) => character === '@' ? '@\u200b' : `\\${character}`)
}

function gameTitle(value: string): string {
  return escapeText(value.trim() || '이름 없는 게임').slice(0, 160)
}

function safeOrigin(value: string): string | undefined {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : undefined
  } catch { return undefined }
}

function partyUrl(origin: string, eventId: string, availability: boolean): string {
  return `${origin}/parties/${encodeURIComponent(eventId)}${availability ? '/availability' : ''}`
}
function storeLinks(snapshot: StatusSnapshot): DiscordLinkButton[] {
  if (snapshot.gameAppId > 0) return [{ type: 2, style: 5, label: 'Steam 상점', url: steamStoreUrl(snapshot.gameAppId) }]
  return snapshot.officialUrl ? [{ type: 2, style: 5, label: '공식 사이트', url: snapshot.officialUrl }] : []
}
function partyLink(origin: string, snapshot: StatusSnapshot, availability: boolean): DiscordLinkButton {
  return { type: 2, style: 5, label: availability ? '가능한 시간 입력' : '모집 보기', url: partyUrl(origin, snapshot.eventId, availability) }
}

function deadlineLabel(deadlineAt: string): string {
  const deadline = new Date(deadlineAt)
  if (Number.isNaN(deadline.valueOf())) return '마감 시각 확인 필요'
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(deadline)
}

function terminalLabel(snapshot: StatusSnapshot): string {
  if (snapshot.phase === 'proposed') return '방장이 약속 시간을 제안했습니다.'
  if (snapshot.phase === 'final') return '약속 시간이 확정되었습니다.'
  if (snapshot.phase === 'cancelled') return '모집이 취소되었습니다.'
  if (snapshot.recruitmentStatus === 'open') return '모집을 다시 받고 있습니다.'
  return '시간 조율 단계가 변경되었습니다.'
}

function noMentions(): ChannelStatusMessage['allowed_mentions'] { return { parse: [] } }

export function renderChannelStatus(snapshot: StatusSnapshot, options: { readonly publicOrigin: string; readonly now?: Date; readonly notify?: boolean }): RenderResult {
  if (snapshot.recruitment?.removed) return { ok: true, message: removedRecruitmentMessage() }
  if (!snapshot.enabled) {
    return { ok: true, message: { content: 'Discord 응답 현황 공유를 중지했습니다.', embeds: [], components: [], allowed_mentions: noMentions() } }
  }
  const origin = safeOrigin(options.publicOrigin)
  if (!origin) return { ok: false, code: 'invalid_public_origin' }
  if (snapshot.participants.length > maxParticipants) return { ok: false, code: 'participant_limit_exceeded' }
  if (snapshot.participants.some((participant) => !snowflake.test(participant.discordId))) return { ok: false, code: 'invalid_discord_identity' }

  const now = options.now ?? new Date()
  const deadline = snapshot.deadlineAt === null ? undefined : new Date(snapshot.deadlineAt)
  const isAvailability = snapshot.phase === 'availability' && snapshot.recruitmentStatus === 'closed' && deadline !== undefined
  const liveAvailability = isAvailability && deadline.valueOf() > now.valueOf()
  const closedCard = snapshot.recruitment && snapshot.recruitmentStatus === 'closed' && snapshot.phase !== 'cancelled'
    ? publicRecruitmentCard(snapshot.recruitment, partyUrl(origin, snapshot.eventId, false), false, isAvailability ? [] : snapshot.participants.map(p => p.discordId))
    : undefined
  const embeds = closedCard?.embeds ?? []
  const completedIds = snapshot.participants.filter((participant) => participant.submitted).map((participant) => participant.discordId)
  const pendingIds = snapshot.participants.filter((participant) => !participant.submitted).map((participant) => participant.discordId)
  const completed = completedIds.map((discordId) => `<@${discordId}>`)
  const pending = pendingIds.map((discordId) => `<@${discordId}>`)
  const title = snapshot.gameAppId > 0 ? `${gameTitle(snapshot.gameName)} · ${formatSteamPrice(snapshot.price)}` : gameTitle(snapshot.gameName)
  const responseDetails = [
    '응답 완료',
    completed.length ? `✅ ${completed.join(' ')}` : '아직 없습니다.',
    '',
    '아직 응답하지 않음',
    pending.length ? `⏳ ${pending.join(' ')}` : '모두 응답했습니다.',
  ]
  if (!liveAvailability) {
    const content = isAvailability
      ? [`🎮 ${title}`, `시간 입력 기한이 지났습니다. (${deadlineLabel(snapshot.deadlineAt!)})`, '', ...responseDetails].join('\n')
      : `🎮 ${title}\n${terminalLabel(snapshot)}`
    return content.length <= maxContentLength
      ? { ok: true, message: { content, embeds, components: [{ type: 1, components: [partyLink(origin, snapshot, false), ...storeLinks(snapshot)] }], allowed_mentions: noMentions() } }
      : { ok: false, code: 'message_too_long' }
  }

  const content = [
    `🎮 ${title} · 가능한 시간 입력`,
    `응답 완료 ${completed.length}/${snapshot.participants.length}명 · 마감 ${deadlineLabel(snapshot.deadlineAt!)}`,
    '',
    ...responseDetails,
  ].join('\n')
  if (content.length > maxContentLength) return { ok: false, code: 'message_too_long' }
  const allowedMentions = options.notify ? { parse: [] as const, users: pendingIds } : noMentions()
  return { ok: true, message: { content, embeds, components: [{ type: 1, components: [partyLink(origin, snapshot, true), ...storeLinks(snapshot)] }], allowed_mentions: allowedMentions } }
}
