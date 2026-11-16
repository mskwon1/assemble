import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RecordValue = Record<string, unknown>

function record(value: unknown): RecordValue | undefined { return value && typeof value === 'object' ? value as RecordValue : undefined }
function nonNegativeInteger(value: unknown): number | undefined { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined }

function settingInput(value: unknown): { readonly expectedRevision: number; readonly enabled: boolean; readonly exposureAcknowledged: boolean } {
  const input = record(value)
  const expectedRevision = nonNegativeInteger(input?.expectedRevision)
  if (expectedRevision === undefined || typeof input?.enabled !== 'boolean' || typeof input.exposureAcknowledged !== 'boolean') throw new Error('채널 현황 설정을 다시 확인해 주세요.')
  return { expectedRevision, enabled: input.enabled, exposureAcknowledged: input.exposureAcknowledged }
}

function actionInput(value: unknown): { readonly action: 'recreate' | 'retry'; readonly bindingId: string; readonly expectedRevision: number; readonly duplicateRiskAcknowledged?: boolean } {
  const input = record(value)
  const bindingId = typeof input?.bindingId === 'string' ? input.bindingId : undefined
  const expectedRevision = nonNegativeInteger(input?.expectedRevision)
  const action = input?.action
  if (!bindingId || !uuid.test(bindingId) || expectedRevision === undefined || (action !== 'recreate' && action !== 'retry')) throw new Error('채널 현황 작업을 다시 확인해 주세요.')
  return { action, bindingId, expectedRevision, ...(input?.duplicateRiskAcknowledged === true ? { duplicateRiskAcknowledged: true } : {}) }
}

async function memberId(): Promise<string> {
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('로그인이 필요합니다.')
  return viewer.id
}

function message(error: unknown): string {
  if (!(error instanceof Error)) return 'Discord 채널 현황을 처리하지 못했습니다. 최신 상태를 확인해 주세요.'
  if (error.message === 'An active administrator is required.') return '관리자만 Discord 채널 현황을 관리할 수 있어요.'
  if (error.message === 'Discord channel status settings changed. Refresh and try again.' || error.message === 'Discord channel status changed. Refresh and try again.') return '다른 관리자가 설정을 바꿨어요. 최신 상태를 확인한 뒤 다시 시도해 주세요.'
  if (error.message === 'Discord channel status configuration is required.' || error.message === 'Discord channel status configuration or exposure acknowledgement is required.') return 'Discord 서버 ID, 명령 채널 ID, localhost가 아닌 HTTPS 공개 주소를 먼저 설정해 주세요.'
  if (error.message === 'Discord channel status channel configuration is invalid.') return '설정한 채널이 이 Discord 서버의 일반 텍스트 채널인지, 봇이 채널을 볼 수 있는지 확인해 주세요.'
  if (error.message === 'Existing Discord channel status must be stopped before changing the channel.') return '기존 채널 상태 메시지를 정리한 뒤 다른 채널로 바꿀 수 있어요.'
  if (error.message === 'Existing Discord channel status must be stopped before enabling again.') return '기존 상태 메시지의 참가자 태그와 입력 버튼 정리가 끝난 뒤 다시 게시를 켤 수 있어요.'
  if (error.message === 'Discord channel status is currently being synchronized.') return '이 채널 현황을 처리 중이에요. 잠시 뒤 다시 시도해 주세요.'
  if (error.message === 'Discord channel status binding is unavailable.' || error.message === 'Discord channel status action is unavailable.') return '이 채널 현황은 이미 바뀌었어요. 최신 상태를 확인한 뒤 다시 시도해 주세요.'
  if (error.message === 'Discord channel status cannot be recreated.') return '채널 현황 공유가 켜져 있을 때만 새 상태 메시지를 게시할 수 있어요.'
  if (error.message === 'Duplicate risk acknowledgement is required.') return '이전 생성 결과가 늦게 도착하면 메시지가 중복될 수 있음을 확인해 주세요.'
  return 'Discord 채널 현황을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도해 주세요.'
}

async function execute<T>(operation: () => Promise<T>): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }> {
  try { return { ok: true, value: await operation() } } catch (error) { return { ok: false, message: message(error) } }
}

export const getChannelStatusSettings = createServerFn({ method: 'GET' }).handler(async () => {
  const actorMemberId = await memberId()
  const { getChannelStatusSettings: read } = await channelStatusModule()
  return execute(() => read({ actorMemberId }))
})

export const setChannelStatusEnabled = createServerFn({ method: 'POST' }).validator(settingInput).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { setChannelStatusEnabled: update } = await channelStatusModule()
  return execute(() => update(data, { actorMemberId }))
})

export const requestChannelStatusAction = createServerFn({ method: 'POST' }).validator(actionInput).handler(async ({ data }) => {
  const actorMemberId = await memberId()
  const { requestChannelStatusAction: request } = await channelStatusModule()
  return execute(() => request(data, { actorMemberId }))
})

const channelStatusModule = createServerOnlyFn(() => import('../modules/discord-channel-status/service.server.js'))
