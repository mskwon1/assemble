import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'

export type NotificationActionDescriptor = Readonly<{
  purpose: string
  label: string
  style: 1 | 2 | 4
  normalizedPayload: string
  expiresAt: Date
}>

export type PreparedOutboxAction = Readonly<{
  bindingId: string
  actionKey: string
  purpose: string
  label: string
  style: 1 | 2 | 4
}>

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
}

function payloadForGeneration(value: string, deliveryGeneration: number): string | undefined {
  try {
    const parsed = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || 'deliveryGeneration' in parsed) return undefined
    return canonical({ ...(parsed as Record<string, unknown>), deliveryGeneration })
  } catch { return undefined }
}

/**
 * Creates immutable, outbox-owned pending component bindings. The caller must
 * already hold the notification outbox lease; this helper does not acquire
 * preference or outbox locks, so it cannot invert the worker lock order.
 */
export async function prepareOutboxActionBindings(client: PoolClient, input: {
  readonly outboxId: string
  readonly memberId: string
  readonly deliveryGeneration: number
  readonly outboxExpiresAt: Date
  readonly actions: readonly NotificationActionDescriptor[]
}): Promise<readonly PreparedOutboxAction[] | undefined> {
  const prepared: PreparedOutboxAction[] = []
  for (const action of input.actions) {
    const normalizedPayload = payloadForGeneration(action.normalizedPayload, input.deliveryGeneration)
    const expiresAt = new Date(Math.min(action.expiresAt.getTime(), input.outboxExpiresAt.getTime()))
    if (!normalizedPayload || !action.purpose || !action.label || action.label.length > 80 || expiresAt <= new Date()) return undefined
    const existing = await client.query<{ readonly id: string; readonly actionKey: string; readonly normalizedPayload: string; readonly activatedAt: Date | null; readonly memberId: string; readonly sourceKind: string | null }>(`SELECT id,action_key AS "actionKey",normalized_payload AS "normalizedPayload",activated_at AS "activatedAt",member_id AS "memberId",source_kind AS "sourceKind"
      FROM discord_interaction_action_bindings WHERE source_outbox_id=$1 AND purpose=$2 FOR UPDATE`, [input.outboxId, action.purpose])
    const row = existing.rows[0]
    if (row) {
      if (row.normalizedPayload !== normalizedPayload || row.memberId !== input.memberId || row.sourceKind !== 'dm_component') return undefined
      if (!row.activatedAt) await client.query(`UPDATE discord_interaction_action_bindings SET expires_at=$3
        WHERE id=$1 AND source_outbox_id=$2 AND activated_at IS NULL`, [row.id, input.outboxId, expiresAt])
      prepared.push({ bindingId: row.id, actionKey: row.actionKey, purpose: action.purpose, label: action.label, style: action.style })
      continue
    }
    const bindingId = randomUUID(); const actionKey = randomUUID()
    const inserted = await client.query(`INSERT INTO discord_interaction_action_bindings (id,member_id,action_key,normalized_payload,purpose,source_kind,source_outbox_id,expires_at)
      VALUES ($1,$2,$3,$4,$5,'dm_component',$6,$7) ON CONFLICT (source_outbox_id,purpose) WHERE source_outbox_id IS NOT NULL DO NOTHING`, [bindingId, input.memberId, actionKey, normalizedPayload, action.purpose, input.outboxId, expiresAt])
    if (inserted.rowCount !== 1) return undefined
    prepared.push({ bindingId, actionKey, purpose: action.purpose, label: action.label, style: action.style })
  }
  return prepared
}

/** The notification worker owns the preference -> outbox -> binding lock order. */
export async function activateOutboxActionBindings(client: PoolClient, input: {
  readonly outboxId: string
  readonly memberId: string
  readonly deliveryGeneration: number
  readonly channelId: string
  readonly messageId: string
}): Promise<boolean> {
  const expected = await client.query<{ readonly count: string }>('SELECT count(*) AS count FROM discord_interaction_action_bindings WHERE source_outbox_id=$1', [input.outboxId])
  const active = await client.query(`UPDATE discord_interaction_action_bindings b SET message_id=$4,channel_id=$3,activated_at=clock_timestamp()
    WHERE b.source_outbox_id=$1 AND b.member_id=$2 AND b.activated_at IS NULL AND b.consumed_at IS NULL AND b.expires_at > clock_timestamp()
      AND b.normalized_payload::jsonb ->> 'deliveryGeneration'=$5::text`, [input.outboxId, input.memberId, input.channelId, input.messageId, input.deliveryGeneration])
  const total = Number(expected.rows[0]?.count ?? 0)
  if (active.rowCount !== total || active.rowCount === 0) throw new Error('Unable to activate all outbox action bindings.')
  return true
}
