import { durationLabel } from './availability-duration.js'
import type { NotificationActionDescriptor, NotificationHandler } from '../notifications/service.js'

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null }

function configuredOrigin(): string | undefined {
  const value = process.env.BETTER_AUTH_URL
  if (!value) return undefined
  try {
    const url = new URL(value)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return undefined
    return url.origin
  } catch {
    return undefined
  }
}

function partyUrl(origin: string, eventId: string, roundId?: string): string {
  const url = new URL(`/parties/${encodeURIComponent(eventId)}${roundId ? '/availability' : ''}`, origin)
  if (roundId) url.searchParams.set('roundId', roundId)
  return url.toString()
}

function proposalUrl(origin: string, eventId: string, proposalId: string): string { return new URL(`/parties/${encodeURIComponent(eventId)}/proposals/${encodeURIComponent(proposalId)}`, origin).toString() }
function hostTransferUrl(origin: string, eventId: string, transferId: string): string { return new URL(`/parties/${encodeURIComponent(eventId)}/transfers/${encodeURIComponent(transferId)}`, origin).toString() }

function gameName(value: string | null): string { return value ?? '이름 없는 게임' }
function invitationGameName(value: string | null): string {
  return gameName(value).replaceAll('<', '＜').replaceAll('>', '＞').replaceAll('@', '@\u200b')
}
function invitationCapacity(minimum: number, capacity: number): string { return minimum === capacity ? `${minimum}명` : `최소 ${minimum}명 · 최대 ${capacity}명` }
type InvitationSchedule = {
  readonly periodKind: 'day' | 'week' | 'month' | 'undecided'
  readonly periodStart: Date | null
  readonly periodEnd: Date | null
  readonly finalStart: Date | null
  readonly finalEnd: Date | null
}

const invitationMonth = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', timeZone: 'Asia/Seoul' })
const invitationDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' })
const koreanDateTime = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Seoul' })

function invitationScheduleLine(schedule: InvitationSchedule): string | undefined {
  if (schedule.finalStart && schedule.finalEnd) {
    return `확정 일정(한국 시간): ${koreanDateTime.formatRange(schedule.finalStart, schedule.finalEnd)}`
  }
  if (schedule.periodKind === 'day' && schedule.periodStart) return `플레이 날짜: ${invitationDate.format(schedule.periodStart)}`
  if (schedule.periodKind === 'month' && schedule.periodStart) return `예정 기간: ${invitationMonth.format(schedule.periodStart)}`
  if (schedule.periodKind === 'week' && schedule.periodStart && schedule.periodEnd) {
    const lastDay = new Date(schedule.periodEnd.getTime() - 1)
    return `예정 기간: ${invitationDate.formatRange(schedule.periodStart, lastDay)}`
  }
  return undefined
}

function discordUserId(value: string): string | undefined { return /^\d{17,20}$/.test(value) ? value : undefined }
function uuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) }
function kst(value: Date): string { return koreanDateTime.format(value) }
function proposalKst(value: Date): string { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(value) }
function proposalActions(input: { readonly eventId: string; readonly proposalId: string; readonly participationId: string; readonly expiresAt: Date }): readonly NotificationActionDescriptor[] {
  const normalizedPayload = JSON.stringify({ v: 1, eventId: input.eventId, proposalId: input.proposalId, participationId: input.participationId })
  return [
    { purpose: 'proposal.agree.v1', label: '동의', style: 1, normalizedPayload, expiresAt: input.expiresAt },
    { purpose: 'proposal.reject.v1', label: '거절', style: 4, normalizedPayload, expiresAt: input.expiresAt },
  ]
}

export const eventNotificationHandlers: readonly NotificationHandler[] = [
  {
    kind: 'recruitment-invitation.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.hostMemberId !== 'string' || typeof payload.targetMemberId !== 'string' || !uuid(payload.eventId) || !uuid(payload.hostMemberId) || !uuid(payload.targetMemberId)) return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<InvitationSchedule & { readonly memberId: string; readonly hostDiscordSubject: string; readonly hostDisplayName: string; readonly gameName: string | null; readonly minimum: number; readonly capacity: number }>(`SELECT target.id AS "memberId",host.discord_subject AS "hostDiscordSubject",host.display_name AS "hostDisplayName",g.name AS "gameName",e.minimum,e.capacity,
          e.period_kind AS "periodKind",e.period_starts_at AS "periodStart",e.period_ends_at AS "periodEnd",
          final.starts_at AS "finalStart",final.ends_at AS "finalEnd"
        FROM events e
        JOIN members host ON host.id=e.host_member_id
        JOIN members target ON target.id=$3 AND target.workspace_id=e.workspace_id
        JOIN game_catalog g ON g.app_id=e.game_app_id
        LEFT JOIN event_schedule_proposals final ON e.phase='final' AND final.id=e.current_proposal_id AND final.event_id=e.id
        WHERE e.id=$1 AND e.host_member_id=$2 AND host.status='active' AND target.status='active'
          AND e.recruitment_status='open'
          AND ((e.phase='uncoordinated') OR (e.phase='final' AND final.status='final' AND final.starts_at > now()))
          AND NOT EXISTS (SELECT 1 FROM event_participations current WHERE current.event_id=e.id AND current.member_id=target.id AND current.left_at IS NULL)
          AND (SELECT count(*) FROM event_participations current WHERE current.event_id=e.id AND current.left_at IS NULL) < e.capacity`, [payload.eventId, payload.hostMemberId, payload.targetMemberId])
      const value = row.rows[0]
      if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_recruitment_invitation' }
      const hostDiscordSubject = discordUserId(value.hostDiscordSubject)
      if (!hostDiscordSubject) return { status: 'cancel', reason: 'invalid_host_discord_subject' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      const content = [
        `<@${hostDiscordSubject}>님이 ${invitationGameName(value.gameName)} 모집에 초대했습니다.`,
        `방장: ${invitationGameName(value.hostDisplayName).replace(/[\r\n]+/g, ' ')}`,
        invitationScheduleLine(value),
        `모집 인원: ${invitationCapacity(value.minimum, value.capacity)}`,
        `모집 보기: ${partyUrl(origin, payload.eventId)}`,
      ].filter(Boolean).join('\n')
      return { status: 'send', recipientMemberId: value.memberId, content }
    },
  },
  {
    kind: 'host-transfer-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.transferId !== 'string' || typeof payload.toParticipationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null }>(`SELECT p.member_id AS "memberId",g.name AS "gameName" FROM event_host_transfers t
        JOIN events e ON e.id=t.event_id JOIN event_participations p ON p.id=t.to_participation_id AND p.event_id=e.id
        JOIN game_catalog g ON g.app_id=e.game_app_id WHERE t.id=$2 AND t.event_id=$1 AND t.to_participation_id=$3 AND t.status='pending'
          AND e.phase <> 'cancelled' AND e.host_member_id=t.from_member_id AND p.left_at IS NULL`, [payload.eventId, payload.transferId, payload.toParticipationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_host_transfer' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 방장을 맡아 달라는 요청이 왔습니다.\n${hostTransferUrl(origin, payload.eventId, payload.transferId)}` }
    },
  },
  {
    kind: 'host-changed.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.transferId !== 'string' || typeof payload.recipientParticipationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly hostName: string }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",m.display_name AS "hostName" FROM event_host_transfers t
        JOIN events e ON e.id=t.event_id JOIN event_participations p ON p.id=$3 AND p.event_id=e.id
        JOIN game_catalog g ON g.app_id=e.game_app_id JOIN members m ON m.id=e.host_member_id
        WHERE t.id=$2 AND t.event_id=$1 AND t.status='accepted' AND e.host_member_id=(SELECT target.member_id FROM event_participations target WHERE target.id=t.to_participation_id)
          AND e.phase <> 'cancelled' AND p.left_at IS NULL`, [payload.eventId, payload.transferId, payload.recipientParticipationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_host_change' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)}의 새 방장은 ${value.hostName}님입니다.\n${partyUrl(origin, payload.eventId)}` }
    },
  },
  {
    kind: 'schedule-reminder.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string' || (payload.offsetHours !== 24 && payload.offsetHours !== 1)) return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly startsAt: Date; readonly endsAt: Date }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",s.starts_at AS "startsAt",s.ends_at AS "endsAt" FROM events e JOIN event_schedule_proposals s ON s.id=$2 AND s.event_id=e.id JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN game_catalog g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='final' AND e.current_proposal_id=s.id AND s.status='final' AND s.starts_at > now() AND p.left_at IS NULL`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_schedule' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      const reminder = payload.offsetHours === 24 ? '하루 전 알림' : '1시간 전 알림'
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} ${reminder}입니다.\n${kst(value.startsAt)} ~ ${kst(value.endsAt)}\n${proposalUrl(origin, payload.eventId, payload.proposalId)}` }
    },
  },
  {
    kind: 'proposal-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly startsAt: Date; readonly endsAt: Date; readonly deadlineAt: Date; readonly durationMinutes: number }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",s.starts_at AS "startsAt",s.ends_at AS "endsAt",s.deadline_at AS "deadlineAt",e.duration_minutes AS "durationMinutes" FROM events e JOIN event_schedule_proposals s ON s.id=$2 JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN game_catalog g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='proposed' AND e.current_proposal_id=s.id AND s.status='pending' AND s.deadline_at > now() AND s.starts_at > now() AND p.left_at IS NULL AND NOT EXISTS (SELECT 1 FROM proposal_responses r WHERE r.proposal_id=s.id AND r.participation_id=p.id)`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_proposal' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      const expiresAt = new Date(Math.min(value.deadlineAt.getTime(), value.startsAt.getTime()))
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 약속을 이 시간에 잡으시겠습니까?\n일정(한국 시간): ${proposalKst(value.startsAt)} ~ ${proposalKst(value.endsAt)} (${durationLabel(value.durationMinutes)})\n응답 기한(한국 시간): ${proposalKst(value.deadlineAt)}\n${proposalUrl(origin, payload.eventId, payload.proposalId)}`, actions: proposalActions({ eventId: payload.eventId, proposalId: payload.proposalId, participationId: payload.participationId, expiresAt }) }
    },
  },
  {
    kind: 'event-confirmed.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null }>(`SELECT p.member_id AS "memberId",g.name AS "gameName" FROM events e JOIN event_schedule_proposals s ON s.id=$2 JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN game_catalog g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='final' AND e.current_proposal_id=s.id AND s.status='final' AND s.starts_at > now() AND p.left_at IS NULL`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_confirmation' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 약속이 확정되었습니다.\n${proposalUrl(origin, payload.eventId, payload.proposalId)}` }
    },
  },
  {
    kind: 'availability-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.roundId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly eventId: string }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",e.id AS "eventId" FROM availability_rounds r
        JOIN events e ON e.id=r.event_id JOIN event_participations p ON p.id=$2 AND p.event_id=e.id
        JOIN game_catalog g ON g.app_id=e.game_app_id WHERE r.id=$1 AND e.phase='availability' AND e.current_round_id=r.id
          AND p.left_at IS NULL AND r.deadline_at > now() AND NOT EXISTS (SELECT 1 FROM availability_responses a WHERE a.round_id=r.id AND a.participation_id=p.id AND a.submitted_at IS NOT NULL)`, [payload.roundId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_availability' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)}의 가능한 시간을 입력하십시오.\n${partyUrl(origin, value.eventId, payload.roundId)}` }
    },
  },
  {
    kind: 'participant-left.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly hostMemberId: string; readonly gameName: string | null; readonly participantName: string }>(`SELECT e.host_member_id AS "hostMemberId",g.name AS "gameName",m.display_name AS "participantName" FROM events e
        JOIN event_participations p ON p.id=$2 AND p.event_id=e.id AND p.left_at IS NOT NULL JOIN members m ON m.id=p.member_id
        JOIN game_catalog g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase <> 'cancelled'`, [payload.eventId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `current-host:${payload.eventId}`) return { status: 'cancel', reason: 'stale_participant_leave' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.hostMemberId, content: `${value.participantName}님이 ${gameName(value.gameName)} 모집 참가를 취소했습니다. 모집 현황을 확인하십시오.\n${partyUrl(origin, payload.eventId)}` }
    },
  },
  {
    kind: 'event-cancelled.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.cancellationId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly eventId: string; readonly removed: boolean }>(`SELECT r.member_id AS "memberId",g.name AS "gameName",e.id AS "eventId",e.removed_at IS NOT NULL AS removed FROM event_cancellation_recipients r
        JOIN event_cancellations c ON c.id=r.cancellation_id JOIN events e ON e.id=c.event_id
        JOIN game_catalog g ON g.app_id=e.game_app_id WHERE r.cancellation_id=$1 AND r.participation_id=$2`, [payload.cancellationId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'missing_cancellation_recipient' }
      if (value.removed) return { status: 'send', recipientMemberId: value.memberId, content: '참가 중이던 모집이 관리자에 의해 제거되었습니다.' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 모집이 취소되었습니다.\n${partyUrl(origin, value.eventId)}` }
    },
  },
]
