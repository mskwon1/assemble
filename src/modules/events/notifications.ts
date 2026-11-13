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
function kst(value: Date): string { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }).format(value) }
function proposalKst(value: Date): string { return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(value) }
function proposalActions(input: { readonly eventId: string; readonly proposalId: string; readonly participationId: string; readonly expiresAt: Date }): readonly NotificationActionDescriptor[] {
  const normalizedPayload = JSON.stringify({ v: 1, eventId: input.eventId, proposalId: input.proposalId, participationId: input.participationId })
  return [
    { purpose: 'proposal.agree.v1', label: '동의', style: 1, normalizedPayload, expiresAt: input.expiresAt },
    { purpose: 'proposal.reject.v1', label: '어려워요', style: 4, normalizedPayload, expiresAt: input.expiresAt },
  ]
}

export const eventNotificationHandlers: readonly NotificationHandler[] = [
  {
    kind: 'host-transfer-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.transferId !== 'string' || typeof payload.toParticipationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null }>(`SELECT p.member_id AS "memberId",g.name AS "gameName" FROM event_host_transfers t
        JOIN events e ON e.id=t.event_id JOIN event_participations p ON p.id=t.to_participation_id AND p.event_id=e.id
        JOIN steam_games g ON g.app_id=e.game_app_id WHERE t.id=$2 AND t.event_id=$1 AND t.to_participation_id=$3 AND t.status='pending'
          AND e.phase <> 'cancelled' AND e.host_member_id=t.from_member_id AND p.left_at IS NULL`, [payload.eventId, payload.transferId, payload.toParticipationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_host_transfer' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 방장을 맡아 달라는 요청이 왔어요.\n${hostTransferUrl(origin, payload.eventId, payload.transferId)}` }
    },
  },
  {
    kind: 'host-changed.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.transferId !== 'string' || typeof payload.recipientParticipationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly hostName: string }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",m.display_name AS "hostName" FROM event_host_transfers t
        JOIN events e ON e.id=t.event_id JOIN event_participations p ON p.id=$3 AND p.event_id=e.id
        JOIN steam_games g ON g.app_id=e.game_app_id JOIN members m ON m.id=e.host_member_id
        WHERE t.id=$2 AND t.event_id=$1 AND t.status='accepted' AND e.host_member_id=(SELECT target.member_id FROM event_participations target WHERE target.id=t.to_participation_id)
          AND e.phase <> 'cancelled' AND p.left_at IS NULL`, [payload.eventId, payload.transferId, payload.recipientParticipationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_host_change' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)}의 새 방장은 ${value.hostName}님이에요.\n${partyUrl(origin, payload.eventId)}` }
    },
  },
  {
    kind: 'schedule-reminder.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string' || (payload.offsetHours !== 24 && payload.offsetHours !== 1)) return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly startsAt: Date; readonly endsAt: Date }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",s.starts_at AS "startsAt",s.ends_at AS "endsAt" FROM events e JOIN event_schedule_proposals s ON s.id=$2 AND s.event_id=e.id JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN steam_games g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='final' AND e.current_proposal_id=s.id AND s.status='final' AND s.starts_at > now() AND p.left_at IS NULL`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_schedule' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      const reminder = payload.offsetHours === 24 ? '하루 전 알림' : '1시간 전 알림'
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} ${reminder}이에요.\n${kst(value.startsAt)} ~ ${kst(value.endsAt)}\n${proposalUrl(origin, payload.eventId, payload.proposalId)}` }
    },
  },
  {
    kind: 'proposal-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly startsAt: Date; readonly endsAt: Date; readonly deadlineAt: Date; readonly durationMinutes: number }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",s.starts_at AS "startsAt",s.ends_at AS "endsAt",s.deadline_at AS "deadlineAt",e.duration_minutes AS "durationMinutes" FROM events e JOIN event_schedule_proposals s ON s.id=$2 JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN steam_games g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='proposed' AND e.current_proposal_id=s.id AND s.status='pending' AND s.deadline_at > now() AND s.starts_at > now() AND p.left_at IS NULL AND NOT EXISTS (SELECT 1 FROM proposal_responses r WHERE r.proposal_id=s.id AND r.participation_id=p.id)`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_proposal' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      const expiresAt = new Date(Math.min(value.deadlineAt.getTime(), value.startsAt.getTime()))
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)}의 제안 시간에 응답해 주세요.\n일정(한국 시간): ${proposalKst(value.startsAt)} ~ ${proposalKst(value.endsAt)} (${value.durationMinutes}분)\n응답 기한(한국 시간): ${proposalKst(value.deadlineAt)}\n${proposalUrl(origin, payload.eventId, payload.proposalId)}`, actions: proposalActions({ eventId: payload.eventId, proposalId: payload.proposalId, participationId: payload.participationId, expiresAt }) }
    },
  },
  {
    kind: 'event-confirmed.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.proposalId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null }>(`SELECT p.member_id AS "memberId",g.name AS "gameName" FROM events e JOIN event_schedule_proposals s ON s.id=$2 JOIN event_participations p ON p.id=$3 AND p.event_id=e.id JOIN steam_games g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase='final' AND e.current_proposal_id=s.id AND s.status='final' AND s.starts_at > now() AND p.left_at IS NULL`, [payload.eventId, payload.proposalId, payload.participationId])
      const value = row.rows[0]; if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_confirmation' }
      const origin = configuredOrigin(); if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 약속이 확정되었어요.\n${proposalUrl(origin, payload.eventId, payload.proposalId)}` }
    },
  },
  {
    kind: 'availability-request.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.roundId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly eventId: string }>(`SELECT p.member_id AS "memberId",g.name AS "gameName",e.id AS "eventId" FROM availability_rounds r
        JOIN events e ON e.id=r.event_id JOIN event_participations p ON p.id=$2 AND p.event_id=e.id
        JOIN steam_games g ON g.app_id=e.game_app_id WHERE r.id=$1 AND e.phase='availability' AND e.current_round_id=r.id
          AND p.left_at IS NULL AND r.deadline_at > now() AND NOT EXISTS (SELECT 1 FROM availability_responses a WHERE a.round_id=r.id AND a.participation_id=p.id AND a.submitted_at IS NOT NULL)`, [payload.roundId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'stale_availability' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)}의 가능한 시간을 입력해 주세요.\n${partyUrl(origin, value.eventId, payload.roundId)}` }
    },
  },
  {
    kind: 'participant-left.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.eventId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly hostMemberId: string; readonly gameName: string | null; readonly participantName: string }>(`SELECT e.host_member_id AS "hostMemberId",g.name AS "gameName",m.display_name AS "participantName" FROM events e
        JOIN event_participations p ON p.id=$2 AND p.event_id=e.id AND p.left_at IS NOT NULL JOIN members m ON m.id=p.member_id
        JOIN steam_games g ON g.app_id=e.game_app_id WHERE e.id=$1 AND e.phase <> 'cancelled'`, [payload.eventId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `current-host:${payload.eventId}`) return { status: 'cancel', reason: 'stale_participant_leave' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.hostMemberId, content: `${value.participantName}님이 ${gameName(value.gameName)} 모집에서 참가를 취소했어요. 모집 상태를 확인해 주세요.\n${partyUrl(origin, payload.eventId)}` }
    },
  },
  {
    kind: 'event-cancelled.v1', payloadVersion: 1,
    resolve: async ({ client, payload, recipientKey }) => {
      if (!isRecord(payload) || typeof payload.cancellationId !== 'string' || typeof payload.participationId !== 'string') return { status: 'cancel', reason: 'invalid_payload' }
      const row = await client.query<{ readonly memberId: string; readonly gameName: string | null; readonly eventId: string }>(`SELECT r.member_id AS "memberId",g.name AS "gameName",e.id AS "eventId" FROM event_cancellation_recipients r
        JOIN event_cancellations c ON c.id=r.cancellation_id JOIN events e ON e.id=c.event_id
        JOIN steam_games g ON g.app_id=e.game_app_id WHERE r.cancellation_id=$1 AND r.participation_id=$2`, [payload.cancellationId, payload.participationId])
      const value = row.rows[0]
      if (!value || recipientKey !== `member:${value.memberId}`) return { status: 'cancel', reason: 'missing_cancellation_recipient' }
      const origin = configuredOrigin()
      if (!origin) return { status: 'defer', reason: 'configuration' }
      return { status: 'send', recipientMemberId: value.memberId, content: `${gameName(value.gameName)} 모집이 전체 취소되었어요. 상세 내용을 확인해 주세요.\n${partyUrl(origin, value.eventId)}` }
    },
  },
]
