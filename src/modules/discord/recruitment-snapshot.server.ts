import type { PoolClient } from 'pg'
import type { SteamPrice } from '../games/store-price.js'
import type { ChannelStatusPhase } from '../discord-channel-status/types.js'
import type { PublicRecruitment } from './public-recruitment-card.js'

type CardData = Omit<PublicRecruitment, 'participantCount'> & {
  phase: ChannelStatusPhase
  officialUrl: string | null
  price: SteamPrice | null
  priceCheckedAt: Date | null
  deadlineAt: Date | null
  roundId: string | null
}

export async function recruitmentCardData(client: PoolClient, eventId: string): Promise<CardData | undefined> {
  const result = await client.query<CardData>(`SELECT g.name,e.removed_at IS NOT NULL AS removed,h.display_name AS "hostName",g.app_id AS "appId",g.image_url AS "imageUrl",
    CASE WHEN a.share_description THEN e.description END AS description,
    e.recruitment_mode AS mode,e.minimum,e.capacity,e.phase,e.recruitment_status AS status,p.starts_at AS "finalStart",
    e.period_kind AS "periodKind",e.period_starts_at AS "startsAt",e.period_ends_at AS "endsAt",e.duration_minutes AS "durationMinutes",
    g.official_url AS "officialUrl",g.kr_price AS price,g.kr_price_checked_at AS "priceCheckedAt",r.deadline_at AS "deadlineAt",r.id AS "roundId"
    FROM events e JOIN members h ON h.id=e.host_member_id AND h.workspace_id=e.workspace_id
    JOIN game_catalog g ON g.app_id=e.game_app_id LEFT JOIN discord_recruitment_announcements a ON a.event_id=e.id
    LEFT JOIN availability_rounds r ON r.id=e.current_round_id
    LEFT JOIN event_schedule_proposals p ON p.id=e.current_proposal_id AND p.status='final' WHERE e.id=$1`, [eventId])
  return result.rows[0]
}

export async function recruitmentParticipantSubjects(client: PoolClient, eventId: string): Promise<string[]> {
  const participants = await client.query<{ subject: string }>(`SELECT m.discord_subject AS subject FROM events e
    JOIN event_participations ep ON ep.event_id=e.id AND ep.left_at IS NULL
    JOIN members m ON m.id=ep.member_id AND m.workspace_id=e.workspace_id
    WHERE e.id=$1 ORDER BY (ep.member_id=e.host_member_id) DESC,ep.joined_at,ep.id`, [eventId])
  return participants.rows.map(p => p.subject)
}
