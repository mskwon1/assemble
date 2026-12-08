import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { enqueueNotification } from '../notifications/service.js'
import { EventError, activeMember, existingCommand, saveResult, stablePayload, withEventTransaction, type EventCommandContext } from './internal/command.server.js'
import { fenceOlderHostChangedJobs, fenceTransferRequestJobs } from './internal/transfer-transitions.server.js'
import { lockedEvent, type EventPhase } from './service.js'

const noticeLifetimeMilliseconds = 24 * 60 * 60 * 1000

export type HostTransferStatus = 'pending' | 'accepted' | 'rejected'
export type HostTransferCommandResult = { readonly eventId: string; readonly transferId: string; readonly status: HostTransferStatus }
export type HostTransferView = {
  readonly status: 'current' | 'stale'
  readonly eventId: string
  readonly transferId: string
  readonly gameName: string | null
  readonly fromHost: { readonly memberId: string; readonly displayName: string }
  readonly target: { readonly participationId: string; readonly memberId: string; readonly displayName: string }
  readonly transferStatus: 'pending' | 'accepted' | 'rejected' | 'superseded' | 'cancelled'
  readonly phase: EventPhase
  readonly recruitmentStatus: 'open' | 'closed'
  readonly canRespond: boolean
}
export type HostTransferLookup = HostTransferView | { readonly status: 'forbidden' } | undefined
export type HostTransferRequestListItem = { readonly eventId: string; readonly transferId: string; readonly createdAt: string; readonly gameName: string | null; readonly fromDisplayName: string }

function appPool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = appPool(); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }

export async function requestHostTransfer(input: { readonly commandId: string; readonly eventId: string; readonly targetParticipationId: string }, context: EventCommandContext): Promise<HostTransferCommandResult> {
  return withEventTransaction(context, async (client) => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const replay = await existingCommand<HostTransferCommandResult>(client, context, input.commandId, 'host-transfer-request', stablePayload({ eventId: input.eventId, targetParticipationId: input.targetParticipationId }))
    if (replay) return replay
    if (event.phase === 'cancelled') throw new EventError('Cancelled events cannot transfer host.')
    if (event.hostMemberId !== context.actorMemberId) throw new EventError('Only the host can transfer the event.')
    const target = await client.query<{ readonly memberId: string; readonly generation: number | null }>(`SELECT p.member_id AS "memberId",d.generation FROM event_participations p
      JOIN members m ON m.id=p.member_id AND m.status='active' LEFT JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL
      WHERE p.id=$1 AND p.event_id=$2 AND p.left_at IS NULL FOR KEY SHARE OF p,m`, [input.targetParticipationId, event.id])
    if (target.rowCount !== 1 || target.rows[0]!.memberId === context.actorMemberId) throw new EventError('Transfer target must be another current participant.')
    const replaced = await client.query<{ readonly id: string }>("UPDATE event_host_transfers SET status='superseded',resolved_at=now() WHERE event_id=$1 AND status='pending' RETURNING id", [event.id])
    for (const transfer of replaced.rows) await fenceTransferRequestJobs(client, transfer.id, 'superseded')
    const created = await client.query<{ readonly id: string }>('INSERT INTO event_host_transfers (event_id,from_member_id,to_participation_id) VALUES ($1,$2,$3) RETURNING id', [event.id, context.actorMemberId, input.targetParticipationId])
    const transferId = created.rows[0]!.id
    const targetRow = target.rows[0]!
    if (targetRow.generation !== null) await enqueueNotification(client, { kind: 'host-transfer-request.v1', payloadVersion: 1, payload: { eventId: event.id, transferId, toParticipationId: input.targetParticipationId }, semanticKey: `transfer:${transferId}`, recipientKey: `member:${targetRow.memberId}`, recipientMemberId: targetRow.memberId, deliveryGeneration: targetRow.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) })
    const result = { eventId: event.id, transferId, status: 'pending' as const }
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}

export async function respondHostTransfer(input: { readonly commandId: string; readonly eventId: string; readonly transferId: string; readonly answer: 'accept' | 'reject' }, context: EventCommandContext): Promise<HostTransferCommandResult> {
  return withEventTransaction(context, async (client) => {
    const event = await lockedEvent(client, input.eventId, context.actorMemberId)
    const replay = await existingCommand<HostTransferCommandResult>(client, context, input.commandId, 'host-transfer-response', stablePayload({ answer: input.answer, eventId: input.eventId, transferId: input.transferId }))
    if (replay) return replay
    const transfer = await client.query<{ readonly fromMemberId: string; readonly targetMemberId: string; readonly targetParticipationId: string; readonly status: string }>(`SELECT t.from_member_id AS "fromMemberId",p.member_id AS "targetMemberId",t.to_participation_id AS "targetParticipationId",t.status
      FROM event_host_transfers t JOIN event_participations p ON p.id=t.to_participation_id WHERE t.id=$1 AND t.event_id=$2 FOR UPDATE`, [input.transferId, event.id])
    const row = transfer.rows[0]
    if (!row || row.status !== 'pending' || event.phase === 'cancelled' || row.fromMemberId !== event.hostMemberId || row.targetMemberId !== context.actorMemberId) throw new EventError('Host transfer is no longer available.')
    const current = await client.query('SELECT 1 FROM event_participations WHERE id=$1 AND event_id=$2 AND member_id=$3 AND left_at IS NULL FOR KEY SHARE', [row.targetParticipationId, event.id, context.actorMemberId])
    if (current.rowCount !== 1) throw new EventError('Host transfer is no longer available.')
    await client.query("UPDATE event_host_transfers SET status=$2,resolved_at=now() WHERE id=$1", [input.transferId, input.answer === 'accept' ? 'accepted' : 'rejected'])
    await fenceTransferRequestJobs(client, input.transferId, input.answer === 'accept' ? 'accepted' : 'rejected')
    if (input.answer === 'accept') {
      await client.query('UPDATE events SET host_member_id=$2,updated_at=now() WHERE id=$1', [event.id, context.actorMemberId])
      await fenceOlderHostChangedJobs(client, event.id, input.transferId)
      const recipients = await client.query<{ readonly participationId: string; readonly memberId: string; readonly generation: number }>(`SELECT p.id AS "participationId",p.member_id AS "memberId",d.generation FROM event_participations p
        JOIN discord_delivery_preferences d ON d.member_id=p.member_id AND d.consent_at IS NOT NULL WHERE p.event_id=$1 AND p.left_at IS NULL`, [event.id])
      for (const recipient of recipients.rows) await enqueueNotification(client, { kind: 'host-changed.v1', payloadVersion: 1, payload: { eventId: event.id, transferId: input.transferId, recipientParticipationId: recipient.participationId }, semanticKey: `transfer:${input.transferId}:participation:${recipient.participationId}`, recipientKey: `member:${recipient.memberId}`, recipientMemberId: recipient.memberId, deliveryGeneration: recipient.generation, scheduledAt: new Date(), expiresAt: new Date(Date.now() + noticeLifetimeMilliseconds) })
    }
    const result = { eventId: event.id, transferId: input.transferId, status: input.answer === 'accept' ? 'accepted' as const : 'rejected' as const }
    await saveResult(client, context.actorMemberId, input.commandId, result)
    return result
  })
}

export async function getHostTransfer(actorMemberId: string, input: { readonly eventId: string; readonly transferId: string }): Promise<HostTransferLookup> {
  return withPool(async (client) => {
    await activeMember(client, actorMemberId)
    const result = await client.query<{ readonly eventId: string; readonly transferId: string; readonly gameName: string | null; readonly currentHostMemberId: string; readonly fromMemberId: string; readonly fromDisplayName: string; readonly targetParticipationId: string; readonly targetMemberId: string; readonly targetDisplayName: string; readonly transferStatus: HostTransferView['transferStatus']; readonly phase: EventPhase; readonly recruitmentStatus: 'open' | 'closed'; readonly cancelled: boolean; readonly targetCurrent: boolean }>(`SELECT e.id AS "eventId",t.id AS "transferId",g.name AS "gameName",e.host_member_id AS "currentHostMemberId",t.from_member_id AS "fromMemberId",from_member.display_name AS "fromDisplayName",t.to_participation_id AS "targetParticipationId",target.member_id AS "targetMemberId",target_member.display_name AS "targetDisplayName",t.status AS "transferStatus",e.phase,e.recruitment_status AS "recruitmentStatus",e.phase='cancelled' AS cancelled,target.left_at IS NULL AS "targetCurrent"
      FROM event_host_transfers t JOIN events e ON e.id=t.event_id JOIN game_catalog g ON g.app_id=e.game_app_id JOIN members from_member ON from_member.id=t.from_member_id JOIN event_participations target ON target.id=t.to_participation_id JOIN members target_member ON target_member.id=target.member_id WHERE t.id=$1 AND t.event_id=$2 AND e.removed_at IS NULL AND e.workspace_id=(SELECT workspace_id FROM members WHERE id=$3)`, [input.transferId, input.eventId, actorMemberId])
    const row = result.rows[0]
    if (!row) return undefined
    if (actorMemberId !== row.currentHostMemberId && actorMemberId !== row.targetMemberId) return { status: 'forbidden' }
    const canRespond = actorMemberId === row.targetMemberId && row.transferStatus === 'pending' && row.fromMemberId === row.currentHostMemberId && row.targetCurrent && !row.cancelled
    const status = canRespond || (actorMemberId === row.currentHostMemberId && row.transferStatus === 'pending' && !row.cancelled) ? 'current' : 'stale'
    return { status, eventId: row.eventId, transferId: row.transferId, gameName: row.gameName, fromHost: { memberId: row.fromMemberId, displayName: row.fromDisplayName }, target: { participationId: row.targetParticipationId, memberId: row.targetMemberId, displayName: row.targetDisplayName }, transferStatus: row.transferStatus, phase: row.phase, recruitmentStatus: row.recruitmentStatus, canRespond }
  })
}

export async function listHostTransferRequests(actorMemberId: string): Promise<readonly HostTransferRequestListItem[]> {
  return withPool(async (client) => { await activeMember(client, actorMemberId); return (await client.query<{ readonly eventId: string; readonly transferId: string; readonly createdAt: Date; readonly gameName: string | null; readonly fromDisplayName: string }>(`SELECT e.id AS "eventId",t.id AS "transferId",t.created_at AS "createdAt",g.name AS "gameName",m.display_name AS "fromDisplayName" FROM event_host_transfers t
    JOIN events e ON e.id=t.event_id JOIN event_participations p ON p.id=t.to_participation_id JOIN game_catalog g ON g.app_id=e.game_app_id JOIN members m ON m.id=t.from_member_id
    WHERE p.member_id=$1 AND p.left_at IS NULL AND t.status='pending' AND t.from_member_id=e.host_member_id AND e.phase <> 'cancelled' ORDER BY t.created_at DESC`, [actorMemberId])).rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }))
  })
}
