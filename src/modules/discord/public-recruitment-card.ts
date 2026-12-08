import type { ChannelStatusMessage } from '../discord-channel-status/types.js'
import { durationLabel } from '../events/availability-duration.js'
import { playPeriodLabel } from '../events/play-period-label.js'
import { recruitmentModeLabel, type RecruitmentMode } from '../events/recruitment-mode.js'
import { gameCoverSource } from '../games/game-cover.js'
import { escapedDescription, takeText } from './text.js'
import { participantMentions } from './participant-mentions.js'

export type PublicRecruitment = {
  name: string
  removed?: boolean
  hostName: string
  appId: number
  imageUrl: string | null
  description: string | null
  mode: RecruitmentMode
  minimum: number
  capacity: number
  participantCount: number
  phase: string
  status: 'open' | 'closed'
  periodKind: 'day' | 'week' | 'month' | 'undecided'
  startsAt: Date | null
  endsAt: Date | null
  finalStart: Date | null
  durationMinutes: number
}

function cardState(party: PublicRecruitment, refill: boolean) {
  if (party.phase === 'cancelled') return { label: '모집 취소', color: 0xb94d62 }
  if (party.phase === 'final') return { label: refill ? '일정 확정 · 빈자리 모집 중' : '일정 확정 · 모집 마감', color: 0x368875 }
  if (party.status === 'closed') return { label: '모집 마감', color: 0x747b88 }
  return { label: '모집 중', color: 0x5865f2 }
}

function plainText(value: string): string {
  return escapedDescription(value.replaceAll('@', '@\u200b').replaceAll('<', '‹').replaceAll('>', '›'))
    .replace(/[[\]()#]/g, '\\$&').replace(/(\bhttps?:|\bwww\.|discord\.gg\/)/gi, '$1\u200b')
}

function coverUrl(party: PublicRecruitment): string | undefined {
  const source = gameCoverSource(party)
  if (!source || source.length > 2048) return undefined
  try {
    const url = new URL(source)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* A malformed catalog image must not prevent the announcement. */ }
  return undefined
}

export function removedRecruitmentMessage(): ChannelStatusMessage {
  return { content: '관리자가 제거한 모집입니다.', embeds: [], components: [], allowed_mentions: { parse: [] } }
}

export function publicRecruitmentCard(party: PublicRecruitment, detailUrl: string, refill: boolean, subjects: readonly string[] = []): ChannelStatusMessage {
  if (party.removed) return removedRecruitmentMessage()
  const state = cardState(party, refill)
  const title = takeText(plainText(party.name.replace(/\s+/g, ' ').trim()), 255) || '게임 모집'
  const host = party.hostName.replace(/\s+/g, ' ').trim().replaceAll('@', '@\u200b').replaceAll('<', '‹').replaceAll('>', '›')
  const image = coverUrl(party)
  const period = party.periodKind !== 'undecided' && party.startsAt && party.endsAt
    ? playPeriodLabel({ kind: party.periodKind, startsAt: party.startsAt, endsAt: party.endsAt })
    : '일정 미정'
  const finalStart = party.phase === 'final' ? party.finalStart : null
  const closed = party.phase !== 'cancelled' && (party.status === 'closed' || party.phase === 'final' && !refill)
  const roster = closed ? participantMentions(subjects, 1024) : ''
  return {
    content: `${recruitmentModeLabel(party.mode)} · **${state.label}**`,
    embeds: [{
      author: { name: takeText(`방장 · ${host}`, 256) },
      title,
      color: state.color,
      ...(party.description && { description: plainText(party.description) }),
      fields: [
        finalStart
          ? { name: '확정 일정', value: `<t:${Math.floor(finalStart.getTime() / 1000)}:F>`, inline: false }
          : { name: '플레이 기간', value: period, inline: true },
        { name: '플레이 시간', value: durationLabel(party.durationMinutes), inline: true },
        { name: '참가 인원', value: `${party.participantCount}/${party.capacity}명 · 최소 ${party.minimum}명`, inline: true },
        ...(roster ? [{ name: '참가자', value: roster, inline: false }] : []),
      ],
      ...(image && { image: { url: image } }),
    }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: '모집 보기', url: detailUrl }] }],
    allowed_mentions: { parse: [] },
  }
}
