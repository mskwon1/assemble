import { discordOutcome, transaction } from '../../observability/discord.server.js'
import type { PoolClient } from 'pg'
import { createDiscordClient, type DiscordClient } from './discord-client.js'
import { discordProviderBlocked, recordDiscordProviderFailure } from './service.js'

export async function syncRecruitmentCards(client: PoolClient, discord: DiscordClient = createDiscordClient(), signal?: AbortSignal): Promise<number> {
  if (!discord.updateInviteCard || await discordProviderBlocked(client)) return 0
  let edited = 0
  for (let i = 0; i < 5 && !signal?.aborted; i++) {
    // Commit the short lease before Discord can change the message. After a crash the next worker reads the original again.
    const result = await client.query<{ id: string; channelId: string; messageId: string; status: string; lease: string }>(`WITH due AS (
        SELECT n.id,n.final_channel_id AS "channelId",n.final_message_id AS "messageId",s.status
        FROM notification_outbox n JOIN events e ON n.semantic_key='event:' || e.id::text
        JOIN discord_delivery_preferences d ON d.member_id=n.resolved_recipient_member_id AND d.consent_at IS NOT NULL AND d.confirmed_at IS NOT NULL AND d.generation=n.resolved_delivery_generation
        JOIN members m ON m.id=d.member_id AND m.workspace_id=e.workspace_id AND m.status='active'
        LEFT JOIN event_schedule_proposals p ON p.id=e.current_proposal_id
        CROSS JOIN LATERAL (SELECT count(*) AS n FROM event_participations ep WHERE ep.event_id=e.id AND ep.left_at IS NULL) seats
        CROSS JOIN LATERAL (SELECT (CASE WHEN e.phase='cancelled' THEN '모집 취소'
          WHEN e.recruitment_status='closed' OR seats.n>=e.capacity OR (e.phase='final' AND p.starts_at<=now()) THEN '모집 마감'
          WHEN e.phase='final' THEN '추가 모집 중' ELSE '모집 중' END) || ' · ' || seats.n || '/' || e.capacity || '명' AS status) s
        WHERE n.kind='recruitment-invitation.v1' AND n.state='delivered' AND n.final_channel_id IS NOT NULL AND n.final_message_id IS NOT NULL
          AND (n.recruitment_card_retry_at IS NULL OR n.recruitment_card_retry_at<=now()) AND n.recruitment_card_state IS DISTINCT FROM s.status
        ORDER BY n.sent_at,n.id LIMIT 1 FOR UPDATE OF n SKIP LOCKED)
      UPDATE notification_outbox n SET recruitment_card_state=NULL,recruitment_card_retry_at=now()+interval '60 seconds'
      FROM due WHERE n.id=due.id RETURNING due.*,n.recruitment_card_retry_at::text AS lease`)
    const card = result.rows[0]
    if (!card) break
    const updated = await discord.updateInviteCard({ channelId: card.channelId, messageId: card.messageId, status: card.status, signal })
    await transaction(client, async () => {
      if (updated.ok) {
        const completed = await client.query('UPDATE notification_outbox SET recruitment_card_state=$2,recruitment_card_retry_at=NULL WHERE id=$1 AND recruitment_card_retry_at=$3::timestamptz', [card.id, card.status, card.lease])
        edited += completed.rowCount ?? 0
      } else {
        if (updated.failure.code === 'unauthorized' || updated.failure.code === 'rate-limited' && updated.failure.global) await recordDiscordProviderFailure(client, updated.failure)
        const failed = await client.query("UPDATE notification_outbox SET recruitment_card_state=NULL,recruitment_card_retry_at=CASE WHEN $2 THEN 'infinity'::timestamptz ELSE now()+make_interval(secs=>$3) END WHERE id=$1 AND recruitment_card_retry_at=$4::timestamptz",
          [card.id, Boolean(updated.missing), Math.max(5, updated.failure.retryAfterSeconds ?? 60), card.lease])
        if (failed.rowCount === 1) discordOutcome(client, 'recruitment_card',
          updated.missing || updated.failure.code === 'unauthorized' || updated.failure.code === 'forbidden' ? 'attention' : 'retry', updated.failure.code)
      }
    })
    if (!updated.ok && (updated.failure.code === 'rate-limited' || updated.failure.code === 'unauthorized')) break
  }
  return edited
}
