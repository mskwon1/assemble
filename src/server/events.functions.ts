import { isCatalogGameId } from '../modules/games/catalog-id.js'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

import type { EventPeriodInput as PeriodInput } from '../modules/events/period.js'
type RecruitmentPeriodInput = PeriodInput | { readonly kind: 'undecided' }
type CommandInput = { readonly commandId: string; readonly eventId: string }
type RecruitmentInviteInput = CommandInput & { readonly targetMemberId: string }

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const commandIdPattern = /^[A-Za-z0-9_:-]{1,128}$/

function record(value: unknown): Record<string, unknown> | undefined { return value && typeof value === 'object' ? value as Record<string, unknown> : undefined }
function number(value: unknown): number | undefined { return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined }
function command(value: unknown): CommandInput {
  const input = record(value)
  if (!input || typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId) || typeof input.eventId !== 'string' || !uuidPattern.test(input.eventId)) throw new Error('요청 형식이 올바르지 않습니다.')
  return { commandId: input.commandId, eventId: input.eventId }
}
function recruitmentInvite(value: unknown): RecruitmentInviteInput {
  const input = record(value)
  const base = command(value)
  if (!input || typeof input.targetMemberId !== 'string' || !uuidPattern.test(input.targetMemberId)) throw new Error('초대할 친구를 다시 선택하십시오.')
  return { ...base, targetMemberId: input.targetMemberId }
}
function periodInput(value: unknown, required: boolean): PeriodInput | undefined {
  const period = record(value)
  if (period?.kind === 'day' && typeof period.date === 'string') return { kind: 'day', date: period.date }
  if (period?.kind === 'week' && typeof period.monday === 'string') return { kind: 'week', monday: period.monday }
  const year = number(period?.year); const month = number(period?.month)
  if (period?.kind === 'month' && year && month) return { kind: 'month', year, month }
  if (!required && period === undefined) return undefined
  throw new Error('플레이 기간을 다시 확인하십시오.')
}
function createInput(value: unknown): { readonly recruitmentMode: 'open' | 'invite'; readonly commandId: string; readonly gameAppId: number; readonly minimum: number; readonly capacity: number; readonly durationMinutes: number; readonly period: RecruitmentPeriodInput; readonly description?: string | null } {
  const input = record(value)
  const gameAppId = isCatalogGameId(input?.gameAppId) ? input.gameAppId : undefined
  const minimum = number(input?.minimum)
  const capacity = number(input?.capacity)
  const durationMinutes = number(input?.durationMinutes)
  if (!input || typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId) || !gameAppId || !minimum || !capacity || !durationMinutes) throw new Error('모집 입력을 다시 확인하십시오.')
  const recruitmentMode = input.recruitmentMode === undefined ? 'open' : input.recruitmentMode
  if (recruitmentMode !== 'open' && recruitmentMode !== 'invite') throw new Error('모집 방식을 선택하십시오.')
  const period = record(input?.period)
  if (period?.kind === 'undecided' || input?.period === undefined) return { recruitmentMode, commandId: input.commandId, gameAppId, minimum, capacity, durationMinutes, period: { kind: 'undecided' }, ...(input.description === undefined ? {} : { description: input.description as string | null }) }
  const concrete = periodInput(input?.period, true)
  if (concrete) return { recruitmentMode, commandId: input.commandId, gameAppId, minimum, capacity, durationMinutes, period: concrete, ...(input.description === undefined ? {} : { description: input.description as string | null }) }
  throw new Error('플레이 기간을 다시 확인하십시오.')
}

async function memberId(): Promise<string> {
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('로그인이 필요합니다.')
  return viewer.id
}

function publicError(error: unknown): string {
  if (!(error instanceof Error)) return '요청을 처리하지 못했습니다. 잠시 후 다시 시도하십시오.'
  if (error.message === 'An active administrator is required.') return '이 서버의 관리자만 모집을 관리할 수 있습니다.'
  if (error.message === 'Event is unavailable.') return '현재 서버에서 해당 모집을 찾을 수 없습니다.'
  if (error.message === 'An active member is required.') return '현재 사용할 수 없는 계정입니다. 다시 로그인하십시오.'
  if (error.message === 'Current participation is unavailable.') return '참가 상태가 변경되었습니다. 새로고침한 뒤 다시 확인하십시오.'
  if (error.message === 'Recruitment needs at least two people.') return '방장을 포함해 최소 2명부터 모집할 수 있습니다.'
  if (error.message === 'Only the host can edit the event.') return '현재 방장만 모집을 수정할 수 있습니다.'
  if (error.message === 'Recruitment edit is stale.') return '편집 중 모집이 변경되었습니다. 최신 내용을 불러온 뒤 다시 수정하십시오.'
  if (error.message === 'Capacity is below current attendance.') return '최대 인원은 현재 참가 인원보다 작을 수 없습니다.'
  if (error.message === 'Invalid web recruitment size.') return '희망 인원은 2~20명 사이에서 선택하십시오.'
  if (error.message === 'Invalid web recruitment duration.') return '플레이 시간을 다시 선택하십시오.'
  if (error.message === 'Event is full.') return '방금 정원이 찼습니다. 최신 모집 상태를 확인하십시오.'
  if (error.message === 'Only the host can create a follow-up.') return '현재 방장만 다음 약속을 만들 수 있습니다.'
  if (error.message === 'A final schedule is required.') return '이전 일정이 최종 확정된 뒤에 다음 약속을 만들 수 있습니다.'
  if (error.message === 'Event is closed.') return '이미 마감되었거나 시간 조율을 시작한 모집입니다.'
  if (error.message === 'Only the host can close the event.' || error.message === 'Only the host can cancel the event.') return '방장만 할 수 있는 작업입니다.'
  if (error.message === 'Host transfer is required before leaving.') return '방장은 다른 참가자에게 방장을 넘긴 뒤에만 불참할 수 있습니다.'
  if (error.message === 'Game is unavailable.') return '선택한 게임을 현재 목록에서 찾을 수 없습니다. 다시 선택하십시오.'
  if (error.message === 'Recruitment invitation required.') return '방장이 초대한 회원만 참가할 수 있습니다.'
  if (error.message === 'Event description is invalid.') return '모집 설명은 500자 이내로 입력하십시오.'
  if (error.message === 'Event period is unavailable.') return '플레이 기간과 플레이 시간을 다시 확인하십시오.'
  if (error.message === 'Command ID was reused with different input.') return '이전 요청과 다른 내용입니다. 화면을 새로 고친 뒤 다시 시도하십시오.'
  if (error.message === 'Only the host can invite members.') return '방장만 친구를 초대할 수 있습니다.'
  if (error.message === 'Recruitment invitation is unavailable.' || error.message === 'Event is not accepting invitations.' || error.message === 'Event is full.') return '이 모집은 지금 친구를 초대할 수 없습니다. 최신 상태를 확인하십시오.'
  if (error.message === 'Guild directory unavailable.') return 'Discord 서버 멤버를 확인할 수 없습니다. 잠시 후 다시 검색하십시오.'
  if (error.message === 'Invitation target is unavailable.') return '선택한 친구는 지금 초대할 수 없습니다. Discord 알림 설정과 참가 상태를 확인하십시오.'
  if (error.message === 'Invitation was already sent.') return '이 친구에게는 이미 초대를 보냈습니다. 최신 상태를 확인하십시오.'
  return '요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.'
}

const noteFailure = createServerOnlyFn(async (error: unknown) => {
  const { recordRequestCause } = await import('../observability/request.server.js')
  recordRequestCause(error)
})

async function execute<T>(operation: () => Promise<T>, report: (error: unknown) => void | Promise<void> = noteFailure): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }> {
  try { return { ok: true, value: await operation() } } catch (error) { await report(error); return { ok: false, message: publicError(error) } }
}

export const listRecruitmentEvents = createServerFn({ method: 'GET' }).handler(async () => {
  const id = await memberId()
  const { listEvents } = await eventModule()
  return execute(() => listEvents(id, { openOnly: true }))
})

export const listMyRecruitmentEvents = createServerFn({ method: 'GET' }).handler(async () => {
  const id = await memberId()
  const { listMyEvents } = await eventModule()
  return execute(() => listMyEvents(id))
})

export const getRecruitmentEvent = createServerFn({ method: 'GET' })
  .validator((data: unknown) => {
    const input = record(data)
    if (!input || typeof input.eventId !== 'string' || !uuidPattern.test(input.eventId)) throw new Error('모집을 찾을 수 없습니다.')
    return { eventId: input.eventId }
  })
  .handler(async ({ data }) => {
    const id = await memberId()
    const { getEventDetail } = await eventModule()
    return execute(() => getEventDetail(id, data.eventId))
  })

export const listRecruitmentInvites = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const input = record(value)
    if (!input || typeof input.eventId !== 'string' || !uuidPattern.test(input.eventId)) throw new Error('모집을 찾을 수 없습니다.')
    return { eventId: input.eventId }
  })
  .handler(async ({ data }) => {
    const id = await memberId()
    const { listRecruitmentInvites } = await invitationModule()
    return execute(() => listRecruitmentInvites(data.eventId, { actorMemberId: id }))
  })

export const inviteRecruitmentMember = createServerFn({ method: 'POST' })
  .validator(recruitmentInvite)
  .handler(async ({ data }) => {
    const id = await memberId()
    const { inviteRecruitmentMember } = await invitationModule()
    return execute(() => inviteRecruitmentMember(data, { actorMemberId: id }))
  })

export const searchGuildInvitees = createServerFn({ method: 'GET' })
  .validator((value: { eventId: string; query: string }) => {
    if (!uuidPattern.test(value.eventId) || typeof value.query !== 'string' || value.query.length > 100) throw new Error('검색어를 확인하십시오.')
    return value
  }).handler(async ({ data }) => {
    const actorMemberId = await memberId()
    const { searchRecruitmentGuild } = await guildInviteModule()
    return execute(() => searchRecruitmentGuild(data.eventId, data.query, { actorMemberId }))
  })

export const sendGuildInvite = createServerFn({ method: 'POST' })
  .validator((value: { eventId: string; commandId: string; subject: string }) => {
    if (!/^\d{17,20}$/.test(value.subject)) throw new Error('서버 멤버를 다시 선택하십시오.')
    return { ...command(value), subject: value.subject }
  }).handler(async ({ data }) => {
    const actorMemberId = await memberId()
    const { inviteGuildPerson } = await guildInviteModule()
    return execute(async () => {
      const result = await inviteGuildPerson(data, { actorMemberId })
      if (result.kind === 'dm') return result
      const origin = new URL(process.env.BETTER_AUTH_URL!)
      if (!['https:', 'http:'].includes(origin.protocol) || origin.username || origin.password) throw new Error('Invalid application URL.')
      return { kind: 'link' as const, url: new URL(result.path, origin.origin).href }
    })
  })

const guildInviteModule = createServerOnlyFn(() => import('../modules/events/guild-invitations.server.js'))

export const createRecruitmentEvent = createServerFn({ method: 'POST' })
  .validator(createInput)
  .handler(async ({ data }) => {
    const id = await memberId()
    const { createEvent } = await eventModule()
    return execute(() => createEvent(data, { actorMemberId: id }, 'web'))
  })

export const editRecruitmentEvent = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = record(value)
    if (!input || typeof input.expectedVersion !== 'string' || !/^\d{1,10}$/.test(input.expectedVersion)
      || !input.period || !input.recruitmentMode || input.description === undefined) throw new Error('수정할 모집 내용을 다시 확인하십시오.')
    return { ...createInput(value), ...command(value), expectedVersion: input.expectedVersion }
  }).handler(async ({ data }) => {
    const actorMemberId = await memberId()
    const { editEvent } = await eventModule()
    return execute(() => editEvent(data, { actorMemberId }))
  })

export const createFollowUp = createServerFn({ method: 'POST' }).validator(command).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { createFollowUpEvent } = await eventModule()
  return execute(() => createFollowUpEvent(data, { actorMemberId }))
})

export const joinRecruitmentEvent = createServerFn({ method: 'POST' }).validator(command).handler(async ({ data }) => {
  const id = await memberId(); const { joinEvent } = await eventModule()
  const { recordJoinFailure } = await import('../observability/join.server.js')
  return execute(() => joinEvent(data, { actorMemberId: id }), recordJoinFailure)
})

export const leaveRecruitmentEvent = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const expected = record(value)?.expectedParticipationId
    return { ...command(value), expectedParticipationId: typeof expected === 'string' && uuidPattern.test(expected) ? expected : undefined }
  })
  .handler(async ({ data }) => {
    const id = await memberId(); const { leaveEvent } = await eventModule()
    return execute(() => {
      if (!data.expectedParticipationId) throw new Error('Current participation is unavailable.')
      return leaveEvent(data, { actorMemberId: id })
    })
  })

export const closeRecruitmentEvent = createServerFn({ method: 'POST' }).validator(command).handler(async ({ data }) => {
  const id = await memberId(); const { closeEvent } = await eventModule()
  return execute(() => closeEvent(data, { actorMemberId: id }))
})

export const setRecruitmentPeriod = createServerFn({ method: 'POST' }).validator((value: unknown) => {
  const input = command(value); const period = periodInput(record(value)?.period, true)
  if (!period) throw new Error('플레이 기간을 다시 확인하십시오.')
  return { ...input, period }
}).handler(async ({ data }) => {
  const id = await memberId(); const { setEventPeriod } = await eventModule()
  return execute(() => setEventPeriod(data, { actorMemberId: id }))
})

export const cancelRecruitmentEvent = createServerFn({ method: 'POST' }).validator(command).handler(async ({ data }) => {
  const id = await memberId(); const { cancelEvent } = await eventModule()
  return execute(() => cancelEvent(data, { actorMemberId: id }))
})

export const reopenRecruitmentEvent = createServerFn({ method: 'POST' }).validator(command).handler(async ({ data }) => {
  const id = await memberId(); const { reopenRecruitment } = await eventModule()
  return execute(() => reopenRecruitment(data, { actorMemberId: id }))
})

export const acceptRecruitmentFinalTime = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    const input = command(value); const recordValue = record(value)
    if (!recordValue || typeof recordValue.proposalId !== 'string' || !uuidPattern.test(recordValue.proposalId)) throw new Error('확정 시간을 다시 확인하십시오.')
    return { ...input, proposalId: recordValue.proposalId }
  })
  .handler(async ({ data }) => {
    const id = await memberId(); const { acceptFinalTime } = await eventModule()
    return execute(() => acceptFinalTime(data, { actorMemberId: id }))
  })

const moderationModule = createServerOnlyFn(() => import('../modules/events/moderation.server.js'))

export const getManagedRecruitments = createServerFn({ method: 'GET' }).validator((value: unknown) => {
  const input = record(value)
  const state = input?.state
  const page = number(input?.page)
  if ((state !== 'active' && state !== 'cancelled' && state !== 'removed') || !page || page < 1 || page > 1_000_000) throw new Error('목록 조건을 확인하십시오.')
  return { state, page } as const
}).handler(async ({ data }) => {
  const id = await memberId()
  const { listManagedRecruitments } = await moderationModule()
  return execute(() => listManagedRecruitments(data, { actorMemberId: id }))
})

export const moderateServerRecruitment = createServerFn({ method: 'POST' }).validator((value: unknown) => {
  const action = record(value)?.action
  if (action !== 'cancel' && action !== 'remove') throw new Error('모집 관리 동작을 확인하십시오.')
  return { ...command(value), action } as const
}).handler(async ({ data }) => {
  const id = await memberId()
  const { moderateRecruitment } = await moderationModule()
  return execute(() => moderateRecruitment(data, { actorMemberId: id }))
})

const eventModule = createServerOnlyFn(() => import('../modules/events/service.js'))
const invitationModule = createServerOnlyFn(() => import('../modules/events/invitations.server.js'))
