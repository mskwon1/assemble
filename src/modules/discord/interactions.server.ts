import { createCipheriv, createDecipheriv, createHash, randomUUID, timingSafeEqual, verify } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { recordRejection, type Rejection } from '../../observability/request.server.js'
import { selfJoinCommandName, selfJoinResponse } from './self-join.server.js'
import { configureWorkspace, setupCommandName } from './workspace-setup.server.js'
import { pageNavigationHint, undecidedPeriodText } from './recruitment-card.js'

import { applyCorrection, correctionModal, editPurpose, modalSource, retryPurpose, type DraftBinding } from './commands/create-correction.js'

export const maxInteractionBodyBytes = 64 * 1024
const timestampWindowMilliseconds = 5 * 60 * 1000
const tokenLifetimeMilliseconds = 15 * 60 * 1000
const leaseSeconds = 60
const expiredDraftMessage = '이미 처리했거나 수정 시간이 지났습니다. 새 모집은 /약속 만들기에서 시작하십시오.'
const maxAttempts = 6
const acknowledgementCleanupReserveMilliseconds = 25
const minimumResponseAgeMilliseconds = 300

export type InteractionConfiguration = {
  readonly applicationId: string
  readonly publicKey: string
  readonly encryptionKey: string
}

type InteractionCommandBase = {
  readonly interactionInboxId: string
  readonly actorMemberId: string
  readonly commandId: string
  readonly requestedAt?: Date
  readonly payload: unknown
  readonly client: PoolClient
  readonly guildId: string | null
  readonly channelId: string | null
  readonly sourceMessageId: string | null
}
export type InteractionCommand = InteractionCommandBase & (
  | Readonly<{ sourceKind: 'guild_command'; actionBindingId: null; bindingPurpose: null }>
  | Readonly<{ sourceKind: 'guild_component' | 'dm_component'; actionBindingId: string; bindingPurpose: string }>
)

export type InteractionEmbed = Readonly<{ title?: string; description?: string; url?: string; footer?: Readonly<{ text: string }>; fields?: readonly Readonly<{ name: string; value: string; inline?: boolean }>[] }>
export type InteractionComponent = Readonly<{ type: 1; components: readonly Readonly<{ type: 2; style: number; label: string; custom_id?: string; url?: string; disabled?: boolean }>[] }>
export type InteractionReceipt = Readonly<{
  version: 1
  content?: string
  embeds?: readonly InteractionEmbed[]
  components?: readonly InteractionComponent[]
  bindingTransition?: Readonly<{ activateBindingIds: readonly string[]; retireSource: boolean }>
}>
export type InteractionRegistry = ReadonlyMap<string, (command: InteractionCommand) => Promise<InteractionReceipt>>
export type InteractionStatusRegistry = ReadonlyMap<string, (command: InteractionCommand) => Promise<InteractionReceipt>>
export type InteractionAutocompleteCommand = Readonly<{ actorMemberId: string; client: PoolClient; payload: unknown; guildId: string; channelId: string }>
export type InteractionAutocompleteRegistry = ReadonlyMap<string, (command: InteractionAutocompleteCommand) => Promise<readonly Readonly<{ name: string; value: string | number }>[]>>
export const productionInteractionRegistry: InteractionRegistry = new Map()
export const productionInteractionStatusRegistry: InteractionStatusRegistry = new Map()
export const productionInteractionCommands: ReadonlySet<string> = new Set()
export const productionInteractionAutocompleteRegistry: InteractionAutocompleteRegistry = new Map()

type ParsedInteraction = {
  readonly id: string
  readonly applicationId: string
  readonly token: string
  readonly type: number
  readonly subject: string
  readonly guildId?: string
  readonly channelId?: string
  readonly commandName?: string
  readonly payload: unknown
  readonly memberPermissions?: unknown
  readonly appPermissions?: unknown
  readonly resolvedChannels?: unknown
  readonly guildName?: string
  readonly customId?: string
  readonly messageId?: string
}

type InboxJob = {
  readonly id: string
  readonly applicationId: string
  readonly interactionId: string
  readonly actorMemberId: string
  readonly actorSubject: string
  readonly sourceKind: 'guild_command' | 'guild_component' | 'dm_component'
  readonly actionBindingId: string | null
  readonly sourceMessageId: string | null
  readonly guildId: string | null
  readonly channelId: string | null
  readonly commandName: string
  readonly normalizedPayload: string
  readonly encryptedWebhookToken: string | null
  readonly tokenExpiresAt: Date
  readonly leaseToken: string
  readonly attemptCount: number
  readonly receipt: string | null
  readonly componentMode: 'action' | 'status'
}

type Binding = Readonly<{ id: string; purpose: string | null; normalizedPayload: string; messageId: string | null; sourceKind: string | null; guildId: string | null; channelId: string | null; sourceInboxId: string | null; sourceOutboxId?: string | null; consumedAt?: Date | null; expiresAt?: Date }>

export function interactionConfiguration(env: NodeJS.ProcessEnv = process.env): InteractionConfiguration | undefined {
  const applicationId = env.DISCORD_APPLICATION_ID
  const publicKey = env.DISCORD_PUBLIC_KEY
  const encryptionKey = env.DISCORD_INTERACTION_ENCRYPTION_KEY
  if (!applicationId || !publicKey || !encryptionKey) return undefined
  try { if (Buffer.from(encryptionKey, 'base64').length !== 32) return undefined } catch { return undefined }
  return { applicationId, publicKey, encryptionKey }
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const object = value as Record<string, unknown>
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`).join(',')}}`
}

function digest(value: unknown): string { return createHash('sha256').update(canonical(value)).digest('hex') }

function parseInteraction(raw: Uint8Array): ParsedInteraction | undefined {
  try {
    const body = JSON.parse(Buffer.from(raw).toString('utf8')) as Record<string, unknown>
    const data = body.data as Record<string, unknown> | undefined
    const user = ((body.member as Record<string, unknown> | undefined)?.user ?? body.user) as Record<string, unknown> | undefined
    const id = typeof body.id === 'string' ? body.id : undefined
    const applicationId = typeof body.application_id === 'string' ? body.application_id : undefined
    const token = typeof body.token === 'string' ? body.token : undefined
    const type = typeof body.type === 'number' ? body.type : undefined
    const subject = typeof user?.id === 'string' ? user.id : undefined
    if (!id || !applicationId || !token || type === undefined || (type !== 1 && !subject)) return undefined
    const messageId = (body.message as Record<string, unknown> | undefined)?.id
    const modal = type === 5 ? modalSource(data?.custom_id) : undefined
    if (type === 5 && (!modal || (messageId !== undefined && messageId !== modal.messageId))) return undefined
    return {
      id, applicationId, token, type, subject: subject ?? '',
      ...(typeof body.guild_id === 'string' ? { guildId: body.guild_id } : {}),
      ...(typeof body.channel_id === 'string' ? { channelId: body.channel_id } : {}),
      ...(typeof data?.name === 'string' ? { commandName: data.name } : {}),
      payload: type === 5 ? data?.components ?? null : data?.options ?? {},
      memberPermissions: (body.member as Record<string, unknown> | undefined)?.permissions,
      appPermissions: body.app_permissions,
      resolvedChannels: (data?.resolved as Record<string, unknown> | undefined)?.channels,
      ...(typeof (body.guild as { name?: unknown } | undefined)?.name === 'string' ? { guildName: (body.guild as { name: string }).name } : {}),
      ...(typeof data?.custom_id === 'string' ? { customId: data.custom_id } : {}),
      ...(typeof messageId === 'string' ? { messageId } : modal ? { messageId: modal.messageId } : {}),
    }
  } catch { return undefined }
}

function validHex(value: string, size: number): boolean { return /^[0-9a-f]+$/i.test(value) && value.length === size * 2 }

function interactionCreatedAt(id: string, receivedAt: Date): Date | undefined {
  try {
    if (!/^\d+$/.test(id)) return undefined
    const milliseconds = Number((BigInt(id) >> 22n) + 1_420_070_400_000n)
    if (!Number.isSafeInteger(milliseconds)) return undefined
    const createdAt = new Date(milliseconds)
    if (Math.abs(createdAt.getTime() - receivedAt.getTime()) > timestampWindowMilliseconds) return undefined
    return createdAt
  } catch { return undefined }
}

async function readBoundedBody(request: Request, signal: AbortSignal): Promise<Uint8Array | undefined> {
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > maxInteractionBodyBytes) return undefined
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0
  if (signal.aborted) { reader.cancel().catch(() => undefined); reader.releaseLock(); throw new Error('deadline') }
  let rejectDeadline: ((reason: Error) => void) | undefined
  const deadline = new Promise<never>((_resolve, reject) => { rejectDeadline = reject })
  const abort = () => { reader.cancel().catch(() => undefined); rejectDeadline!(new Error('deadline')) }
  signal.addEventListener('abort', abort, { once: true })
  try {
    while (true) {
      const next = await Promise.race([reader.read(), deadline]); if (next.done) break
      size += next.value.byteLength
      if (size > maxInteractionBodyBytes) { await reader.cancel(); return undefined }
      chunks.push(next.value)
    }
    const body = new Uint8Array(size); let offset = 0
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
    return body
  } catch (error) { reader.cancel().catch(() => undefined); throw error } finally { signal.removeEventListener('abort', abort); reader.releaseLock() }
}

export function verifyDiscordSignature(input: { readonly rawBody: Uint8Array; readonly timestamp: string | null; readonly signature: string | null; readonly publicKey: string; readonly now?: Date }): boolean {
  if (!input.timestamp || !input.signature || !validHex(input.signature, 64) || !validHex(input.publicKey, 32) || !/^\d{10}(?:\.\d+)?$/.test(input.timestamp)) return false
  const at = Number(input.timestamp) * 1000
  if (!Number.isFinite(at) || Math.abs((input.now ?? new Date()).getTime() - at) > timestampWindowMilliseconds) return false
  try { return verify(null, Buffer.concat([Buffer.from(input.timestamp), Buffer.from(input.rawBody)]), { key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(input.publicKey, 'hex')]), format: 'der', type: 'spki' }, Buffer.from(input.signature, 'hex')) } catch { return false }
}

function seal(value: string, configuration: InteractionConfiguration, interactionId: string): string {
  const iv = Buffer.from(randomUUID().replaceAll('-', ''), 'hex').subarray(0, 12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(configuration.encryptionKey, 'base64'), iv)
  cipher.setAAD(Buffer.from(`${configuration.applicationId}:${interactionId}`))
  return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64')
}

function open(value: string, configuration: InteractionConfiguration, interactionId: string): string | undefined {
  try {
    const data = Buffer.from(value, 'base64'); const iv = data.subarray(0, 12); const tag = data.subarray(data.length - 16); const ciphertext = data.subarray(12, data.length - 16)
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(configuration.encryptionKey, 'base64'), iv)
    decipher.setAAD(Buffer.from(`${configuration.applicationId}:${interactionId}`)); decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch { return undefined }
}

type AcknowledgementDeadline = {
  readonly responseAt: number
  readonly transactionAt: number
}

function acknowledgementDeadline(timeoutMilliseconds: number): AcknowledgementDeadline {
  const responseAt = performance.now() + timeoutMilliseconds
  const reserve = Math.min(acknowledgementCleanupReserveMilliseconds, Math.max(1, Math.floor(timeoutMilliseconds / 4)))
  return { responseAt, transactionAt: responseAt - reserve }
}

function remainingMilliseconds(deadlineAt: number): number { return Math.ceil(deadlineAt - performance.now()) }

function remainingAcknowledgementMilliseconds(deadlineAt: number): number {
  const remaining = remainingMilliseconds(deadlineAt)
  if (remaining <= 0) throw new Error('Interaction acknowledgement deadline exceeded.')
  return remaining
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Discord interaction acknowledgement failed.')
}

async function transaction<T>(client: PoolClient, operation: () => Promise<T>, deadline?: AcknowledgementDeadline): Promise<T> {
  await client.query('BEGIN')
  try {
    if (deadline) {
      const transactionTimeout = remainingAcknowledgementMilliseconds(deadline.transactionAt)
      await client.query(`SET LOCAL transaction_timeout = '${transactionTimeout}ms'`)
      const lockTimeout = remainingAcknowledgementMilliseconds(deadline.transactionAt)
      await client.query(`SET LOCAL lock_timeout = '${lockTimeout}ms'`)
      const statementTimeout = remainingAcknowledgementMilliseconds(deadline.transactionAt)
      await client.query(`SET LOCAL statement_timeout = '${statementTimeout}ms'`)
    }
    const result = await operation()
    if (deadline) remainingAcknowledgementMilliseconds(deadline.responseAt)
    await client.query('COMMIT'); return result
  } catch (error) { await client.query('ROLLBACK').catch(() => undefined); throw error }
}

async function guildWorkspace(client: PoolClient, guildId?: string | null, channelId?: string | null): Promise<number | undefined> {
  if (!guildId || !channelId) return undefined
  const result = await client.query<{ id: number }>('SELECT id FROM guild_workspaces WHERE guild_id=$1 AND channel_id=$2 FOR SHARE', [guildId,channelId])
  return result.rows[0]?.id
}

async function interactionMember(client: PoolClient, interaction: ParsedInteraction, workspaceId?: number): Promise<{ id: string } | undefined> {
  if (workspaceId !== undefined) {
    const result = await client.query<{ id: string }>("SELECT id FROM members WHERE workspace_id=$1 AND discord_subject=$2 AND status='active' FOR SHARE", [workspaceId,interaction.subject])
    return result.rows[0]
  }
  if (interaction.guildId || interaction.type !== 3 || !interaction.customId || !interaction.messageId || !interaction.channelId) return undefined
  const result = await client.query<{ id: string }>(`SELECT m.id FROM discord_interaction_action_bindings b
    JOIN members m ON m.id=b.member_id
    WHERE b.action_key=$1 AND b.message_id=$2 AND b.source_kind='dm_component' AND b.guild_id IS NULL
      AND b.channel_id=$3 AND b.activated_at IS NOT NULL
      AND m.discord_subject=$4 AND m.status='active' FOR SHARE OF m`, [interaction.customId,interaction.messageId,interaction.channelId,interaction.subject])
  return result.rows[0]
}

type CardUpdate = { readonly content: string; readonly components: readonly InteractionComponent[]; readonly embeds: readonly InteractionEmbed[]; readonly allowed_mentions: { readonly parse: readonly string[] } }

async function refreshRecruitmentCard(client: PoolClient, source: string, clicked: string, at: Date): Promise<CardUpdate | undefined> {
  const buttons = await client.query<{ key: string; purpose: string; mode: string | null; expired: boolean; used: boolean; phase: string | null; closed: boolean; count: number; capacity: number | null; original: string | null }>(`SELECT b.action_key AS key,b.purpose,b.normalized_payload::jsonb->>'mode' AS mode,b.expires_at<=$2 AS expired,b.consumed_at IS NOT NULL AS used,
    e.phase,(e.recruitment_status='closed' OR (e.phase='final' AND proposal.starts_at<=$2)) AS closed,e.capacity,
    (SELECT count(*)::int FROM event_participations p WHERE p.event_id=e.id AND p.left_at IS NULL) AS count,i.receipt AS original
    FROM discord_interaction_action_bindings b JOIN discord_interaction_inbox i ON i.id=b.source_inbox_id
    JOIN members actor ON actor.id=b.member_id AND actor.id=i.actor_member_id
    LEFT JOIN events e ON e.workspace_id=actor.workspace_id AND e.id=CASE WHEN b.normalized_payload::jsonb->>'eventId' ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN (b.normalized_payload::jsonb->>'eventId')::uuid END
    LEFT JOIN event_schedule_proposals proposal ON proposal.id=e.current_proposal_id
    WHERE b.source_inbox_id=$1 AND b.activated_at IS NOT NULL`, [source, at])
  const byKey = new Map(buttons.rows.map(row => [row.key, row]))
  const current = byKey.get(clicked)
  if (!current) return undefined
  const ended = (b: typeof current) => b.phase === 'cancelled' || (b.closed && ['event.join.v1','event.close.v1','event.accept-final.v1'].includes(b.purpose))
  if (!current.expired && !current.used && !ended(current)) return undefined
  const status = (b: typeof current) => b.phase === 'cancelled' ? '모집 취소' : b.closed ? '모집 마감' : b.expired ? '버튼 만료' : '이미 사용한 버튼'
  const original = current.original ? safeReceipt(current.original) : undefined
  const cardStatus = new Map<number, typeof current>()
  const cardsWithButtons = new Set<number>()
  let pageHint: string | undefined
  const components = (original?.components ?? []).map(row => ({ ...row, components: row.components.map(button => {
    const number = button.label.match(/· (\d+)번/)
    if (number) cardsWithButtons.add(Number(number[1]))
    const state = button.custom_id && byKey.get(button.custom_id)
    if (state && state.purpose === 'event.page.v1') pageHint = pageNavigationHint(state.mode)
    if (!state || (!ended(state) && !state.used && !state.expired)) return button
    if (number) cardStatus.set(Number(number[1]), state)
    return { ...button, disabled: true }
  }) }))
  const embeds = (original?.embeds ?? []).map((embed, index) => {
    const state = cardStatus.get(index + 1)
    const lines = (embed.description ?? '').split('\n')
    const cancelled = state ? state.phase === 'cancelled' : lines[0]?.startsWith('모집 취소 · ')
    if (cancelled && (lines[2] === undecidedPeriodText.open || lines[2] === undecidedPeriodText.closed)) {
      lines[2] = undecidedPeriodText.cancelled
    }
    if (!state) {
      // Older receipts also put an expiry hint on listings without controls.
      if (!cardsWithButtons.has(index + 1) && lines[lines.length - 1] === '버튼은 15분 뒤 만료됩니다. 만료되면 /약속 목록을 다시 실행하십시오.') {
        lines.pop()
      }
      return embed.description ? { ...embed, description: lines.join('\n') } : embed
    }
    if (state.phase) {
      const currentState = state.phase === 'cancelled' ? '모집 취소' : state.closed ? '모집 마감' : state.phase === 'final' ? '추가 모집 중' : '모집 중'
      lines[0] = (lines[0] ?? '').replace(/^[^·\n]+/, currentState + ' ').trimEnd()
    }
    if (lines[1] && state.capacity) lines[1] = lines[1].replace(/ · \d+\/\d+명 · /, ` · ${state.count}/${state.capacity}명 · `)
    const hint = lines.length - 1
    if (lines[hint]?.startsWith('버튼은 15분')) lines[hint] = state.expired ? '버튼 만료 · /약속 목록에서 다시 열기' : state.used ? '사용한 버튼 · /약속 목록에서 다시 열기' : '최신 목록 · /약속 목록'
    const description = lines.join('\n')
    // Keeping each edited description within its original budget preserves Discord's combined 6,000-character limit.
    if (description.length <= (embed.description?.length ?? 0)) return { ...embed, description }
    const detailLink = lines.reverse().find(line => /^https?:\/\/.+\/parties\//.test(line))
    return { ...embed, description: [status(state), detailLink].filter(Boolean).join('\n') }
  })
  return { content: status(current) + ' · ' + (pageHint ?? '최신 모집 목록은 /약속 목록에서 확인하십시오.'), components, embeds, allowed_mentions: { parse: [] } }
}

type DiscordRejection = Extract<Rejection, `discord_${string}`>

function forbidden(reason: DiscordRejection) {
  recordRejection(reason)
  return new Response(null, { status: 403 })
}

async function receive(client: PoolClient, interaction: ParsedInteraction, configuration: InteractionConfiguration, receivedAt: Date, componentPurposes: ReadonlySet<string>, statusComponentPurposes: ReadonlySet<string>): Promise<'accepted' | 'conflict' | DiscordRejection | 'membership-required' | CardUpdate | ReturnType<typeof correctionModal> | 'draft-expired'> {
  const workspaceId = await guildWorkspace(client, interaction.guildId, interaction.channelId)
  const member = await interactionMember(client, interaction, workspaceId)
  const existing = await client.query<{ readonly payloadDigest: string; readonly actorSubject: string; readonly sourceKind: string; readonly commandName: string; readonly normalizedPayload: string; readonly guildId: string | null; readonly channelId: string | null; readonly sourceMessageId: string | null; readonly actionBindingId: string | null }>('SELECT payload_digest AS "payloadDigest",actor_subject AS "actorSubject",source_kind AS "sourceKind",command_name AS "commandName",normalized_payload AS "normalizedPayload",guild_id AS "guildId",channel_id AS "channelId",source_message_id AS "sourceMessageId",action_binding_id AS "actionBindingId" FROM discord_interaction_inbox WHERE application_id=$1 AND interaction_id=$2 FOR KEY SHARE', [interaction.applicationId, interaction.id])
  const stored = existing.rows[0]
  if (stored) {
    const sourceKind = interaction.type === 2 ? 'guild_command' : (interaction.type === 3 || interaction.type === 5) ? (interaction.guildId ? 'guild_component' : 'dm_component') : ''
    if (!sourceKind || stored.actorSubject !== interaction.subject || stored.sourceKind !== sourceKind || stored.guildId !== (interaction.guildId ?? null) || stored.channelId !== (interaction.channelId ?? null) || stored.sourceMessageId !== (interaction.messageId ?? null) || (interaction.type === 2 && stored.commandName !== interaction.commandName)) return 'conflict'
    const rawCustomId = interaction.type === 3 || interaction.type === 5 ? interaction.customId : null
    const expected = digest({ actor: interaction.subject, sourceKind, guildId: interaction.guildId ?? null, channelId: interaction.channelId ?? null, sourceMessageId: interaction.messageId ?? null, commandName: stored.commandName, actionBindingId: stored.actionBindingId, rawCustomId, ...(interaction.type === 5 ? { submittedFields: interaction.payload } : {}), payload: interaction.type === 2 ? interaction.payload : JSON.parse(stored.normalizedPayload) })
    if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(stored.payloadDigest, 'hex'))) return 'conflict'
    return member ? 'accepted' : 'discord_replay_access'
  }
  if (!member) {
    if (interaction.type === 2) return workspaceId ? 'membership-required' : 'discord_command_scope'
    if (!interaction.guildId) return 'discord_dm_binding'
    return workspaceId ? 'discord_component_member' : 'discord_component_scope'
  }
  let sourceKind: 'guild_command' | 'guild_component' | 'dm_component'; let commandName: string; let payload: unknown; let actionBindingId: string | undefined; let componentMode: 'action' | 'status' = 'action'
  if (interaction.type === 2) {
    if (!workspaceId || !interaction.commandName) return 'discord_command_scope'
    sourceKind = 'guild_command'; commandName = interaction.commandName; payload = interaction.payload
  } else if (interaction.type === 3 || interaction.type === 5) {
    const bindingKey = interaction.type === 5 ? modalSource(interaction.customId)?.key : interaction.customId
    if (!bindingKey || !interaction.customId || !interaction.messageId) return 'discord_binding_missing'
    const binding = await client.query<Binding>(`SELECT id,purpose,normalized_payload AS "normalizedPayload",message_id AS "messageId",source_kind AS "sourceKind",guild_id AS "guildId",channel_id AS "channelId",source_inbox_id AS "sourceInboxId",source_outbox_id AS "sourceOutboxId",consumed_at AS "consumedAt",expires_at AS "expiresAt" FROM discord_interaction_action_bindings WHERE action_key=$1 AND member_id=$2 AND activated_at IS NOT NULL AND message_id=$3 FOR KEY SHARE`, [bindingKey, member.id, interaction.messageId])
    const row = binding.rows[0]; if (!row) return 'discord_binding_missing'
    const componentSourceKind = interaction.guildId ? 'guild_component' : 'dm_component'
    if (!row.purpose || !componentPurposes.has(row.purpose)) return 'discord_binding_purpose'
    if (row.sourceKind !== componentSourceKind || row.guildId !== (interaction.guildId ?? null) || row.channelId !== (interaction.channelId ?? null)) return 'discord_binding_scope'
    if (interaction.type === 5 && row.purpose !== editPurpose) return 'discord_binding_purpose'
    if (row.purpose === editPurpose || row.purpose === retryPurpose) {
      if (!workspaceId || componentSourceKind !== 'guild_component' || !row.sourceInboxId) return 'discord_binding_scope'
      if (row.consumedAt || (row.expiresAt && row.expiresAt <= receivedAt)) return 'draft-expired'
      if (interaction.type === 3 && row.purpose === editPurpose) {
        return correctionModal(JSON.parse(row.normalizedPayload) as DraftBinding, bindingKey, interaction.messageId)
      }
    }
    if (statusComponentPurposes.has(row.purpose) && (!row.sourceOutboxId || componentSourceKind !== 'dm_component')) return 'discord_binding_scope'
    if (componentSourceKind === 'guild_component' && row.sourceInboxId && row.purpose.startsWith('event.')) {
      const update = await refreshRecruitmentCard(client, row.sourceInboxId, interaction.customId, receivedAt)
      if (update) return update
    }
    if (row.consumedAt || (row.expiresAt && row.expiresAt <= receivedAt)) {
      if (!statusComponentPurposes.has(row.purpose)) return row.consumedAt ? 'discord_binding_used' : 'discord_binding_expired'
      componentMode = 'status'
    }
    sourceKind = componentSourceKind; commandName = row.purpose; payload = JSON.parse(row.normalizedPayload); actionBindingId = row.id
    if (interaction.type === 5) {
      const draft = applyCorrection(payload as DraftBinding, interaction.payload)
      if (!draft) return 'discord_modal_invalid'
      payload = { draft }
    }
  } else return 'discord_unsupported'
  const normalizedPayload = canonical(payload)
  const payloadDigest = digest({ actor: interaction.subject, sourceKind, guildId: interaction.guildId ?? null, channelId: interaction.channelId ?? null, sourceMessageId: interaction.messageId ?? null, commandName, actionBindingId: actionBindingId ?? null, rawCustomId: interaction.type === 3 || interaction.type === 5 ? interaction.customId : null, ...(interaction.type === 5 ? { submittedFields: interaction.payload } : {}), payload: JSON.parse(normalizedPayload) })
  const createdAt = interactionCreatedAt(interaction.id, receivedAt)
  if (!createdAt) return 'discord_interaction_time'
  const tokenExpiresAt = new Date(createdAt.getTime() + tokenLifetimeMilliseconds)
  const inserted = await client.query(`INSERT INTO discord_interaction_inbox (application_id,interaction_id,actor_member_id,actor_subject,source_kind,guild_id,channel_id,source_message_id,action_binding_id,command_name,normalized_payload,payload_digest,encrypted_webhook_token,token_expires_at,component_mode,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,statement_timestamp(),statement_timestamp())
    ON CONFLICT (application_id,interaction_id) DO NOTHING`, [interaction.applicationId, interaction.id, member.id, interaction.subject, sourceKind, interaction.guildId ?? null, interaction.channelId ?? null, interaction.messageId ?? null, actionBindingId ?? null, commandName, normalizedPayload, payloadDigest, seal(interaction.token, configuration, interaction.id), tokenExpiresAt, componentMode])
  if (inserted.rowCount === 1) return 'accepted'
  const raced = await client.query<{ readonly payloadDigest: string; readonly actorSubject: string }>('SELECT payload_digest AS "payloadDigest",actor_subject AS "actorSubject" FROM discord_interaction_inbox WHERE application_id=$1 AND interaction_id=$2 FOR KEY SHARE', [interaction.applicationId, interaction.id])
  const row = raced.rows[0]
  return row && row.payloadDigest === payloadDigest && row.actorSubject === interaction.subject ? 'accepted' : 'conflict'
}

async function withAcknowledgementClient<T>(deadline: AcknowledgementDeadline, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }), connectionTimeoutMillis: remainingAcknowledgementMilliseconds(deadline.responseAt), max: 1 })
  pool.on('error', () => undefined)
  let client: PoolClient | undefined
  let discardError: Error | undefined
  let observedConnectionError: Error | undefined
  const observeConnectionError = (error: Error) => { observedConnectionError ??= error }
  try {
    client = await pool.connect()
    client.on('error', observeConnectionError)
    return await operation(client)
  } catch (error) {
    discardError = asError(error)
    throw error
  } finally {
    if (client) {
      client.release(discardError ?? observedConnectionError)
      client.off('error', observeConnectionError)
    }
    void pool.end().catch(() => undefined)
  }
}

export async function handleDiscordInteraction(input: { readonly request: Request; readonly configuration?: InteractionConfiguration; readonly allowedCommands?: ReadonlySet<string>; readonly componentPurposes?: ReadonlySet<string>; readonly statusComponentPurposes?: ReadonlySet<string>; readonly autocompleteRegistry?: InteractionAutocompleteRegistry; readonly acknowledgementTimeoutMilliseconds?: number; readonly now?: Date }): Promise<Response> {
  const acknowledgementTimeoutMilliseconds = input.acknowledgementTimeoutMilliseconds ?? 2_500
  const acknowledgement = acknowledgementDeadline(acknowledgementTimeoutMilliseconds)
  const deadline = AbortSignal.timeout(Math.max(1, remainingMilliseconds(acknowledgement.responseAt)))
  const configuration = input.configuration ?? interactionConfiguration()
  if (!configuration) return Response.json({ error: 'Unavailable.' }, { status: 503 })
  let rawBody: Uint8Array | undefined
  try { rawBody = await readBoundedBody(input.request, deadline) } catch { return new Response(null, { status: 503 }) }
  if (!rawBody) return new Response(null, { status: 413 })
  if (deadline.aborted) return new Response(null, { status: 503 })
  if (!verifyDiscordSignature({ rawBody, timestamp: input.request.headers.get('X-Signature-Timestamp'), signature: input.request.headers.get('X-Signature-Ed25519'), publicKey: configuration.publicKey, now: input.now })) return new Response(null, { status: 401 })
  const interaction = parseInteraction(rawBody)
  if (!interaction || interaction.applicationId !== configuration.applicationId) return new Response(null, { status: 400 })
  if (interaction.type === 1) return Response.json({ type: 1 })
  if (interaction.type === 2 && interaction.commandName === selfJoinCommandName) {
    const createdAt = interactionCreatedAt(interaction.id, input.now ?? new Date())
    if (!createdAt) return new Response(null, { status: 400 })
    try {
      const result = await withAcknowledgementClient(acknowledgement, client => transaction(client, async () => {
        const workspaceId = await guildWorkspace(client, interaction.guildId, interaction.channelId)
        if (!workspaceId) return { content: '이 서버에 설정된 어셈블 채널에서 실행하십시오.' }
        return selfJoinResponse(client, interaction, workspaceId, createdAt, configuration.encryptionKey)
      }, acknowledgement))
      if (!result) return new Response(null, { status: 400 })
      return Response.json({ type: 4, data: { flags: 64, ...result, allowed_mentions: { parse: [] } } })
    } catch { return new Response(null, { status: 503 }) }
  }
  if (interaction.type === 2 && interaction.commandName === setupCommandName) {
    if (!interactionCreatedAt(interaction.id, input.now ?? new Date())) return new Response(null, { status: 400 })
    const signedSetup = { ...interaction, token: undefined }
    try {
      const result = await withAcknowledgementClient(acknowledgement, (client) => transaction(client, () => configureWorkspace(client, interaction, digest(signedSetup)), acknowledgement))
      if (result === 'conflict') return new Response(null, { status: 409 })
      return Response.json({ type: 4, data: { flags: 64, content: result.content, allowed_mentions: { parse: [] } } })
    } catch { return new Response(null, { status: 503 }) }
  }
  if (interaction.type === 4) {
    if (!interaction.commandName || !(input.allowedCommands ?? productionInteractionCommands).has(interaction.commandName)) return new Response(null, { status: 404 })
    try {
      const autocomplete = (input.autocompleteRegistry ?? productionInteractionAutocompleteRegistry).get(interaction.commandName)
      const result = await withAcknowledgementClient(acknowledgement, async (client) => transaction(client, async () => {
        const workspaceId = await guildWorkspace(client, interaction.guildId, interaction.channelId)
        if (!workspaceId) return 'discord_autocomplete_scope' as const
        const active = await interactionMember(client, interaction, workspaceId)
        if (!active) return 'discord_autocomplete_member' as const
        return { choices: autocomplete ? await autocomplete({ actorMemberId: active.id, client, payload: interaction.payload, guildId: interaction.guildId!, channelId: interaction.channelId! }) : [] }
      }, acknowledgement))
      if (typeof result === 'string') return forbidden(result)
      return Response.json({ type: 8, data: result })
    } catch {
      // Discord autocomplete only accepts a choices response. The next keystroke can retry.
      return Response.json({ type: 8, data: { choices: [] } })
    }
  }
  if (interaction.type === 2 && (!interaction.commandName || !(input.allowedCommands ?? productionInteractionCommands).has(interaction.commandName))) return new Response(null, { status: 404 })
  try {
    if (deadline.aborted) return new Response(null, { status: 503 })
    const componentPurposes = input.componentPurposes ?? new Set<string>()
    const outcome = await withAcknowledgementClient(acknowledgement, (client) => transaction(client, () => receive(client, interaction, configuration, input.now ?? new Date(), componentPurposes, input.statusComponentPurposes ?? new Set<string>()), acknowledgement))
    if (outcome === 'membership-required') return Response.json({ type: 4, data: { flags: 64, content: '먼저 이 채널에서 /어셈블 가입을 실행하십시오. 가입 후 /약속 목록을 사용할 수 있습니다.', allowed_mentions: { parse: [] } } })
    if (outcome === 'draft-expired') return Response.json({ type: 4, data: { flags: 64, content: expiredDraftMessage, allowed_mentions: { parse: [] } } })
    if (typeof outcome === 'object') return Response.json('type' in outcome ? outcome : { type: 7, data: outcome })
    if (outcome === 'conflict') return new Response(null, { status: 409 })
    if (outcome !== 'accepted') return forbidden(outcome)
    return Response.json({ type: 5, data: { flags: 64 } })
  } catch { return new Response(null, { status: 503 }) }
}

async function claim(client: PoolClient, attemptedIds: readonly string[]): Promise<InboxJob | undefined> {
  return transaction(client, async () => {
    const result = await client.query<InboxJob>(`WITH due AS (SELECT id FROM discord_interaction_inbox WHERE ((state IN ('pending','retry') AND next_attempt_at <= now()) OR (state='leased' AND lease_expires_at <= now())) AND token_expires_at > now() AND attempt_count < $1 AND NOT (id = ANY($2::uuid[])) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE discord_interaction_inbox i SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=now()+interval '${leaseSeconds} seconds',attempt_count=attempt_count+1,updated_at=now() FROM due WHERE i.id=due.id
    RETURNING i.id,i.application_id AS "applicationId",i.interaction_id AS "interactionId",i.actor_member_id AS "actorMemberId",i.actor_subject AS "actorSubject",i.source_kind AS "sourceKind",i.action_binding_id AS "actionBindingId",i.source_message_id AS "sourceMessageId",i.guild_id AS "guildId",i.channel_id AS "channelId",i.command_name AS "commandName",i.normalized_payload AS "normalizedPayload",i.encrypted_webhook_token AS "encryptedWebhookToken",i.token_expires_at AS "tokenExpiresAt",i.lease_token AS "leaseToken",i.attempt_count AS "attemptCount",i.receipt,i.component_mode AS "componentMode"`, [maxAttempts, attemptedIds])
    return result.rows[0]
  })
}

async function expire(client: PoolClient): Promise<void> {
  await client.query("UPDATE discord_interaction_inbox SET state=CASE WHEN receipt IS NULL THEN 'expired' ELSE state END,delivery_state=CASE WHEN delivery_state='delivered' THEN 'delivered' ELSE 'expired' END,encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE token_expires_at <= now() AND encrypted_webhook_token IS NOT NULL")
}

function receipt(value: unknown): InteractionReceipt {
  if (!value || typeof value !== 'object' || (value as { version?: unknown }).version !== 1) throw new Error('Invalid interaction receipt.')
  const allowedReceiptKeys = new Set(['version', 'content', 'embeds', 'components', 'bindingTransition'])
  if (Object.keys(value as object).some((key) => !allowedReceiptKeys.has(key))) throw new Error('Invalid interaction receipt field.')
  const candidate = value as InteractionReceipt
  if (candidate.content !== undefined && (typeof candidate.content !== 'string' || candidate.content.length > 2_000)) throw new Error('Invalid interaction receipt content.')
  if (candidate.embeds !== undefined && (!Array.isArray(candidate.embeds) || candidate.embeds.length > 10)) throw new Error('Too many interaction embeds.')
  let embedTextLength = 0
  for (const embed of candidate.embeds ?? []) {
    const fields = embed?.fields
    const invalidField = fields !== undefined && (!Array.isArray(fields) || fields.length > 25 || fields.some((field) => !field || typeof field !== 'object' || Object.keys(field).some((key) => !['name', 'value', 'inline'].includes(key)) || typeof field.name !== 'string' || field.name.length > 256 || typeof field.value !== 'string' || field.value.length > 1_024 || (field.inline !== undefined && typeof field.inline !== 'boolean')))
    const footer = embed?.footer
    if (!embed || typeof embed !== 'object' || Object.keys(embed).some((key) => !['title', 'description', 'url', 'footer', 'fields'].includes(key)) || (embed.title !== undefined && (typeof embed.title !== 'string' || embed.title.length > 256)) || (embed.description !== undefined && (typeof embed.description !== 'string' || embed.description.length > 4_096)) || (embed.url !== undefined && !validUrl(embed.url)) || (footer !== undefined && (!footer || typeof footer !== 'object' || Object.keys(footer).some((key) => key !== 'text') || typeof footer.text !== 'string' || footer.text.length > 2_048)) || invalidField) throw new Error('Invalid interaction embed.')
    embedTextLength += (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text.length ?? 0) + ((embed.fields as readonly Readonly<{ name: string; value: string }>[] | undefined)?.reduce((total: number, field) => total + field.name.length + field.value.length, 0) ?? 0)
  }
  if (embedTextLength > 6_000) throw new Error('Interaction embeds exceed total text limit.')
  if (candidate.components !== undefined && (!Array.isArray(candidate.components) || candidate.components.length > 5)) throw new Error('Too many interaction component rows.')
  for (const row of candidate.components ?? []) {
    if (!row || typeof row !== 'object' || Object.keys(row).some((key) => !['type', 'components'].includes(key)) || row.type !== 1 || !Array.isArray(row.components) || row.components.length < 1 || row.components.length > 5) throw new Error('Invalid interaction component row.')
    for (const component of row.components) {
      if (!component || typeof component !== 'object' || Object.keys(component).some((key) => !['type', 'style', 'label', 'custom_id', 'url', 'disabled'].includes(key)) || component.type !== 2 || !Number.isInteger(component.style) || component.style < 1 || component.style > 5 || typeof component.label !== 'string' || component.label.length < 1 || component.label.length > 80 || (component.disabled !== undefined && typeof component.disabled !== 'boolean') || ((component.custom_id === undefined) === (component.url === undefined)) || (component.custom_id !== undefined && (typeof component.custom_id !== 'string' || component.custom_id.length < 1 || component.custom_id.length > 100)) || (component.url !== undefined && (!validUrl(component.url) || component.style !== 5)) || (component.custom_id !== undefined && component.style === 5)) throw new Error('Invalid interaction component.')
    }
  }
  if (candidate.bindingTransition && (!Array.isArray(candidate.bindingTransition.activateBindingIds) || typeof candidate.bindingTransition.retireSource !== 'boolean' || candidate.bindingTransition.activateBindingIds.some((id) => typeof id !== 'string'))) throw new Error('Invalid interaction binding transition.')
  return candidate
}

function validUrl(value: string): boolean {
  try { const url = new URL(value); return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password } catch { return false }
}

function safeReceipt(value: string): InteractionReceipt | undefined {
  try { return receipt(JSON.parse(value)) } catch { return undefined }
}

async function fail(client: PoolClient, job: InboxJob, code: string): Promise<void> {
  await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code=$3,encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken, code])
}

async function saveInteractionReceipt(client: PoolClient, job: InboxJob, output: InteractionReceipt) {
  const saved = await client.query(`UPDATE discord_interaction_inbox SET receipt=$3,lease_expires_at=clock_timestamp()+interval '${leaseSeconds} seconds',updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()`, [job.id, job.leaseToken, canonical(output)])
  if (saved.rowCount !== 1) throw new Error('Lost interaction lease.')
}

async function execute(client: PoolClient, job: InboxJob, registry: InteractionRegistry, statusRegistry: InteractionStatusRegistry): Promise<void> {
  await transaction(client, async () => {
    const live = await client.query<{ readonly encryptedWebhookToken: string | null; readonly receipt: string | null }>("SELECT encrypted_webhook_token AS \"encryptedWebhookToken\",receipt FROM discord_interaction_inbox WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > now() AND token_expires_at > now()", [job.id, job.leaseToken])
    const row = live.rows[0]; if (!row) return
    const guildScoped = job.sourceKind !== 'dm_component'
    const workspaceId = guildScoped ? await guildWorkspace(client, job.guildId, job.channelId) : null
    if (guildScoped && !workspaceId) { await fail(client, job, 'invalid_scope'); return }
    const member = await client.query<{ name: string }>(`SELECT w.name FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id
      WHERE m.id=$1 AND m.discord_subject=$2 AND m.status='active' AND ($3::integer IS NULL OR m.workspace_id=$3) FOR SHARE OF m`,
      [job.actorMemberId,job.actorSubject,workspaceId ?? null])
    if (!member.rowCount) { await fail(client, job, 'inactive_member'); return }
    // A committed receipt is recovery-only: do not re-run mutable binding checks after
    // business work has consumed the binding, but never forward malformed legacy JSON.
    if (row.receipt) { if (!safeReceipt(row.receipt)) await fail(client, job, 'invalid_receipt'); return }
    let statusMode = job.componentMode === 'status'
    if (job.sourceKind === 'dm_component' || job.sourceKind === 'guild_component') {
      const binding = await client.query<Binding>('SELECT id,purpose,normalized_payload AS "normalizedPayload",message_id AS "messageId",source_kind AS "sourceKind",guild_id AS "guildId",channel_id AS "channelId",source_inbox_id AS "sourceInboxId",source_outbox_id AS "sourceOutboxId",consumed_at AS "consumedAt",expires_at AS "expiresAt" FROM discord_interaction_action_bindings WHERE id=$1 AND member_id=$2 AND activated_at IS NOT NULL AND message_id=$3 FOR UPDATE', [job.actionBindingId, job.actorMemberId, job.sourceMessageId])
      const current = binding.rows[0]
      if (!current || (job.sourceKind === 'dm_component' && !job.channelId) || current.purpose !== job.commandName || current.sourceKind !== job.sourceKind || current.guildId !== job.guildId || current.channelId !== job.channelId || (statusRegistry.has(job.commandName) && (!current.sourceOutboxId || job.sourceKind !== 'dm_component'))) { await fail(client, job, 'invalid_binding'); return }
      if (!statusMode && (current.consumedAt || (current.expiresAt && current.expiresAt <= new Date()))) {
        if (current.purpose === editPurpose || current.purpose === retryPurpose) {
          await saveInteractionReceipt(client, job, { version: 1, content: expiredDraftMessage })
          return
        }
        if (!statusRegistry.has(job.commandName)) { await fail(client, job, 'invalid_binding'); return }
        statusMode = true
        await client.query("UPDATE discord_interaction_inbox SET component_mode='status',updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased'", [job.id, job.leaseToken])
      }
      if (!statusMode) {
        const claimed = await client.query('UPDATE discord_interaction_action_bindings SET consumed_at=clock_timestamp() WHERE id=$1 AND consumed_at IS NULL', [job.actionBindingId])
        if (claimed.rowCount !== 1) { await fail(client, job, 'invalid_binding'); return }
      }
    }
    const handler = statusMode ? statusRegistry.get(job.commandName) : registry.get(job.commandName)
    if (!handler) { await fail(client, job, 'unsupported_command'); return }
    const command: InteractionCommand = job.sourceKind === 'guild_command'
      ? { interactionInboxId: job.id, requestedAt: new Date(job.tokenExpiresAt.getTime() - tokenLifetimeMilliseconds), client, actorMemberId: job.actorMemberId, commandId: `discord:${job.applicationId}:${job.interactionId}`, payload: JSON.parse(job.normalizedPayload), sourceKind: 'guild_command', guildId: job.guildId, channelId: job.channelId, sourceMessageId: job.sourceMessageId, actionBindingId: null, bindingPurpose: null }
      : { interactionInboxId: job.id, requestedAt: new Date(job.tokenExpiresAt.getTime() - tokenLifetimeMilliseconds), client, actorMemberId: job.actorMemberId, commandId: `discord:${job.applicationId}:${job.interactionId}`, payload: JSON.parse(job.normalizedPayload), sourceKind: job.sourceKind, guildId: job.guildId, channelId: job.channelId, sourceMessageId: job.sourceMessageId, actionBindingId: job.actionBindingId!, bindingPurpose: job.commandName }
    const result = receipt(await handler(command))
    const suffix = '\n서버 · ' + member.rows[0]!.name.replace(/[\r\n]/g, ' ').slice(0, 100)
    const output = job.sourceKind === 'dm_component' && result.content
      ? { ...result, content: result.content.slice(0, 2000 - suffix.length) + suffix }
      : result
    if (statusMode && (output.components !== undefined || output.bindingTransition !== undefined)) throw new Error('Status receipt cannot mutate bindings.')
    if (output.bindingTransition) {
      const bindingIds = output.bindingTransition.activateBindingIds
      if (bindingIds.length) {
        const own = await client.query('SELECT id FROM discord_interaction_action_bindings WHERE source_inbox_id=$1 AND activated_at IS NULL AND id = ANY($2::uuid[]) FOR KEY SHARE', [job.id, bindingIds])
        if (own.rowCount !== bindingIds.length) throw new Error('Receipt activates a binding outside its inbox.')
      }
    }
    await saveInteractionReceipt(client, job, output)
  })
}

export type InteractionWebhook = { readonly editOriginal: (input: { readonly applicationId: string; readonly token: string; readonly receipt: InteractionReceipt; readonly content: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: boolean; readonly messageId?: string; readonly status?: number; readonly retryAfterMilliseconds?: number }> }
export type SourceMessageUpdater = Readonly<{ clearMessageComponents: (input: { readonly channelId: string; readonly messageId: string; readonly signal?: AbortSignal }) => Promise<void> }>

export function createInteractionWebhook(): InteractionWebhook {
  return { editOriginal: async ({ applicationId, token, receipt, signal }) => {
    try {
      const url = `https://discord.com/api/v10/webhooks/${encodeURIComponent(applicationId)}/${encodeURIComponent(token)}/messages/@original`
      const response = await fetch(url, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({
          content: receipt.content, embeds: receipt.embeds, components: receipt.components,
          allowed_mentions: { parse: [] },
        }),
      })
      const status = response.status
      if (!response.ok) {
        const retry = Number(response.headers.get('retry-after'))
        return { ok: false, status, ...(status === 429 && Number.isFinite(retry) ? { retryAfterMilliseconds: retry * 1000 } : {}) }
      }
      const body = await response.json().catch(() => undefined) as { id?: unknown } | undefined
      if (typeof body?.id !== 'string' || !/^\d+$/.test(body.id)) return { ok: false, status }
      return { ok: true, status, messageId: body.id }
    } catch {
      return { ok: false }
    }
  } }
}

async function deliver(client: PoolClient, job: InboxJob, configuration: InteractionConfiguration, webhook: InteractionWebhook, sourceMessageUpdater?: SourceMessageUpdater, signal?: AbortSignal, webhookTimeoutMilliseconds = 30_000): Promise<void> {
  const row = await client.query<{ receipt: string | null; encryptedWebhookToken: string | null; tokenExpiresAt: Date; ageMs: number }>(`
    SELECT receipt, encrypted_webhook_token AS "encryptedWebhookToken", token_expires_at AS "tokenExpiresAt",
      GREATEST(0, EXTRACT(EPOCH FROM clock_timestamp() - created_at) * 1000)::float8 AS "ageMs"
    FROM discord_interaction_inbox WHERE id=$1 AND state='leased' AND lease_token=$2 AND lease_expires_at > clock_timestamp()`, [job.id, job.leaseToken])
  const checkedAt = performance.now()
  const current = row.rows[0]; if (!current || !current.receipt || !current.encryptedWebhookToken || current.tokenExpiresAt <= new Date()) return
  const parsedReceipt = safeReceipt(current.receipt); if (!parsedReceipt) { await fail(client, job, 'invalid_receipt'); return }
  const token = open(current.encryptedWebhookToken, configuration, job.interactionId); if (!token) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='token_unavailable',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
  // A wake or a concurrent sweep can finish before Discord publishes the initial reply.
  // Count work already done, and never hold the command transaction open while waiting.
  const waitMs = Math.max(0, minimumResponseAgeMilliseconds - Math.floor(current.ageMs))
  if (waitMs > 0) await sleep(waitMs, undefined, { signal })
  signal?.throwIfAborted()
  if (current.tokenExpiresAt <= new Date()) return
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(webhookTimeoutMilliseconds, leaseSeconds * 1000 - 1)))
  const response = await webhook.editOriginal({ applicationId: job.applicationId, token, receipt: parsedReceipt, content: parsedReceipt.content ?? '', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  const elapsedMs = current.ageMs + performance.now() - checkedAt
  const early404 = response.status === 404 && elapsedMs < 15_000
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) process.stdout.write(JSON.stringify({
    event: 'discord_interaction_delivery', source: job.sourceKind, elapsed_ms: Math.round(elapsedMs),
    wait_ms: waitMs, http_status: response.status ?? 0, early_404: early404,
  }) + '\n')
  let clearSource = false
  if (response.ok && response.messageId) {
    await transaction(client, async () => {
    const locked = await client.query("SELECT 1 FROM discord_interaction_inbox WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp() FOR UPDATE", [job.id, job.leaseToken])
    if (locked.rowCount !== 1) return
    if (parsedReceipt.bindingTransition?.retireSource && job.actionBindingId) {
      const owner = await client.query<{ readonly sourceOutboxId: string | null }>('SELECT source_outbox_id AS "sourceOutboxId" FROM discord_interaction_action_bindings WHERE id=$1', [job.actionBindingId])
      clearSource = Boolean(owner.rows[0]?.sourceOutboxId) && job.sourceKind === 'dm_component' && Boolean(job.channelId && job.sourceMessageId)
      await client.query(`WITH source AS (SELECT source_inbox_id,source_outbox_id FROM discord_interaction_action_bindings WHERE id=$1)
      UPDATE discord_interaction_action_bindings b SET consumed_at=clock_timestamp() FROM source
      WHERE b.consumed_at IS NULL AND ((source.source_inbox_id IS NOT NULL AND b.source_inbox_id=source.source_inbox_id) OR (source.source_outbox_id IS NOT NULL AND b.source_outbox_id=source.source_outbox_id))`, [job.actionBindingId])
    }
    const bindingIds = parsedReceipt.bindingTransition?.activateBindingIds ?? []
    if (bindingIds.length) {
      const activated = await client.query('UPDATE discord_interaction_action_bindings SET message_id=$3,activated_at=clock_timestamp() WHERE source_inbox_id=$1 AND activated_at IS NULL AND id = ANY($2::uuid[])', [job.id, bindingIds, response.messageId])
      if (activated.rowCount !== bindingIds.length) throw new Error('Unable to activate interaction bindings.')
    }
    const completed = await client.query("UPDATE discord_interaction_inbox SET state='completed',delivery_state='delivered',delivered_at=clock_timestamp(),encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
    if (completed.rowCount !== 1) throw new Error('Lost interaction lease.')
    })
  } else if (early404) {
    // A sweep can reach @original before Discord has published its initial acknowledgement.
    await client.query("UPDATE discord_interaction_inbox SET state='retry',delivery_state='retry',delivery_failure_code='webhook_failed',next_attempt_at=LEAST(token_expires_at,clock_timestamp()+interval '2 seconds'),lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
  } else if (response.status === 401 || response.status === 404) await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='webhook_unavailable',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
  else await client.query("UPDATE discord_interaction_inbox SET delivery_state='retry',delivery_failure_code='webhook_failed',next_attempt_at=LEAST(token_expires_at,clock_timestamp()+$3::interval),state='retry',lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken, `${Math.max(1, Math.ceil((response.retryAfterMilliseconds ?? 15_000) / 1000))} seconds`])
  if (clearSource && sourceMessageUpdater && job.channelId && job.sourceMessageId) {
    const sourceTimeout = AbortSignal.timeout(Math.max(1, Math.min(webhookTimeoutMilliseconds, leaseSeconds * 1000 - 1)))
    const sourceSignal = signal ? AbortSignal.any([signal, sourceTimeout]) : sourceTimeout
    await sourceMessageUpdater.clearMessageComponents({ channelId: job.channelId, messageId: job.sourceMessageId, signal: sourceSignal }).catch(() => undefined)
  }
}

export async function runDiscordInteractionBatch(input: { readonly client?: PoolClient; readonly registry?: InteractionRegistry; readonly statusRegistry?: InteractionStatusRegistry; readonly configuration?: InteractionConfiguration; readonly webhook?: InteractionWebhook; readonly sourceMessageUpdater?: SourceMessageUpdater; readonly webhookTimeoutMilliseconds?: number; readonly limit?: number; readonly signal?: AbortSignal } = {}): Promise<number> {
  const configuration = input.configuration ?? interactionConfiguration(); if (!configuration) return 0
  const pool = input.client ? undefined : new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }); const client = input.client ?? await pool!.connect()
  try {
    await expire(client)
    const attemptedIds: string[] = []
    while (!input.signal?.aborted && attemptedIds.length < (input.limit ?? 5)) {
      const job = await claim(client, attemptedIds)
      if (!job) break
      attemptedIds.push(job.id)
      await execute(client, job, input.registry ?? productionInteractionRegistry, input.statusRegistry ?? productionInteractionStatusRegistry)
      await deliver(client, job, configuration, input.webhook ?? createInteractionWebhook(), input.sourceMessageUpdater, input.signal, input.webhookTimeoutMilliseconds)
    }
    return attemptedIds.length
  } finally { if (!input.client) { client.release(); await pool!.end() } }
}
