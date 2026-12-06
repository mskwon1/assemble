import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

type Range = { readonly startAt: string; readonly endAt: string }
type Mutation = { readonly commandId: string; readonly eventId: string; readonly roundId: string; readonly participationId: string; readonly ranges: readonly Range[] }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const command = /^[A-Za-z0-9_:-]{1,128}$/

function object(value: unknown): Record<string, unknown> | undefined { return value && typeof value === 'object' ? value as Record<string, unknown> : undefined }
function string(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined }
function integer(value: unknown): number | undefined { return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined }
function base(value: unknown): { readonly commandId: string; readonly eventId: string; readonly roundId: string } {
  const input = object(value); const commandId = string(input?.commandId); const eventId = string(input?.eventId); const roundId = string(input?.roundId)
  if (!commandId || !command.test(commandId) || !eventId || !uuid.test(eventId) || !roundId || !uuid.test(roundId)) throw new Error('요청 형식이 올바르지 않습니다.')
  return { commandId, eventId, roundId }
}
function ranges(value: unknown): readonly Range[] {
  if (!Array.isArray(value)) throw new Error('가능한 시간을 다시 확인하십시오.')
  return value.map((range) => { const item = object(range); const startAt = string(item?.startAt); const endAt = string(item?.endAt); if (!startAt || !endAt) throw new Error('가능한 시간을 다시 확인하십시오.'); return { startAt, endAt } })
}
function mutation(value: unknown): Mutation {
  const input = object(value); const initial = base(value); const participationId = string(input?.participationId)
  if (!participationId || !uuid.test(participationId)) throw new Error('현재 참가 정보를 다시 확인하십시오.')
  return { ...initial, participationId, ranges: ranges(input?.ranges) }
}
function deadline(value: unknown) { const input = object(value); const initial = base(value); const deadlineAt = string(input?.deadlineAt); if (!deadlineAt) throw new Error('기한을 다시 확인하십시오.'); return { ...initial, deadlineAt } }
function period(value: unknown) { const input = object(value); const initial = base(value); const selected = object(input?.period); if (selected?.kind === 'day' && typeof selected.date === 'string') return { ...initial, period: { kind: 'day' as const, date: selected.date } }; if (selected?.kind === 'week' && typeof selected.monday === 'string') return { ...initial, period: { kind: 'week' as const, monday: selected.monday } }; const year = integer(selected?.year); const month = integer(selected?.month); if (selected?.kind === 'month' && year && month) return { ...initial, period: { kind: 'month' as const, year, month } }; throw new Error('기간을 다시 확인하십시오.') }
async function memberId(): Promise<string> { const viewer = await getViewerForRequest(getRequest()); if (!viewer) throw new Error('로그인이 필요합니다.'); return viewer.id }
function message(error: unknown): string { if (!(error instanceof Error)) return '요청을 처리하지 못했습니다. 잠시 후 다시 시도하십시오.'; if (error.message === 'Availability request is no longer current.') return '현재 회차 또는 기한이 변경되었습니다. 최신 상태를 확인하십시오.'; if (error.message === 'Availability range is invalid.' || error.message === 'Availability time must include an offset.') return '가능한 시간은 기간 안의 30분 단위로 입력하십시오.'; if (error.message === 'Availability is shorter than the play duration.') return '선택한 시간 중 플레이 시간 이상 연속으로 가능한 구간을 하나 이상 입력하십시오.'; if (error.message === 'Availability deadline cannot be changed.') return '방장만 이번 시간 입력의 마감 시간을 바꿀 수 있습니다. 지금보다 늦은 시간을 선택하십시오.'; if (error.message === 'Availability period is unchanged.') return '현재와 다른 플레이 기간을 선택하십시오.'; if (error.message === 'Availability period cannot be changed.') return '전원이 제출했고 공통 시간이 없을 때만 기간을 바꿀 수 있습니다.'; if (error.message === 'Command ID was reused with different input.') return '입력이 변경되었습니다. 다시 시도하십시오.'; return '요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.' }
async function execute<T>(operation: () => Promise<T>): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }> { try { return { ok: true, value: await operation() } } catch (error) { return { ok: false, message: message(error) } } }

export const getAvailabilityView = createServerFn({ method: 'GET' }).validator((value: unknown) => { const input = object(value); const eventId = string(input?.eventId); const roundId = string(input?.roundId); if (!eventId || !uuid.test(eventId) || (roundId !== undefined && !uuid.test(roundId))) throw new Error('시간 입력 화면을 찾을 수 없습니다.'); return { eventId, ...(roundId ? { roundId } : {}) } }).handler(async ({ data }) => { const id = await memberId(); const { getAvailability } = await availabilityModule(); return execute(() => getAvailability(id, data)) })
export const saveAvailability = createServerFn({ method: 'POST' }).validator(mutation).handler(async ({ data }) => { const id = await memberId(); const { saveAvailabilityDraft } = await availabilityModule(); return execute(() => saveAvailabilityDraft(data, { actorMemberId: id })) })
export const submitAvailability = createServerFn({ method: 'POST' }).validator(mutation).handler(async ({ data }) => { const id = await memberId(); const { submitAvailability } = await availabilityModule(); return execute(() => submitAvailability(data, { actorMemberId: id })) })
export const updateAvailabilityDeadline = createServerFn({ method: 'POST' }).validator(deadline).handler(async ({ data }) => { const id = await memberId(); const { setAvailabilityDeadline } = await availabilityModule(); return execute(() => setAvailabilityDeadline(data, { actorMemberId: id })) })
export const updateAvailabilityPeriod = createServerFn({ method: 'POST' }).validator(period).handler(async ({ data }) => { const id = await memberId(); const { changeAvailabilityPeriod } = await availabilityModule(); return execute(() => changeAvailabilityPeriod(data, { actorMemberId: id })) })
export const listAvailabilityRequests = createServerFn({ method: 'GET' }).handler(async () => { const id = await memberId(); const { listAvailabilityRequests } = await availabilityModule(); return execute(() => listAvailabilityRequests(id)) })

const availabilityModule = createServerOnlyFn(() => import('../modules/events/availability.js'))
