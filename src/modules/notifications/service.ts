import { discordOutcome, transaction } from '../../observability/discord.server.js'
import { createHash, randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { eventNotificationHandlers } from '../events/notifications.js'
import { createDiscordClient, hasDiscordBotToken, type DiscordClient, type DiscordDeliveryFailure } from './discord-client.js'
import { activateOutboxActionBindings, prepareOutboxActionBindings, type NotificationActionDescriptor, type PreparedOutboxAction } from '../discord/action-bindings.server.js'

export type NotificationState = 'scheduled' | 'leased' | 'retry_wait' | 'paused_readiness' | 'paused_provider' | 'blocked_unsupported_kind' | 'delivered' | 'failed_terminal' | 'cancelled'
export type EnqueueInput = { readonly kind: string; readonly payload: unknown; readonly payloadVersion: number; readonly semanticKey: string; readonly recipientKey: string; readonly recipientMemberId: string; readonly deliveryGeneration: number; readonly scheduledAt: Date; readonly expiresAt: Date }
export type { NotificationActionDescriptor } from '../discord/action-bindings.server.js'
export type NotificationHandler = { readonly kind: string; readonly payloadVersion: number; readonly resolve: (input: { readonly client: PoolClient; readonly payload: unknown; readonly recipientKey: string }) => Promise<{ readonly status: 'send'; readonly recipientMemberId: string; readonly content: string; readonly actions?: readonly NotificationActionDescriptor[] } | { readonly status: 'cancel'; readonly reason: string } | { readonly status: 'defer'; readonly reason: string }> }
export type NotificationRegistry = ReadonlyMap<string, NotificationHandler>

type Job = { readonly id: string; readonly kind: string; readonly payloadVersion: number; readonly payload: string; readonly recipientKey: string; readonly resolvedRecipientMemberId: string | null; readonly resolvedDeliveryGeneration: number | null; readonly state: NotificationState; readonly scheduledAt: Date; readonly nextAttemptAt: Date; readonly expiresAt: Date; readonly leaseToken: string; readonly deliveryCycleCount: number }
type Target = { readonly discordSubject: string; readonly generation: number; readonly confirmedAt: Date | null }

const retryMilliseconds = 15_000
const maxCycles = 6

export const productionNotificationRegistry: NotificationRegistry = new Map(eventNotificationHandlers.map((handler) => [`${handler.kind}:${handler.payloadVersion}`, handler]))

export async function enqueueNotification(client: PoolClient, input: EnqueueInput): Promise<void> {
  await client.query(`INSERT INTO notification_outbox (kind, payload_version, payload, semantic_key, recipient_key, resolved_recipient_member_id, resolved_delivery_generation, scheduled_at, next_attempt_at, expires_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9) ON CONFLICT (kind, semantic_key, recipient_key) DO NOTHING`,
  [input.kind, input.payloadVersion, JSON.stringify(input.payload), input.semanticKey, input.recipientKey, input.recipientMemberId, input.deliveryGeneration, input.scheduledAt, input.expiresAt])
}

function nonce(jobId: string, memberId: string, generation: number): string {
  return createHash('sha256').update(`${jobId}:${memberId}:${generation}`).digest('base64url').slice(0, 25)
}

function backoff(cycles: number): number { return Math.min(60_000, retryMilliseconds * Math.max(1, cycles)) }

function isLateSameMemberReconfirmation(job: Job, recipientMemberId: string, recipient: Target): boolean {
  return job.resolvedRecipientMemberId === recipientMemberId
    && job.resolvedDeliveryGeneration !== null
    && job.resolvedDeliveryGeneration !== recipient.generation
    && recipient.confirmedAt !== null
    && recipient.confirmedAt > job.scheduledAt
}


async function claim(client: PoolClient, attemptedIds: readonly string[]): Promise<Job | undefined> {
  return transaction(client, async () => {
    const result = await client.query<Job>(`WITH candidates AS (
      SELECT id FROM notification_outbox WHERE expires_at > now() AND (
        (state IN ('scheduled','retry_wait') AND next_attempt_at <= now()) OR (state = 'leased' AND lease_expires_at <= now())
      ) AND NOT (id = ANY($1::uuid[])) ORDER BY next_attempt_at FOR UPDATE SKIP LOCKED LIMIT 1
    ) UPDATE notification_outbox n SET state = 'leased', lease_token = gen_random_uuid(), lease_expires_at = now() + interval '60 seconds', updated_at = now()
    FROM candidates WHERE n.id = candidates.id RETURNING n.id, n.kind, n.payload_version AS "payloadVersion", n.payload, n.recipient_key AS "recipientKey", n.resolved_recipient_member_id AS "resolvedRecipientMemberId", n.resolved_delivery_generation AS "resolvedDeliveryGeneration", n.state, n.scheduled_at AS "scheduledAt", n.next_attempt_at AS "nextAttemptAt", n.expires_at AS "expiresAt", n.lease_token AS "leaseToken", n.delivery_cycle_count AS "deliveryCycleCount"`, [attemptedIds])
    return result.rows[0]
  })
}

async function target(client: PoolClient, memberId: string, originalMemberId: string | null): Promise<(Target & { workspaceName: string }) | undefined> {
  const result = await client.query<Target & { workspaceName: string }>(`SELECT m.discord_subject AS "discordSubject", p.generation, p.confirmed_at AS "confirmedAt", w.name AS "workspaceName"
    FROM members m JOIN discord_delivery_preferences p ON p.member_id = m.id
    JOIN guild_workspaces w ON w.id=m.workspace_id
    JOIN members original ON original.id=$2 AND original.workspace_id=m.workspace_id
    WHERE m.id = $1 AND m.status = 'active' AND p.consent_at IS NOT NULL`, [memberId, originalMemberId])
  return result.rows[0]
}

async function finish(client: PoolClient, job: Job, values: { readonly state: NotificationState; readonly failureCode?: string; readonly nextAttemptAt?: Date; readonly messageId?: string; readonly channelId?: string }): Promise<void> {
  const completed = await client.query(`UPDATE notification_outbox SET state=$3, failure_code=$4, next_attempt_at=COALESCE($5,next_attempt_at), final_message_id=$6, final_channel_id=$7,
    sent_at=CASE WHEN $3='delivered' THEN now() ELSE sent_at END, lease_token=NULL, lease_expires_at=NULL, updated_at=now()
    WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > now()`, [job.id, job.leaseToken, values.state, values.failureCode ?? null, values.nextAttemptAt ?? null, values.messageId ?? null, values.channelId ?? null])
  if (completed.rowCount !== 1) return
  if (values.state === 'retry_wait') discordOutcome(client, 'dm', 'retry', values.failureCode)
  if (['failed_terminal', 'paused_provider', 'blocked_unsupported_kind'].includes(values.state)) {
    discordOutcome(client, 'dm', values.failureCode === 'dm-blocked' ? 'recipient_unavailable' : 'attention', values.failureCode)
  }
}

async function prepare(client: PoolClient, job: Job, registry: NotificationRegistry, signal?: AbortSignal): Promise<{ readonly memberId: string; readonly generation: number; readonly recipientId: string; readonly content: string; readonly actions: readonly PreparedOutboxAction[] } | undefined> {
  return transaction(client, async () => {
    if (signal?.aborted) { await finish(client, job, { state: 'retry_wait', nextAttemptAt: new Date() }); return undefined }
    const handler = registry.get(`${job.kind}:${job.payloadVersion}`)
    if (!handler) { await finish(client, job, { state: 'blocked_unsupported_kind', failureCode: 'unsupported_kind' }); return undefined }
    const control = await client.query<{ readonly until: Date | null; readonly blocked: Date | null }>('SELECT global_rate_limited_until AS "until", credential_blocked_at AS "blocked" FROM notification_provider_controls WHERE provider = $1 FOR UPDATE', ['discord'])
    const provider = control.rows[0]
    const leased = await client.query<{ readonly expiresAt: Date }>('SELECT expires_at AS "expiresAt" FROM notification_outbox WHERE id=$1 AND lease_token=$2 AND state=\'leased\' AND lease_expires_at > now() FOR UPDATE', [job.id, job.leaseToken])
    if (leased.rowCount !== 1) return undefined
    if (leased.rows[0]!.expiresAt <= new Date()) { await finish(client, job, { state: 'cancelled', failureCode: 'expired' }); return undefined }
    if (provider?.blocked) { await finish(client, job, { state: 'paused_provider', failureCode: 'credential_blocked' }); return undefined }
    if (provider?.until && provider.until > new Date()) { await finish(client, job, { state: 'retry_wait', nextAttemptAt: provider.until, failureCode: 'global_rate_limited' }); return undefined }
    if (!hasDiscordBotToken()) { await finish(client, job, { state: 'paused_provider', failureCode: 'configuration' }); return undefined }
    let payload: unknown
    try { payload = JSON.parse(job.payload) } catch { await finish(client, job, { state: 'cancelled', failureCode: 'invalid_payload' }); return undefined }
    const resolved = await handler.resolve({ client, payload, recipientKey: job.recipientKey })
    if (resolved.status === 'cancel') { await finish(client, job, { state: 'cancelled', failureCode: resolved.reason }); return undefined }
    if (resolved.status === 'defer') { await finish(client, job, { state: 'retry_wait', nextAttemptAt: new Date(Date.now() + retryMilliseconds), failureCode: resolved.reason }); return undefined }
    const recipient = await target(client, resolved.recipientMemberId, job.resolvedRecipientMemberId)
    if (!recipient?.confirmedAt) { await finish(client, job, { state: 'paused_readiness', failureCode: 'not_ready' }); return undefined }
    if (isLateSameMemberReconfirmation(job, resolved.recipientMemberId, recipient)) { await finish(client, job, { state: 'cancelled', failureCode: 'missed_after_reconfirmation' }); return undefined }
    if (job.deliveryCycleCount >= maxCycles) { await finish(client, job, { state: 'failed_terminal', failureCode: 'cycle_limit' }); return undefined }
    if (signal?.aborted) { await finish(client, job, { state: 'retry_wait', nextAttemptAt: new Date() }); return undefined }
    const actions = resolved.actions ?? []
    const preparedActions = actions.length ? await prepareOutboxActionBindings(client, { outboxId: job.id, memberId: resolved.recipientMemberId, deliveryGeneration: recipient.generation, outboxExpiresAt: leased.rows[0]!.expiresAt, actions }) : []
    if (!preparedActions) { await finish(client, job, { state: 'cancelled', failureCode: 'invalid_actions' }); return undefined }
    const increment = await client.query(`UPDATE notification_outbox SET resolved_recipient_member_id=$3, resolved_delivery_generation=$4, delivery_cycle_count=delivery_cycle_count+1,
      first_attempted_at=COALESCE(first_attempted_at,now()), last_attempted_at=now(), updated_at=now() WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > now()`, [job.id, job.leaseToken, resolved.recipientMemberId, recipient.generation])
    if (increment.rowCount !== 1) return undefined
    return { memberId: resolved.recipientMemberId, generation: recipient.generation, recipientId: recipient.discordSubject, content: `[${recipient.workspaceName}]\n${resolved.content}`, actions: preparedActions }
  })
}

function snowflake(value: string): boolean { return /^\d{6,25}$/.test(value) }

async function completionTarget(client: PoolClient, memberId: string): Promise<Target | undefined> {
  const member = await client.query<{ readonly discordSubject: string }>("SELECT discord_subject AS \"discordSubject\" FROM members WHERE id=$1 AND status='active' FOR KEY SHARE", [memberId])
  if (!member.rows[0]) return undefined
  const preference = await client.query<{ readonly generation: number; readonly confirmedAt: Date | null }>('SELECT generation,confirmed_at AS "confirmedAt" FROM discord_delivery_preferences WHERE member_id=$1 AND consent_at IS NOT NULL FOR SHARE', [memberId])
  const row = preference.rows[0]
  return row ? { discordSubject: member.rows[0].discordSubject, generation: row.generation, confirmedAt: row.confirmedAt } : undefined
}

async function finishDelivery(client: PoolClient, job: Job, delivery: { readonly memberId: string; readonly generation: number; readonly actions: readonly PreparedOutboxAction[] }, messageId: string, channelId: string, registry: NotificationRegistry): Promise<boolean> {
  return transaction(client, async () => {
    // member -> preference -> outbox -> binding: revoke takes member then preference.
    const recipient = await completionTarget(client, delivery.memberId)
    if (!recipient?.confirmedAt || recipient.generation !== delivery.generation) return false
    const outbox = await client.query<{ readonly expiresAt: Date }>(`SELECT expires_at AS "expiresAt" FROM notification_outbox
      WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp() FOR UPDATE`, [job.id, job.leaseToken])
    if (!outbox.rows[0] || outbox.rows[0].expiresAt <= new Date()) return false
    const handler = registry.get(`${job.kind}:${job.payloadVersion}`)
    let payload: unknown
    try { payload = JSON.parse(job.payload) } catch { return false }
    const resolved = handler && await handler.resolve({ client, payload, recipientKey: job.recipientKey })
    if (!resolved || resolved.status !== 'send' || resolved.recipientMemberId !== delivery.memberId || (resolved.actions ?? []).some((action) => action.expiresAt <= new Date())) return false
    if (delivery.actions.length) {
      if (!snowflake(messageId) || !snowflake(channelId)) return false
      if (!await activateOutboxActionBindings(client, { outboxId: job.id, memberId: delivery.memberId, deliveryGeneration: delivery.generation, channelId, messageId })) return false
    }
    const updated = await client.query(`UPDATE notification_outbox SET state='delivered',sent_at=now(),final_message_id=$3,final_channel_id=$4,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
      WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > clock_timestamp()`, [job.id, job.leaseToken, messageId, channelId])
    if (updated.rowCount !== 1) throw new Error('Lost notification lease during delivery completion.')
    return true
  })
}

async function recordFailure(client: PoolClient, job: Job, failure: DiscordDeliveryFailure): Promise<void> {
  if (failure.code === 'unauthorized') {
    await client.query(`UPDATE notification_provider_controls SET credential_blocked_at=now(), block_reason='unauthorized', updated_at=now() WHERE provider='discord'`)
    await finish(client, job, { state: 'paused_provider', failureCode: failure.code })
  } else if (failure.code === 'dm-blocked' || failure.code === 'forbidden') await finish(client, job, { state: 'failed_terminal', failureCode: failure.code })
  else if (failure.code === 'rate-limited' && failure.global) {
    const until = new Date(Date.now() + Math.ceil((failure.retryAfterSeconds ?? 1) * 1000))
    await client.query(`UPDATE notification_provider_controls SET global_rate_limited_until=GREATEST(COALESCE(global_rate_limited_until, $1), $1), updated_at=now() WHERE provider='discord'`, [until])
    await finish(client, job, { state: 'retry_wait', failureCode: failure.code, nextAttemptAt: until })
  } else await finish(client, job, { state: job.deliveryCycleCount + 1 >= maxCycles ? 'failed_terminal' : 'retry_wait', failureCode: failure.code, nextAttemptAt: new Date(Date.now() + backoff(job.deliveryCycleCount + 1)) })
}

export async function runNotificationBatch(input: { readonly client: PoolClient; readonly registry?: NotificationRegistry; readonly discord?: DiscordClient; readonly limit?: number; readonly signal?: AbortSignal }): Promise<number> {
  const registry = input.registry ?? productionNotificationRegistry
  await reevaluateReadiness(input.client, registry)
  const discord = input.discord ?? createDiscordClient()
  const attemptedIds: string[] = []
  while (!input.signal?.aborted && attemptedIds.length < (input.limit ?? 10)) {
    const job = await claim(input.client, attemptedIds)
    if (!job) break
    attemptedIds.push(job.id)
    const delivery = await prepare(input.client, job, registry, input.signal)
    if (!delivery) continue
    const components = delivery.actions.length ? [{ type: 1 as const, components: delivery.actions.map((action) => ({ type: 2 as const, style: action.style, label: action.label, custom_id: action.actionKey })) }] : undefined
    const result = await discord.sendMessage({ recipientId: delivery.recipientId, content: delivery.content, nonce: nonce(job.id, delivery.memberId, delivery.generation), ...(components ? { components } : {}), signal: input.signal })
    if (result.ok) {
      let completed = false
      try { completed = await finishDelivery(input.client, job, delivery, result.messageId, result.channelId, registry) } catch { completed = false }
      if (!completed) await finish(input.client, job, { state: 'retry_wait', failureCode: 'completion_fenced', nextAttemptAt: new Date() })
    }
    else await recordFailure(input.client, job, result.failure)
  }
  return attemptedIds.length
}

export async function reevaluateReadiness(client: PoolClient, registry: NotificationRegistry = productionNotificationRegistry): Promise<void> {
  await transaction(client, async () => {
    await client.query(`WITH expired AS (SELECT id FROM notification_outbox WHERE state IN ('scheduled','retry_wait','paused_readiness','paused_provider','leased') AND expires_at <= now() FOR UPDATE SKIP LOCKED LIMIT 20)
      UPDATE notification_outbox n SET state='cancelled', failure_code='expired', lease_token=NULL, lease_expires_at=NULL, updated_at=now() FROM expired WHERE n.id=expired.id`)
    const jobs = await client.query<Job>(`SELECT id, kind, payload_version AS "payloadVersion", payload, recipient_key AS "recipientKey", resolved_recipient_member_id AS "resolvedRecipientMemberId", resolved_delivery_generation AS "resolvedDeliveryGeneration", state, scheduled_at AS "scheduledAt", next_attempt_at AS "nextAttemptAt", expires_at AS "expiresAt", lease_token AS "leaseToken", delivery_cycle_count AS "deliveryCycleCount" FROM notification_outbox WHERE state IN ('scheduled','retry_wait','paused_readiness') AND expires_at > now() FOR UPDATE SKIP LOCKED LIMIT 20`)
    for (const job of jobs.rows) {
      const handler = registry.get(`${job.kind}:${job.payloadVersion}`)
      if (!handler) {
        const blocked = await client.query("UPDATE notification_outbox SET state='blocked_unsupported_kind', failure_code='unsupported_kind', updated_at=now() WHERE id=$1", [job.id])
        if (blocked.rowCount === 1) discordOutcome(client, 'dm', 'attention', 'unsupported_kind')
        continue
      }
      let payload: unknown; try { payload = JSON.parse(job.payload) } catch { continue }
      const resolved = await handler.resolve({ client, payload, recipientKey: job.recipientKey })
      if (resolved.status === 'cancel') { await client.query("UPDATE notification_outbox SET state='cancelled', failure_code=$2, updated_at=now() WHERE id=$1", [job.id, resolved.reason]); continue }
      if (resolved.status === 'defer') { await client.query("UPDATE notification_outbox SET state='retry_wait', next_attempt_at=LEAST(expires_at, GREATEST(scheduled_at, now() + interval '15 seconds')), failure_code=$2, updated_at=now() WHERE id=$1", [job.id, resolved.reason]); continue }
      const recipient = await target(client, resolved.recipientMemberId, job.resolvedRecipientMemberId)
      if (!recipient?.confirmedAt) { await client.query("UPDATE notification_outbox SET state='paused_readiness', failure_code='not_ready', updated_at=now() WHERE id=$1", [job.id]); continue }
      if (isLateSameMemberReconfirmation(job, resolved.recipientMemberId, recipient)) { await client.query("UPDATE notification_outbox SET state='cancelled', failure_code='missed_after_reconfirmation', updated_at=now() WHERE id=$1", [job.id]); continue }
      const targetChanged = job.resolvedRecipientMemberId !== resolved.recipientMemberId || job.resolvedDeliveryGeneration !== recipient.generation
      if (job.state !== 'paused_readiness' && !targetChanged) continue
      if (job.state !== 'paused_readiness') { await client.query('UPDATE notification_outbox SET resolved_recipient_member_id=$2, resolved_delivery_generation=$3, updated_at=now() WHERE id=$1', [job.id, resolved.recipientMemberId, recipient.generation]); continue }
      await client.query("UPDATE notification_outbox SET resolved_recipient_member_id=$2, resolved_delivery_generation=$3, state=CASE WHEN scheduled_at > now() THEN 'scheduled' ELSE 'retry_wait' END, next_attempt_at=CASE WHEN scheduled_at > now() THEN scheduled_at ELSE now() END, failure_code=NULL, updated_at=now() WHERE id=$1", [job.id, resolved.recipientMemberId, recipient.generation])
    }
  })
}

export async function withNotificationPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

export async function getRecentNotificationFailure(memberId: string): Promise<{ readonly code: string; readonly occurredAt: string } | null> {
  return withNotificationPool(async (client) => {
    const result = await client.query<{ readonly code: string; readonly occurredAt: Date }>(`SELECT n.failure_code AS code, COALESCE(n.last_attempted_at, n.updated_at) AS "occurredAt"
      FROM notification_outbox n JOIN members m ON m.id = n.resolved_recipient_member_id
      WHERE n.resolved_recipient_member_id=$1 AND m.status='active' AND n.state IN ('failed_terminal','paused_provider','retry_wait')
        AND n.failure_code = ANY($2)
      ORDER BY COALESCE(n.last_attempted_at, n.updated_at) DESC LIMIT 1`, [memberId, ['configuration', 'rate-limited', 'dm-blocked', 'unauthorized', 'forbidden', 'timeout', 'network', 'server']])
    const row = result.rows[0]
    return row ? { code: row.code, occurredAt: row.occurredAt.toISOString() } : null
  })
}

export async function resetDiscordProviderControl(client: PoolClient): Promise<void> {
  await client.query("UPDATE notification_provider_controls SET credential_blocked_at=NULL, block_reason=NULL, updated_at=now() WHERE provider='discord'")
}

export async function requeueBlockedNotification(client: PoolClient, workspaceId: number, id: string, registry: NotificationRegistry = productionNotificationRegistry): Promise<boolean> {
  return transaction(client, async () => {
    const result = await client.query<Job>(`SELECT n.id, n.kind, n.payload_version AS "payloadVersion", n.expires_at AS "expiresAt", n.payload,
      n.recipient_key AS "recipientKey", n.resolved_recipient_member_id AS "resolvedRecipientMemberId", n.resolved_delivery_generation AS "resolvedDeliveryGeneration",
      n.state, n.scheduled_at AS "scheduledAt", n.next_attempt_at AS "nextAttemptAt", n.lease_token AS "leaseToken", n.delivery_cycle_count AS "deliveryCycleCount"
      FROM notification_outbox n JOIN members owner ON owner.id=n.resolved_recipient_member_id
      WHERE n.id=$1 AND owner.workspace_id=$2 FOR UPDATE OF n`, [id, workspaceId])
    const job = result.rows[0]
    if (!job || job.expiresAt <= new Date() || job.deliveryCycleCount >= maxCycles || !registry.has(`${job.kind}:${job.payloadVersion}`)) return false
    let payload: unknown
    try { payload = JSON.parse(job.payload) } catch { return false }
    const resolved = await registry.get(`${job.kind}:${job.payloadVersion}`)!.resolve({ client, payload, recipientKey: job.recipientKey })
    if (resolved.status !== 'send') return false
    const recipient = await target(client, resolved.recipientMemberId, job.resolvedRecipientMemberId)
    if (!recipient?.confirmedAt) return false
    if (isLateSameMemberReconfirmation(job, resolved.recipientMemberId, recipient)) return false
    const updated = await client.query("UPDATE notification_outbox SET resolved_recipient_member_id=$2, resolved_delivery_generation=$3, state='retry_wait', next_attempt_at=now(), failure_code=NULL, lease_token=NULL, lease_expires_at=NULL, updated_at=now() WHERE id=$1 AND state IN ('blocked_unsupported_kind','paused_provider')", [id, resolved.recipientMemberId, recipient.generation])
    return updated.rowCount === 1
  })
}

export async function discordProviderBlocked(client: PoolClient): Promise<DiscordDeliveryFailure | undefined> {
  const control = await client.query<{ readonly until: Date | null; readonly blocked: Date | null }>('SELECT global_rate_limited_until AS "until", credential_blocked_at AS "blocked" FROM notification_provider_controls WHERE provider=$1', ['discord'])
  const row = control.rows[0]
  if (!row) return undefined
  if (row.blocked) return { code: 'unauthorized' }
  if (row.until && row.until > new Date()) return { code: 'rate-limited', global: true, retryAfterSeconds: Math.max(1, (row.until.getTime() - Date.now()) / 1000) }
  return undefined
}

export async function recordDiscordProviderFailure(client: PoolClient, failure: DiscordDeliveryFailure): Promise<void> {
  if (failure.code === 'unauthorized') await client.query("UPDATE notification_provider_controls SET credential_blocked_at=now(), block_reason='unauthorized', updated_at=now() WHERE provider='discord'")
  if (failure.code === 'rate-limited' && failure.global) {
    const until = new Date(Date.now() + Math.ceil((failure.retryAfterSeconds ?? 1) * 1000))
    await client.query("UPDATE notification_provider_controls SET global_rate_limited_until=GREATEST(COALESCE(global_rate_limited_until, $1), $1), updated_at=now() WHERE provider='discord'", [until])
  }
}

export function newLeaseToken(): string { return randomUUID() }
