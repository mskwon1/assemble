import type { PoolClient } from 'pg'

const recoverableStates = "('scheduled','leased','retry_wait','paused_readiness','paused_provider','blocked_unsupported_kind')"

export async function fenceTransferRequestJobs(client: PoolClient, transferId: string, reason: string): Promise<void> {
  await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code=$2,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
    WHERE kind='host-transfer-request.v1' AND semantic_key=$1 AND state IN ${recoverableStates}`, [`transfer:${transferId}`, reason])
}

export async function fenceOlderHostChangedJobs(client: PoolClient, eventId: string, exceptTransferId: string): Promise<void> {
  await client.query(`UPDATE notification_outbox SET state='cancelled',failure_code='host_changed',lease_token=NULL,lease_expires_at=NULL,updated_at=now()
    WHERE kind='host-changed.v1' AND payload::jsonb ->> 'eventId'=$1 AND payload::jsonb ->> 'transferId' <> $2 AND state IN ${recoverableStates}`, [eventId, exceptTransferId])
}

export async function cancelPendingHostTransfers(client: PoolClient, eventId: string, reason: string): Promise<void> {
  const pending = await client.query<{ readonly id: string }>("UPDATE event_host_transfers SET status='cancelled',resolved_at=now() WHERE event_id=$1 AND status='pending' RETURNING id", [eventId])
  for (const transfer of pending.rows) await fenceTransferRequestJobs(client, transfer.id, reason)
}

export async function cancelPendingHostTransfersForParticipation(client: PoolClient, input: { readonly eventId: string; readonly participationId: string; readonly reason: string }): Promise<void> {
  const pending = await client.query<{ readonly id: string }>("UPDATE event_host_transfers SET status='cancelled',resolved_at=now() WHERE event_id=$1 AND to_participation_id=$2 AND status='pending' RETURNING id", [input.eventId, input.participationId])
  for (const transfer of pending.rows) await fenceTransferRequestJobs(client, transfer.id, input.reason)
}
