import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RecordValue = Record<string, unknown>

function record(value: unknown): RecordValue | undefined { return value && typeof value === 'object' ? value as RecordValue : undefined }
function text(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined }
function positiveInteger(value: unknown): number | undefined { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined }

function eventInput(value: unknown): { readonly eventId: string } {
  const eventId = text(record(value)?.eventId)
  if (!eventId || !uuid.test(eventId)) throw new Error('모집 정보를 찾을 수 없습니다.')
  return { eventId }
}

function settingsInput(value: unknown): { readonly expectedRevision: number; readonly enabled: boolean; readonly exposureAcknowledged: boolean } {
  const input = record(value)
  const expectedRevision = positiveInteger(input?.expectedRevision)
  if (expectedRevision === undefined || typeof input?.enabled !== 'boolean' || typeof input.exposureAcknowledged !== 'boolean') throw new Error('게시 설정을 다시 확인해 주세요.')
  return { expectedRevision, enabled: input.enabled, exposureAcknowledged: input.exposureAcknowledged }
}

function actionInput(value: unknown): {
  readonly action: 'adopt' | 'cleanup' | 'inspect' | 'recreate' | 'restore' | 'retry'
  readonly bindingId: string
  readonly duplicateRiskAcknowledged?: boolean
  readonly expectedRevision: number
  readonly remoteEventUrl?: string
  readonly remoteOwnershipAcknowledged?: boolean
} {
  const input = record(value)
  const bindingId = text(input?.bindingId)
  const expectedRevision = positiveInteger(input?.expectedRevision)
  const action = input?.action
  if (!bindingId || !uuid.test(bindingId) || expectedRevision === undefined || (action !== 'adopt' && action !== 'cleanup' && action !== 'inspect' && action !== 'recreate' && action !== 'restore' && action !== 'retry')) throw new Error('Discord 이벤트 작업을 다시 확인해 주세요.')
  const remoteEventUrl = text(input?.remoteEventUrl)
  if (remoteEventUrl !== undefined && remoteEventUrl.length > 500) throw new Error('Discord 이벤트 주소를 다시 확인해 주세요.')
  return {
    action,
    bindingId,
    expectedRevision,
    ...(remoteEventUrl ? { remoteEventUrl } : {}),
    ...(input?.duplicateRiskAcknowledged === true ? { duplicateRiskAcknowledged: true } : {}),
    ...(input?.remoteOwnershipAcknowledged === true ? { remoteOwnershipAcknowledged: true } : {}),
  }
}

async function memberId(): Promise<string> {
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('로그인이 필요합니다.')
  return viewer.id
}

function message(error: unknown): string {
  if (!(error instanceof Error)) return 'Discord 예약 이벤트 상태를 처리하지 못했습니다. 최신 상태를 확인해 주세요.'
  if (error.message === 'An active administrator is required.') return '관리자만 Discord 예약 이벤트 게시를 관리할 수 있어요.'
  if (error.message === 'Event is unavailable.') return '이 모집의 Discord 예약 이벤트 정보를 볼 수 없어요.'
  if (error.message === 'Discord publication settings changed. Refresh and try again.' || error.message === 'Discord publication changed. Refresh and try again.') return '다른 관리자가 설정을 바꿨어요. 최신 상태를 확인한 뒤 다시 시도해 주세요.'
  if (error.message === 'Discord publication configuration or exposure acknowledgement is required.') return '서버 전체 공개 범위를 확인하고 Discord 서버 ID와 HTTPS 공개 주소를 설정해 주세요.'
  if (error.message === 'Discord event public origin is invalid.') return 'Discord 이벤트 공개 주소는 localhost가 아닌 HTTPS 주소여야 해요.'
  if (error.message === 'Existing Discord event cleanup must finish before publishing again.') return '기존 Discord 이벤트 정리가 끝난 뒤 다시 게시를 켤 수 있어요. 작업 상태를 확인해 주세요.'
  if (error.message === 'Existing Discord event cleanup must finish before changing the server.') return '기존 Discord 이벤트 정리가 끝난 뒤 서버를 변경할 수 있어요. 작업 상태를 확인해 주세요.'
  if (error.message === 'Discord publication is currently being synchronized.') return '이 Discord 이벤트를 처리 중이에요. 잠시 뒤 상태를 다시 확인해 주세요.'
  if (error.message === 'Discord publication is no longer a future final schedule.') return '현재 확정된 미래 약속에만 이 작업을 요청할 수 있어요. 상태를 새로 확인해 주세요.'
  if (error.message === 'Discord event link is required.') return '연결할 Discord 이벤트 주소를 입력해 주세요.'
  if (error.message === 'Discord event link is invalid.' || error.message === 'Discord event link is unavailable.') return '이 Discord 서버의 유효한 이벤트 주소를 입력해 주세요.'
  if (error.message === 'Duplicate risk acknowledgement is required.') return '중복 이벤트가 생길 수 있음을 확인해 주세요.'
  if (error.message === 'Remote ownership acknowledgement is required.') return '이 이벤트가 이 약속의 Discord 이벤트인지 확인해 주세요.'
  return 'Discord 예약 이벤트 상태를 처리하지 못했습니다. 최신 상태를 확인해 주세요.'
}

async function execute<T>(operation: () => Promise<T>): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }> {
  try { return { ok: true, value: await operation() } } catch (error) { return { ok: false, message: message(error) } }
}

export const getEventPublication = createServerFn({ method: 'GET' }).validator(eventInput).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { getEventPublication: read } = await discordEventsModule()
  return execute(() => read(actorMemberId, data.eventId))
})

export const getPublicationSettings = createServerFn({ method: 'GET' }).handler(async () => {
  const actorMemberId = await memberId()
  const { getPublicationSettings: read } = await discordEventsModule()
  return execute(() => read({ actorMemberId }))
})

export const setPublicationEnabled = createServerFn({ method: 'POST' }).validator(settingsInput).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { setPublicationEnabled: update } = await discordEventsModule()
  return execute(() => update(data, { actorMemberId }))
})

export const requestPublicationAction = createServerFn({ method: 'POST' }).validator(actionInput).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { requestPublicationAction: request } = await discordEventsModule()
  return execute(() => request(data, { actorMemberId }))
})

const discordEventsModule = createServerOnlyFn(() => import('../modules/discord-events/service.js'))
