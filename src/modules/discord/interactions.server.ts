import { createCipheriv, createDecipheriv, createHash, randomUUID, timingSafeEqual, verify } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'

const maxBodyBytes = 64 * 1024
const timestampWindowMilliseconds = 5 * 60 * 1000
const tokenLifetimeMilliseconds = 15 * 60 * 1000
const leaseSeconds = 60
const maxAttempts = 6
const acknowledgementCleanupReserveMilliseconds = 25

export type InteractionConfiguration = {
  readonly applicationId: string
  readonly publicKey: string
  readonly guildId: string
  readonly commandChannelId: string
  readonly encryptionKey: string
}

export type InteractionCommand = {
  readonly actorMemberId: string
  readonly commandId: string
  readonly payload: unknown
  readonly client: PoolClient
}

export type InteractionRegistry = ReadonlyMap<string, (command: InteractionCommand) => Promise<unknown>>
export const productionInteractionRegistry: InteractionRegistry = new Map()
export const productionInteractionCommands: ReadonlySet<string> = new Set()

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
  readonly customId?: string
  readonly messageId?: string
}

type InboxJob = {
  readonly id: string
  readonly applicationId: string
  readonly interactionId: string
  readonly actorMemberId: string
  readonly actorSubject: string
  readonly sourceKind: 'guild_command' | 'dm_component'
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
}

export function interactionConfiguration(env: NodeJS.ProcessEnv = process.env): InteractionConfiguration | undefined {
  const applicationId = env.DISCORD_APPLICATION_ID
  const publicKey = env.DISCORD_PUBLIC_KEY
  const guildId = env.DISCORD_GUILD_ID
  const commandChannelId = env.DISCORD_COMMAND_CHANNEL_ID
  const encryptionKey = env.DISCORD_INTERACTION_ENCRYPTION_KEY
  if (!applicationId || !publicKey || !guildId || !commandChannelId || !encryptionKey) return undefined
  try { if (Buffer.from(encryptionKey, 'base64').length !== 32) return undefined } catch { return undefined }
  return { applicationId, publicKey, guildId, commandChannelId, encryptionKey }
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
    return {
      id, applicationId, token, type, subject: subject ?? '',
      ...(typeof body.guild_id === 'string' ? { guildId: body.guild_id } : {}),
      ...(typeof body.channel_id === 'string' ? { channelId: body.channel_id } : {}),
      ...(typeof data?.name === 'string' ? { commandName: data.name } : {}),
      payload: data?.options ?? {},
      ...(typeof data?.custom_id === 'string' ? { customId: data.custom_id } : {}),
      ...(typeof (body.message as Record<string, unknown> | undefined)?.id === 'string' ? { messageId: (body.message as Record<string, unknown>).id as string } : {}),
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
  if (Number.isFinite(length) && length > maxBodyBytes) return undefined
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
      if (size > maxBodyBytes) { await reader.cancel(); return undefined }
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

async function activeMember(client: PoolClient, subject: string): Promise<{ readonly id: string } | undefined> {
  const result = await client.query<{ readonly id: string }>("SELECT id FROM members WHERE discord_subject=$1 AND status='active' FOR KEY SHARE", [subject])
  return result.rows[0]
}

async function receive(client: PoolClient, interaction: ParsedInteraction, configuration: InteractionConfiguration, receivedAt: Date): Promise<'accepted' | 'conflict' | 'forbidden'> {
  const member = await activeMember(client, interaction.subject)
  if (!member) return 'forbidden'
  const existing = await client.query<{ readonly payloadDigest: string; readonly actorSubject: string; readonly sourceKind: string; readonly commandName: string; readonly normalizedPayload: string; readonly guildId: string | null; readonly channelId: string | null }>('SELECT payload_digest AS "payloadDigest",actor_subject AS "actorSubject",source_kind AS "sourceKind",command_name AS "commandName",normalized_payload AS "normalizedPayload",guild_id AS "guildId",channel_id AS "channelId" FROM discord_interaction_inbox WHERE application_id=$1 AND interaction_id=$2 FOR KEY SHARE', [interaction.applicationId, interaction.id])
  const stored = existing.rows[0]
  if (stored) {
    const sourceKind = interaction.type === 2 ? 'guild_command' : interaction.type === 3 ? 'dm_component' : ''
    const commandName = interaction.type === 2 ? interaction.commandName : interaction.customId
    if (!sourceKind || !commandName || stored.actorSubject !== interaction.subject || stored.sourceKind !== sourceKind || stored.commandName !== commandName) return 'conflict'
    const payload = interaction.type === 2 ? interaction.payload : JSON.parse(stored.normalizedPayload)
    const expected = digest({ actor: interaction.subject, sourceKind, guildId: interaction.guildId ?? null, channelId: interaction.channelId ?? null, sourceMessageId: interaction.messageId ?? null, commandName, payload })
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(stored.payloadDigest, 'hex')) ? 'accepted' : 'conflict'
  }
  let sourceKind: 'guild_command' | 'dm_component'; let commandName: string; let payload: unknown; let actionBindingId: string | undefined
  if (interaction.type === 2) {
    if (interaction.guildId !== configuration.guildId || interaction.channelId !== configuration.commandChannelId || !interaction.commandName) return 'forbidden'
    sourceKind = 'guild_command'; commandName = interaction.commandName; payload = interaction.payload
  } else if (interaction.type === 3) {
    if (interaction.guildId || !interaction.customId) return 'forbidden'
    const binding = await client.query<{ readonly id: string; readonly normalizedPayload: string }>(`SELECT id,normalized_payload AS "normalizedPayload" FROM discord_interaction_action_bindings WHERE action_key=$1 AND member_id=$2 AND expires_at > now() AND (message_id IS NULL OR message_id=$3) FOR KEY SHARE`, [interaction.customId, member.id, interaction.messageId ?? null])
    const row = binding.rows[0]; if (!row) return 'forbidden'
    sourceKind = 'dm_component'; commandName = interaction.customId; payload = JSON.parse(row.normalizedPayload); actionBindingId = row.id
  } else return 'forbidden'
  const normalizedPayload = canonical(payload)
  const payloadDigest = digest({ actor: interaction.subject, sourceKind, guildId: interaction.guildId ?? null, channelId: interaction.channelId ?? null, sourceMessageId: interaction.messageId ?? null, commandName, payload: JSON.parse(normalizedPayload) })
  const createdAt = interactionCreatedAt(interaction.id, receivedAt)
  if (!createdAt) return 'forbidden'
  const tokenExpiresAt = new Date(createdAt.getTime() + tokenLifetimeMilliseconds)
  const inserted = await client.query(`INSERT INTO discord_interaction_inbox (application_id,interaction_id,actor_member_id,actor_subject,source_kind,guild_id,channel_id,source_message_id,action_binding_id,command_name,normalized_payload,payload_digest,encrypted_webhook_token,token_expires_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (application_id,interaction_id) DO NOTHING`, [interaction.applicationId, interaction.id, member.id, interaction.subject, sourceKind, interaction.guildId ?? null, interaction.channelId ?? null, interaction.messageId ?? null, actionBindingId ?? null, commandName, normalizedPayload, payloadDigest, seal(interaction.token, configuration, interaction.id), tokenExpiresAt])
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

export async function handleDiscordInteraction(input: { readonly request: Request; readonly configuration?: InteractionConfiguration; readonly allowedCommands?: ReadonlySet<string>; readonly acknowledgementTimeoutMilliseconds?: number; readonly now?: Date }): Promise<Response> {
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
  if (interaction.type === 4) {
    if (!interaction.commandName || !(input.allowedCommands ?? productionInteractionCommands).has(interaction.commandName)) return new Response(null, { status: 404 })
    if (interaction.guildId !== configuration.guildId || interaction.channelId !== configuration.commandChannelId) return new Response(null, { status: 403 })
    try {
      const member = await withAcknowledgementClient(acknowledgement, (client) => transaction(client, () => activeMember(client, interaction.subject), acknowledgement))
      if (deadline.aborted || !member) return new Response(null, { status: 403 })
      return Response.json({ type: 8, data: { choices: [] } })
    } catch { return new Response(null, { status: 503 }) }
  }
  if (interaction.type === 2 && (!interaction.commandName || !(input.allowedCommands ?? productionInteractionCommands).has(interaction.commandName))) return new Response(null, { status: 404 })
  try {
    if (deadline.aborted) return new Response(null, { status: 503 })
    const outcome = await withAcknowledgementClient(acknowledgement, (client) => transaction(client, () => receive(client, interaction, configuration, input.now ?? new Date()), acknowledgement))
    if (outcome === 'conflict') return new Response(null, { status: 409 })
    if (outcome === 'forbidden') return new Response(null, { status: 403 })
    return Response.json({ type: 5, data: { flags: 64 } })
  } catch { return new Response(null, { status: 503 }) }
}

async function claim(client: PoolClient, limit: number): Promise<readonly InboxJob[]> {
  return transaction(client, async () => {
    const result = await client.query<InboxJob>(`WITH due AS (SELECT id FROM discord_interaction_inbox WHERE ((state IN ('pending','retry') AND next_attempt_at <= now()) OR (state='leased' AND lease_expires_at <= now())) AND token_expires_at > now() AND attempt_count < $1 ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT $2)
    UPDATE discord_interaction_inbox i SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=now()+interval '${leaseSeconds} seconds',attempt_count=attempt_count+1,updated_at=now() FROM due WHERE i.id=due.id
    RETURNING i.id,i.application_id AS "applicationId",i.interaction_id AS "interactionId",i.actor_member_id AS "actorMemberId",i.actor_subject AS "actorSubject",i.source_kind AS "sourceKind",i.action_binding_id AS "actionBindingId",i.source_message_id AS "sourceMessageId",i.guild_id AS "guildId",i.channel_id AS "channelId",i.command_name AS "commandName",i.normalized_payload AS "normalizedPayload",i.encrypted_webhook_token AS "encryptedWebhookToken",i.token_expires_at AS "tokenExpiresAt",i.lease_token AS "leaseToken",i.attempt_count AS "attemptCount",i.receipt`, [maxAttempts, limit])
    return result.rows
  })
}

async function expire(client: PoolClient): Promise<void> {
  await client.query("UPDATE discord_interaction_inbox SET state=CASE WHEN receipt IS NULL THEN 'expired' ELSE state END,delivery_state=CASE WHEN delivery_state='delivered' THEN 'delivered' ELSE 'expired' END,encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE token_expires_at <= now() AND encrypted_webhook_token IS NOT NULL")
}

async function execute(client: PoolClient, job: InboxJob, registry: InteractionRegistry, configuration: InteractionConfiguration): Promise<void> {
  await transaction(client, async () => {
    const live = await client.query<{ readonly encryptedWebhookToken: string | null; readonly receipt: string | null }>("SELECT encrypted_webhook_token AS \"encryptedWebhookToken\",receipt FROM discord_interaction_inbox WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > now() AND token_expires_at > now()", [job.id, job.leaseToken])
    const row = live.rows[0]; if (!row) return
    const member = await client.query("SELECT 1 FROM members WHERE id=$1 AND discord_subject=$2 AND status='active' FOR KEY SHARE", [job.actorMemberId, job.actorSubject]); if (member.rowCount !== 1) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='inactive_member',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
    if (job.sourceKind === 'guild_command' && (job.guildId !== configuration.guildId || job.channelId !== configuration.commandChannelId)) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='invalid_scope',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
    if (job.sourceKind === 'dm_component') {
      const binding = await client.query('SELECT 1 FROM discord_interaction_action_bindings WHERE id=$1 AND member_id=$2 AND expires_at > clock_timestamp() AND consumed_at IS NULL AND (message_id IS NULL OR message_id=$3) FOR KEY SHARE', [job.actionBindingId, job.actorMemberId, job.sourceMessageId])
      if (binding.rowCount !== 1) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='invalid_binding',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
    }
    if (row.receipt) return
    const handler = registry.get(job.commandName)
    if (!handler) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='unsupported_command',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
    const receipt = canonical(await handler({ client, actorMemberId: job.actorMemberId, commandId: `discord:${job.applicationId}:${job.interactionId}`, payload: JSON.parse(job.normalizedPayload) }))
    if (typeof receipt !== 'string') throw new Error('Interaction handler result is not serializable.')
    const saved = await client.query(`UPDATE discord_interaction_inbox SET receipt=$3,lease_expires_at=clock_timestamp()+interval '${leaseSeconds} seconds',updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()`, [job.id, job.leaseToken, receipt])
    if (saved.rowCount !== 1) throw new Error('Lost interaction lease.')
  })
}

export type InteractionWebhook = { readonly editOriginal: (input: { readonly applicationId: string; readonly token: string; readonly content: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: boolean; readonly status?: number; readonly retryAfterMilliseconds?: number }> }

export function createInteractionWebhook(): InteractionWebhook {
  return { editOriginal: async ({ applicationId, token, content, signal }) => {
    try { const response = await fetch(`https://discord.com/api/v10/webhooks/${encodeURIComponent(applicationId)}/${encodeURIComponent(token)}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }), signal }); const retry = Number(response.headers.get('retry-after')); return { ok: response.ok, status: response.status, ...(response.status === 429 && Number.isFinite(retry) ? { retryAfterMilliseconds: retry * 1000 } : {}) } } catch { return { ok: false } }
  } }
}

async function deliver(client: PoolClient, job: InboxJob, configuration: InteractionConfiguration, webhook: InteractionWebhook, signal?: AbortSignal, webhookTimeoutMilliseconds = 30_000): Promise<void> {
  const row = await client.query<{ readonly receipt: string | null; readonly encryptedWebhookToken: string | null; readonly tokenExpiresAt: Date }>("SELECT receipt,encrypted_webhook_token AS \"encryptedWebhookToken\",token_expires_at AS \"tokenExpiresAt\" FROM discord_interaction_inbox WHERE id=$1 AND state='leased' AND lease_token=$2 AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
  const current = row.rows[0]; if (!current || !current.receipt || !current.encryptedWebhookToken || current.tokenExpiresAt <= new Date()) return
  const token = open(current.encryptedWebhookToken, configuration, job.interactionId); if (!token) { await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='token_unavailable',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken]); return }
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(webhookTimeoutMilliseconds, leaseSeconds * 1000 - 1)))
  const response = await webhook.editOriginal({ applicationId: job.applicationId, token, content: current.receipt, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (response.ok) await client.query("UPDATE discord_interaction_inbox SET state='completed',delivery_state='delivered',delivered_at=clock_timestamp(),encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
  else if (response.status === 401 || response.status === 404) await client.query("UPDATE discord_interaction_inbox SET state='failed',delivery_state='failed',delivery_failure_code='webhook_unavailable',encrypted_webhook_token=NULL,lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken])
  else await client.query("UPDATE discord_interaction_inbox SET delivery_state='retry',delivery_failure_code='webhook_failed',next_attempt_at=LEAST(token_expires_at,clock_timestamp()+$3::interval),state='retry',lease_token=NULL,lease_expires_at=NULL,updated_at=clock_timestamp() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()", [job.id, job.leaseToken, `${Math.max(1, Math.ceil((response.retryAfterMilliseconds ?? 15_000) / 1000))} seconds`])
}

export async function runDiscordInteractionBatch(input: { readonly client?: PoolClient; readonly registry?: InteractionRegistry; readonly configuration?: InteractionConfiguration; readonly webhook?: InteractionWebhook; readonly webhookTimeoutMilliseconds?: number; readonly limit?: number; readonly signal?: AbortSignal } = {}): Promise<number> {
  const configuration = input.configuration ?? interactionConfiguration(); if (!configuration) return 0
  const pool = input.client ? undefined : new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }); const client = input.client ?? await pool!.connect()
  try { await expire(client); const jobs = await claim(client, input.limit ?? 5); for (const job of jobs) { if (input.signal?.aborted) break; await execute(client, job, input.registry ?? productionInteractionRegistry, configuration); await deliver(client, job, configuration, input.webhook ?? createInteractionWebhook(), input.signal, input.webhookTimeoutMilliseconds) }; return jobs.length } finally { if (!input.client) { client.release(); await pool!.end() } }
}
