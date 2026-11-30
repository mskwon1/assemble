import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import type { InteractionAutocompleteRegistry, InteractionCommand, InteractionReceipt, InteractionRegistry } from '../interactions.server.js'
import { EventError, acceptFinalTime, closeEvent, createEvent, joinEvent, leaveEvent, listEventPage, validateEventPeriod, type EventPageMode, type EventSummary } from '../../events/service.js'
import { normalizeDescription } from '../../events/description.js'
import { searchCatalogGamesWith } from '../../games/service.js'
import { formatSteamPrice, freshSteamPrice, steamStoreUrl, type SteamPrice } from '../../games/store-price.js'
import { proposalActionPurposes, proposalActionRegistry, proposalStatusRegistry } from './proposal-actions.server.js'

import { recruitmentModeLabel } from '../../events/recruitment-mode.js'
import { pageNavigationHint, undecidedPeriodText } from '../recruitment-card.js'

const bindingLifetimeMilliseconds = 15 * 60 * 1000
const discordEmbedTextLimit = 6_000
const eventPageSize = 4
const maximumEventEmbedTitleLength = 256
const maximumEventEmbedDescriptionLength = Math.floor(discordEmbedTextLimit / eventPageSize) - maximumEventEmbedTitleLength
const rootCommand = '약속'
const purposes = ['event.join.v1', 'event.leave.v1', 'event.close.v1', 'event.accept-final.v1', 'event.page.v1', ...proposalActionPurposes] as const
export const productionInteractionCommands: ReadonlySet<string> = new Set([rootCommand])
export const productionComponentPurposes: ReadonlySet<string> = new Set(purposes)
export const productionStatusComponentPurposes: ReadonlySet<string> = new Set(proposalActionPurposes)

type Purpose = Exclude<typeof purposes[number], typeof proposalActionPurposes[number]>
type BindingPayload = { readonly v: 1; readonly eventId?: string; readonly participationId?: string; readonly proposalId?: string; readonly mode?: EventPageMode; readonly cursor?: { readonly createdAt: string; readonly id: string } }
type Option = { readonly name?: unknown; readonly value?: unknown; readonly options?: unknown }

function options(value: unknown): readonly Option[] { return Array.isArray(value) ? value.filter((item): item is Option => Boolean(item) && typeof item === 'object') : [] }
function optionValue(input: unknown, name: string): unknown { for (const option of options(input)) { if (option.name === name) return option.value; const nested = optionValue(option.options, name); if (nested !== undefined) return nested } return undefined }
function stringOption(input: unknown, name: string): string | undefined { const value = optionValue(input, name); return typeof value === 'string' ? value : undefined }
function integerOption(input: unknown, name: string): number | undefined { const value = optionValue(input, name); return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined }
function selectedGameAppId(input: unknown): number | undefined { const value = stringOption(input, '게임'); if (!value || !/^[1-9]\d*$/.test(value)) return undefined; const appId = Number(value); return Number.isSafeInteger(appId) ? appId : undefined }
function subcommand(input: unknown): string | undefined { for (const option of options(input)) { if ((option.name === '목록' || option.name === '내일정' || option.name === '만들기' || option.name === '마감' || option.name === '도움말') && (option.options !== undefined || option.value === undefined)) return option.name } return undefined }
function korea(value: string): string { return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' }).format(new Date(value)) }
function koreaTime(value: string): string { return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(value)) }
function webOrigin(): string | undefined { const raw = process.env.BETTER_AUTH_URL; if (!raw) return undefined; try { const url = new URL(raw); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.origin : undefined } catch { return undefined } }
function canonicalEventUrl(eventId: string): string | undefined { const origin = webOrigin(); return origin ? new URL(`/parties/${encodeURIComponent(eventId)}`, origin).toString() : undefined }
function content(lines: readonly string[]): string { return lines.filter(Boolean).join('\n').slice(0, 2_000) }
function periodGuidance(kind: 'week' | 'month'): string { return kind === 'week' ? '주 단위 모집은 기준일에 월요일 날짜(YYYY-MM-DD)를 입력하십시오. 연도와 월은 입력하지 않아도 됩니다.' : '월 단위 모집은 연도와 월(1~12)을 입력하십시오. 기준일은 입력하지 않아도 됩니다.' }
function escapedDescription(value: string): string { return value.replace(/([\\`*_~|>])/g, '\\$1') }
function takeText(value: string, maximumLength: number): string { let result = ''; for (const character of value) { if (result.length + character.length > maximumLength) break; result += character } return result }
function periodText(event: EventSummary): string {
  if (event.period.kind === 'undecided') return undecidedPeriodText[event.phase === 'cancelled' ? 'cancelled' : event.recruitmentStatus]
  return `${event.period.kind === 'week' ? '주' : '월'}: ${korea(event.period.startsAt)}`
}
function priceText(event: EventSummary): string {
  return `Steam 한국 상점: ${formatSteamPrice(event.game.price)}\n${steamStoreUrl(event.game.appId)}`
}
async function priceForGame(client: PoolClient, appId: number): Promise<SteamPrice | null> {
  const result = await client.query<{ readonly price: SteamPrice | null; readonly checkedAt: Date | null }>('SELECT kr_price AS price,kr_price_checked_at AS "checkedAt" FROM steam_games WHERE app_id=$1', [appId])
  const game = result.rows[0]
  return game ? freshSteamPrice(game.price, game.checkedAt) : null
}
function readinessGuidance(retry: string): string { const origin = webOrigin(); return content(['Discord 수신 준비가 필요합니다. 설정에서 DM 수신에 동의한 뒤 테스트 DM을 보내십시오. 받은 링크에서 수신을 확인하면 됩니다.', origin ? new URL('/settings', origin).toString() : '', retry]) }
function payload(value: unknown): BindingPayload | undefined { if (!value || typeof value !== 'object') return undefined; const candidate = value as Record<string, unknown>; if (candidate.v !== 1) return undefined; const eventId = typeof candidate.eventId === 'string' ? candidate.eventId : undefined; const participationId = typeof candidate.participationId === 'string' ? candidate.participationId : undefined; const proposalId = typeof candidate.proposalId === 'string' ? candidate.proposalId : undefined; const mode = candidate.mode === 'all' || candidate.mode === 'mine' || candidate.mode === 'host-closeable' ? candidate.mode : undefined; const cursor = candidate.cursor && typeof candidate.cursor === 'object' ? candidate.cursor as Record<string, unknown> : undefined; return { v: 1, ...(eventId ? { eventId } : {}), ...(participationId ? { participationId } : {}), ...(proposalId ? { proposalId } : {}), ...(mode ? { mode } : {}), ...(typeof cursor?.createdAt === 'string' && typeof cursor.id === 'string' ? { cursor: { createdAt: cursor.createdAt, id: cursor.id } } : {}) } }

async function pendingBinding(client: PoolClient, command: InteractionCommand, purpose: Purpose, value: BindingPayload): Promise<{ readonly id: string; readonly actionKey: string }> {
  if (!command.interactionInboxId || !command.guildId || !command.channelId) throw new Error('Guild context is unavailable.')
  const id = randomUUID(); const actionKey = randomUUID()
  await client.query(`INSERT INTO discord_interaction_action_bindings (id,member_id,action_key,normalized_payload,purpose,source_kind,guild_id,channel_id,source_inbox_id,expires_at)
    VALUES ($1,$2,$3,$4,$5,'guild_component',$6,$7,$8,$9)`, [id, command.actorMemberId, actionKey, JSON.stringify(value), purpose, command.guildId, command.channelId, command.interactionInboxId, new Date(Date.now() + bindingLifetimeMilliseconds)])
  return { id, actionKey }
}

type Button = { readonly type: 2; readonly style: 1 | 2 | 4; readonly label: string; readonly custom_id: string }
function actionLabel(action: string, event: EventSummary, cardNumber: number): string { return `${action} · ${cardNumber}번 ${(event.game.name ?? `Steam #${event.game.appId}`).slice(0, 64)}`.slice(0, 80) }
async function eventButtons(command: InteractionCommand, event: EventSummary & { readonly actorParticipationId: string | null }, cardNumber: number): Promise<{ readonly buttons: readonly Button[]; readonly bindingIds: readonly string[] }> {
  const actions: { readonly purpose: Purpose; readonly label: string; readonly style: 1 | 2 | 4; readonly value: BindingPayload }[] = []
  if (event.canJoin) actions.push({ purpose: 'event.join.v1', label: actionLabel('참가', event, cardNumber), style: 1, value: { v: 1, eventId: event.id } })
  if (event.canLeave && event.actorParticipationId) actions.push({ purpose: 'event.leave.v1', label: actionLabel('참가 취소', event, cardNumber), style: 4, value: { v: 1, eventId: event.id, participationId: event.actorParticipationId } })
  if (event.canClose) actions.push({ purpose: 'event.close.v1', label: actionLabel('모집 마감', event, cardNumber), style: 4, value: { v: 1, eventId: event.id } })
  if (event.canAcceptFinalTime && event.finalSchedule) actions.push({ purpose: 'event.accept-final.v1', label: actionLabel('이 시간에 참가', event, cardNumber), style: 1, value: { v: 1, eventId: event.id, proposalId: event.finalSchedule.proposalId } })
  const bindings = await Promise.all(actions.map((action) => pendingBinding(command.client, command, action.purpose, action.value)))
  return { buttons: bindings.map((binding, index) => ({ type: 2, style: actions[index]!.style, label: actions[index]!.label, custom_id: binding.actionKey })), bindingIds: bindings.map((binding) => binding.id) }
}

async function eventPage(command: InteractionCommand, mode: EventPageMode, cursor?: { readonly createdAt: string; readonly id: string }): Promise<InteractionReceipt> {
  const page = await listEventPage(command.client, { actorMemberId: command.actorMemberId, mode, cursor })
  const rows: { readonly type: 1; readonly components: readonly Button[] }[] = []; const bindingIds: string[] = []
  const embeds = []
  for (const [index, event] of page.events.entries()) {
    const cardNumber = index + 1; const actions = await eventButtons(command, event, cardNumber); bindingIds.push(...actions.bindingIds)
    if (actions.buttons.length) rows.push({ type: 1, components: actions.buttons })
    const schedule = event.finalSchedule ? `\n확정: ${koreaTime(event.finalSchedule.startsAt)} ~ ${koreaTime(event.finalSchedule.endsAt)}` : ''
    const link = canonicalEventUrl(event.id)
    const state = event.phase === 'uncoordinated' ? (event.recruitmentStatus === 'open' ? '모집 중' : '모집 마감') : event.phase === 'availability' ? '가능 시간 입력 중' : event.phase === 'proposed' ? '시간 동의 대기' : event.phase === 'final' ? '일정 확정' : '모집 취소'
    const title = `${cardNumber}. ${event.game.name ?? `Steam #${event.game.appId}`}`.slice(0, maximumEventEmbedTitleLength)
    const prefix = `${state} · ${recruitmentModeLabel(event.recruitmentMode)}${event.invitationRequired ? ' · 방장이 초대한 회원만 참가할 수 있습니다.' : ''}\n${event.host.displayName} · ${event.participantCount}/${event.capacity}명 · ${event.durationMinutes}분\n${periodText(event)}\n${priceText(event)}`
    const buttonHint = actions.buttons.length ? '\n버튼은 15분 뒤 만료됩니다. 만료되면 /약속 목록을 다시 실행하십시오.' : ''
    const suffix = `${schedule}${link ? `\n${link}` : ''}${buttonHint}`
    const descriptionPrefix = event.description ? '\n설명:\n' : ''
    const descriptionBudget = Math.max(0, maximumEventEmbedDescriptionLength - prefix.length - suffix.length - descriptionPrefix.length)
    const description = event.description ? `${descriptionPrefix}${takeText(escapedDescription(event.description), descriptionBudget)}` : ''
    embeds.push({ title, description: takeText(`${prefix}${description}${suffix}`, maximumEventEmbedDescriptionLength) })
  }
  if (page.nextCursor) { const next = await pendingBinding(command.client, command, 'event.page.v1', { v: 1, mode, cursor: page.nextCursor }); bindingIds.push(next.id); rows.push({ type: 1, components: [{ type: 2, style: 2, label: '다음 목록', custom_id: next.actionKey }] }) }
  const pageHint = page.nextCursor ? pageNavigationHint(mode) : ''
  return { version: 1, content: content([pageHint, page.events.length ? '' : '표시할 모집이 없습니다.', webOrigin() ? '' : '웹 주소 설정이 필요합니다.']), ...(embeds.length ? { embeds } : {}), ...(rows.length ? { components: rows } : {}), bindingTransition: { activateBindingIds: bindingIds, retireSource: command.sourceKind === 'guild_component' } }
}

async function slash(command: InteractionCommand): Promise<InteractionReceipt> {
  const action = subcommand(command.payload)
  if (action === '도움말') {
    const origin = webOrigin()
    return { version: 1, content: content([
      '**하면하지 명령어**',
      '`/약속 목록` — 모집을 찾아 참가합니다.',
      '`/약속 만들기` — 게임, 인원, 플레이 시간을 정해 모집을 엽니다.',
      '`/약속 내일정` — 내가 참가한 약속을 확인합니다.',
      '`/약속 마감` — 방장인 내가 마감할 수 있는 모집을 확인합니다.',
      origin ? `[스크린샷으로 보는 이용 가이드](${new URL('/guide', origin)})` : '웹의 모집 홈이나 내 설정에서 이용 가이드를 열 수 있습니다.',
    ]) }
  }
  if (action === '목록') return eventPage(command, 'all')
  if (action === '내일정') return eventPage(command, 'mine')
  if (action === '마감') return eventPage(command, 'host-closeable')
  if (action !== '만들기') return { version: 1, content: '사용 가능한 명령은 `/약속 도움말`에서 확인할 수 있습니다.' }
  const gameAppId = selectedGameAppId(command.payload); const minimum = integerOption(command.payload, '최소인원'); const capacity = integerOption(command.payload, '최대인원'); const durationMinutes = integerOption(command.payload, '플레이시간'); const periodKind = stringOption(command.payload, '기간'); const rawDescription = optionValue(command.payload, '설명')
  if (!gameAppId || !minimum || !capacity || !durationMinutes || (periodKind !== undefined && periodKind !== 'undecided' && periodKind !== 'week' && periodKind !== 'month')) return { version: 1, content: '게임, 최소/최대 인원과 30분 단위 플레이 시간을 확인하십시오.' }
  const recruitmentMode = optionValue(command.payload, '모집방식') ?? 'open'
  if (recruitmentMode !== 'open' && recruitmentMode !== 'invite') return { version: 1, content: '모집 방식을 다시 선택하십시오.' }
  const period = periodKind === 'week' ? { kind: 'week' as const, monday: stringOption(command.payload, '기준일') ?? '' } : periodKind === 'month' ? { kind: 'month' as const, year: integerOption(command.payload, '연도') ?? 0, month: integerOption(command.payload, '월') ?? 0 } : { kind: 'undecided' as const }
  let description: string | null
  try { description = normalizeDescription(rawDescription) } catch { return { version: 1, content: '모집 설명은 500자 이내의 일반 텍스트로 입력하십시오.' } }
  if (period.kind !== 'undecided') try { validateEventPeriod(period) } catch (error) { if (error instanceof EventError) return { version: 1, content: periodGuidance(period.kind) }; throw error }
  await command.client.query('SAVEPOINT discord_business')
  let result
  try {
    result = await createEvent({ commandId: command.commandId, gameAppId, minimum, capacity, durationMinutes, period, description, recruitmentMode }, { actorMemberId: command.actorMemberId, client: command.client })
    await command.client.query('RELEASE SAVEPOINT discord_business')
  } catch (error) {
    await command.client.query('ROLLBACK TO SAVEPOINT discord_business')
    await command.client.query('RELEASE SAVEPOINT discord_business')
    if (error instanceof EventError) return { version: 1, content: error.message === 'Discord delivery readiness is required.' ? readinessGuidance('준비를 마친 뒤 /약속 만들기를 다시 실행하십시오.') : '요청을 처리할 수 없습니다. 입력과 최신 모집 상태를 확인하십시오.' }
    throw error
  }
  const link = canonicalEventUrl(result.eventId)
  const price = await priceForGame(command.client, gameAppId)
  // Discord can otherwise append a second Steam price from its own locale.
  const storeLink = `<${steamStoreUrl(gameAppId)}>`
  return { version: 1, content: content([
    '모집을 만들었습니다.', recruitmentModeLabel(recruitmentMode), `Steam 한국 상점: ${formatSteamPrice(price)}`, storeLink,
    description ? `설명: ${escapedDescription(description)}` : '',
    period.kind === 'undecided' ? '일정은 아직 정하지 않았습니다. 모집을 마감한 뒤 웹 상세에서 기간을 정하면 시간 조율을 시작합니다.' : '',
    link ?? '웹 주소 설정이 필요합니다.',
  ]) }
}

async function component(command: InteractionCommand): Promise<InteractionReceipt> {
  const input = payload(command.payload); if (!input || !command.bindingPurpose) return { version: 1, content: '이 버튼은 더 이상 사용할 수 없습니다.' }
  if (command.bindingPurpose === 'event.page.v1') return eventPage(command, input.mode ?? 'all', input.cursor)
  if (!input.eventId) return { version: 1, content: '모집 정보를 찾을 수 없습니다.' }
  await command.client.query('SAVEPOINT discord_business')
  try {
    if (command.bindingPurpose === 'event.join.v1') await joinEvent({ commandId: command.commandId, eventId: input.eventId }, { actorMemberId: command.actorMemberId, client: command.client })
    else if (command.bindingPurpose === 'event.leave.v1' && input.participationId) await leaveEvent({ commandId: command.commandId, eventId: input.eventId, expectedParticipationId: input.participationId }, { actorMemberId: command.actorMemberId, client: command.client })
    else if (command.bindingPurpose === 'event.close.v1') await closeEvent({ commandId: command.commandId, eventId: input.eventId }, { actorMemberId: command.actorMemberId, client: command.client })
    else if (command.bindingPurpose === 'event.accept-final.v1' && input.proposalId) await acceptFinalTime({ commandId: command.commandId, eventId: input.eventId, proposalId: input.proposalId }, { actorMemberId: command.actorMemberId, client: command.client })
    else return { version: 1, content: '이 버튼은 더 이상 사용할 수 없습니다.' }
    await command.client.query('RELEASE SAVEPOINT discord_business')
  } catch (error) {
    await command.client.query('ROLLBACK TO SAVEPOINT discord_business')
    await command.client.query('RELEASE SAVEPOINT discord_business')
    if (!(error instanceof EventError)) throw error
    if (command.actionBindingId) await command.client.query('UPDATE discord_interaction_action_bindings SET consumed_at=clock_timestamp() WHERE id=$1 AND consumed_at IS NULL', [command.actionBindingId])
    if (error.message === 'Recruitment invitation required.') return { version: 1, content: '방장이 초대한 회원만 참가할 수 있습니다.' }
    return { version: 1, content: error.message === 'Discord delivery readiness is required.' ? readinessGuidance('이 버튼은 다시 사용할 수 없습니다. 준비를 마친 뒤 /약속 목록에서 새 버튼을 받아 다시 시도하십시오.') : '요청을 처리할 수 없습니다. 최신 모집 상태를 확인한 뒤 /약속 목록에서 새 버튼을 받아 다시 시도하십시오.', bindingTransition: { activateBindingIds: [], retireSource: false } }
  }
  const link = canonicalEventUrl(input.eventId)
  return { version: 1, content: content(['처리했습니다.', link ?? '웹 주소 설정이 필요합니다.']), bindingTransition: { activateBindingIds: [], retireSource: true } }
}

async function handle(command: InteractionCommand): Promise<InteractionReceipt> { return command.sourceKind === 'guild_command' ? slash(command) : component(command) }

export const productionInteractionRegistry: InteractionRegistry = new Map([[rootCommand, handle], ...purposes.filter((purpose): purpose is Purpose => !productionStatusComponentPurposes.has(purpose)).map((purpose) => [purpose, handle] as const), ...proposalActionRegistry])
export const productionInteractionStatusRegistry = proposalStatusRegistry

export async function autocompleteGames(client: PoolClient, focused: unknown): Promise<readonly { readonly name: string; readonly value: string }[]> {
  if (typeof focused !== 'string') return []
  return (await searchCatalogGamesWith(client, focused)).map((game) => ({ name: autocompleteGameName(game), value: String(game.appId) }))
}

function autocompleteGameName(game: Awaited<ReturnType<typeof searchCatalogGamesWith>>[number]): string {
  const originalName = game.name ?? '이름 없는 게임'
  const name = game.localizedName && game.localizedName !== originalName
    ? `${game.localizedName} · ${originalName}`
    : originalName
  return `${name} (${game.appId})`.slice(0, 100)
}
function focusedGameQuery(input: unknown, insideCreate = false): string | undefined { for (const option of options(input)) { const create = insideCreate || option.name === '만들기'; if (create && option.name === '게임' && (option as Record<string, unknown>).focused === true && typeof option.value === 'string') return option.value; const nested = focusedGameQuery(option.options, create); if (nested !== undefined) return nested } return undefined }
export const productionInteractionAutocompleteRegistry: InteractionAutocompleteRegistry = new Map([[rootCommand, async (command) => autocompleteGames(command.client, focusedGameQuery(command.payload))]])
