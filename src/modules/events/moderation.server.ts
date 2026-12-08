import type { PoolClient } from 'pg'
import { playPeriodLabel } from './play-period-label.js'
import { applyEventCancellation, type EventPhase, type EventRow } from './service.js'
import { EventError, existingCommand, saveResult, stablePayload, withEventRead, withEventTransaction, type EventCommandContext } from './internal/command.server.js'

export type ManagedState = 'active' | 'cancelled' | 'removed'
export type ManagedRecruitment = {
  id: string
  gameName: string | null
  hostName: string
  phase: EventPhase
  createdAt: string
  periodLabel: string
  handledAt: string | null
  handledBy: string | null
}

async function adminWorkspace(client: PoolClient, actor: string): Promise<number> {
  const row = await client.query<{ workspaceId: number }>(`SELECT m.workspace_id AS "workspaceId" FROM members m
    WHERE m.id=$1 AND m.status='active' AND m.role='admin' FOR SHARE OF m`, [actor])
  if (!row.rowCount) throw new EventError('An active administrator is required.')
  return row.rows[0]!.workspaceId
}

export async function listManagedRecruitments(input: { state: ManagedState; page: number }, context: EventCommandContext) {
  return withEventRead(context, async client => {
    const workspace = await adminWorkspace(client, context.actorMemberId)
    const filter = { active: "e.phase <> 'cancelled'", cancelled: "e.phase = 'cancelled' AND e.removed_at IS NULL", removed: 'e.removed_at IS NOT NULL' }[input.state]
    const limit = 25
    const result = await client.query<Omit<ManagedRecruitment,'createdAt'|'periodLabel'|'handledAt'> & {
      createdAt: Date; handledAt: Date | null; periodKind: 'undecided'|'day'|'week'|'month'; startsAt: Date | null; endsAt: Date | null
    }>(`SELECT e.id,g.name AS "gameName",h.display_name AS "hostName",e.phase,e.created_at AS "createdAt",
        e.period_kind AS "periodKind", e.period_starts_at AS "startsAt", e.period_ends_at AS "endsAt",
        COALESCE(e.removed_at,e.cancelled_at) AS "handledAt", COALESCE(remover.display_name,canceller.display_name) AS "handledBy"
      FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id JOIN members h ON h.id=e.host_member_id
      LEFT JOIN event_cancellations c ON c.event_id=e.id LEFT JOIN members canceller ON canceller.id=c.cancelled_by_member_id
      LEFT JOIN members remover ON remover.id=e.removed_by_member_id
      WHERE e.workspace_id=$1 AND ${filter}
      ORDER BY e.created_at DESC,e.id DESC LIMIT $2 OFFSET $3`, [workspace, limit+1, (input.page-1)*limit])
    return {
      items: result.rows.slice(0,limit).map(({ createdAt, periodKind, startsAt, endsAt, handledAt, ...row }): ManagedRecruitment => ({
        ...row, createdAt: createdAt.toISOString(), handledAt: handledAt?.toISOString() ?? null,
        periodLabel: playPeriodLabel(periodKind === 'undecided' ? {kind:periodKind} : {kind:periodKind,startsAt:startsAt!,endsAt:endsAt!}),
      })),
      hasNext: result.rows.length > limit,
    }
  })
}

export async function moderateRecruitment(input: { action: 'cancel' | 'remove'; eventId: string; commandId: string }, context: EventCommandContext) {
  return withEventTransaction(context, async client => {
    const actor = context.actorMemberId
    const workspace = await adminWorkspace(client, actor)
    const target = await client.query<Pick<EventRow, 'id'|'phase'|'currentProposalId'> & { removed: boolean }>(
      `SELECT id, phase, current_proposal_id AS "currentProposalId", removed_at IS NOT NULL AS removed
       FROM events WHERE id=$1 AND workspace_id=$2 FOR UPDATE`, [input.eventId, workspace])
    const event = target.rows[0]
    if (!event) throw new EventError('Event is unavailable.')
    const replay = await existingCommand<{eventId: string}>(client,context,input.commandId,'admin-'+input.action,stablePayload({eventId:event.id}))
    if (replay) return replay
    if (event.phase !== 'cancelled') await applyEventCancellation(client,event,actor)
    if (input.action === 'remove' && !event.removed) {
      await client.query('UPDATE events SET removed_at=now(), removed_by_member_id=$2 WHERE id=$1',[event.id,actor])
      await client.query(`UPDATE invitations v SET revoked_at=now() FROM guild_recruitment_invites g
        WHERE g.event_id=$1 AND v.id=g.invitation_id AND v.revoked_at IS NULL AND v.consumed_at IS NULL`,[event.id])
      await client.query(`UPDATE discord_recruitment_announcements SET next_attempt_at=now()
        WHERE event_id=$1 AND message_id IS NOT NULL AND error_code IS NULL`,[event.id])
      await client.query(`UPDATE discord_channel_status_bindings SET next_attempt_at=now()
        WHERE event_id=$1 AND message_id IS NOT NULL AND sync_state='succeeded'`,[event.id])
    }
    const result = {eventId:event.id}
    await saveResult(client,actor,input.commandId,result)
    return result
  })
}
