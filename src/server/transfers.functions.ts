import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{3,4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const command = /^[A-Za-z0-9_:-]{1,128}$/

function record(value: unknown): Record<string, unknown> | undefined { return value && typeof value === 'object' ? value as Record<string, unknown> : undefined }
function string(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined }
function event(value: unknown): { readonly eventId: string } { const eventId = string(record(value)?.eventId); if (!eventId || !uuid.test(eventId)) throw new Error('방장 넘기기 정보를 찾을 수 없습니다.'); return { eventId } }
function commandEvent(value: unknown): { readonly commandId: string; readonly eventId: string } { const input = record(value); const base = event(value); const commandId = string(input?.commandId); if (!commandId || !command.test(commandId)) throw new Error('요청 형식이 올바르지 않습니다.'); return { ...base, commandId } }
function request(value: unknown) { const input = record(value); const base = commandEvent(value); const targetParticipationId = string(input?.targetParticipationId); if (!targetParticipationId || !uuid.test(targetParticipationId)) throw new Error('참가자를 다시 선택해 주세요.'); return { ...base, targetParticipationId } }
function response(value: unknown): { readonly commandId: string; readonly eventId: string; readonly transferId: string; readonly answer: 'accept' | 'reject' } { const input = record(value); const base = commandEvent(value); const transferId = string(input?.transferId); const answer = input?.answer; if (!transferId || !uuid.test(transferId) || (answer !== 'accept' && answer !== 'reject')) throw new Error('응답을 다시 확인해 주세요.'); return { ...base, transferId, answer } }
function view(value: unknown) { const input = record(value); const base = event(value); const transferId = string(input?.transferId); if (!transferId || !uuid.test(transferId)) throw new Error('방장 넘기기 정보를 찾을 수 없습니다.'); return { ...base, transferId } }
async function memberId(): Promise<string> { const viewer = await getViewerForRequest(getRequest()); if (!viewer) throw new Error('로그인이 필요합니다.'); return viewer.id }
function message(error: unknown): string { if (!(error instanceof Error)) return '요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도해 주세요.'; if (error.message === 'Command ID was reused with different input.') return '입력이 변경됐어요. 최신 상태를 확인한 뒤 다시 시도해 주세요.'; if (error.message === 'Only the host can transfer the event.') return '방장만 방장을 넘길 수 있어요.'; if (error.message === 'Transfer target must be another current participant.') return '현재 참여 중인 다른 참가자를 선택해 주세요.'; if (error.message === 'Host transfer is no longer available.') return '방장 넘기기 요청이 이미 처리되었거나 최신 상태가 아니에요.'; return '요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도해 주세요.' }
async function execute<T>(operation: () => Promise<T>): Promise<{ readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string }> { try { return { ok: true, value: await operation() } } catch (error) { return { ok: false, message: message(error) } } }

export const requestHostTransfer = createServerFn({ method: 'POST' }).validator(request).handler(async ({ data }) => { const actorMemberId = await memberId(); const { requestHostTransfer } = await transferModule(); return execute(() => requestHostTransfer(data, { actorMemberId })) })
export const respondHostTransfer = createServerFn({ method: 'POST' }).validator(response).handler(async ({ data }) => { const actorMemberId = await memberId(); const { respondHostTransfer } = await transferModule(); return execute(() => respondHostTransfer(data, { actorMemberId })) })
export const getHostTransferView = createServerFn({ method: 'GET' }).validator(view).handler(async ({ data }) => { const actorMemberId = await memberId(); const { getHostTransfer } = await transferModule(); return execute(() => getHostTransfer(actorMemberId, data)) })
export const listHostTransferRequests = createServerFn({ method: 'GET' }).handler(async () => { const actorMemberId = await memberId(); const { listHostTransferRequests } = await transferModule(); return execute(() => listHostTransferRequests(actorMemberId)) })

const transferModule = createServerOnlyFn(() => import('../modules/events/transfers.js'))
