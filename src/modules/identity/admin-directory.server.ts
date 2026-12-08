import type { PoolClient } from 'pg'
import { adminWorkspace } from './admin-workspace.server.js'
import { withEventRead, type EventCommandContext } from '../events/internal/command.server.js'

export type DirectoryTab = 'members' | 'links' | 'recruitment'
export type DirectoryQuery = { tab: DirectoryTab; page: number; query: string; status?: string }
export type MemberRow = {
  id: string; name: string; image: string | null; role: string; status: string; createdAt: string
}
export type JoinLinkRow = {
  id: string; joinedCount: number; kind: 'shared' | 'general' | 'self' | 'admin' | 'recruitment'; issuer: string | null; target: string | null
  game: string | null; createdAt: string; expiresAt: string; revokedAt: string | null; consumedAt: string | null
}
export type RecruitmentRow = {
  id: string; eventId: string; channel: 'link' | 'dm'; target: string; game: string; issuer: string | null
  createdAt: string; state: string; participation: 'current' | 'left' | 'none'; removed: boolean
}

const members = `SELECT m.id, m.display_name AS name, m.profile_image_url AS image, m.role, m.status, m.status AS bucket, m.created_at AS "createdAt"
  FROM members m WHERE m.workspace_id=$1`

const links = `SELECT i.id, i.joined_count AS "joinedCount", i.created_at AS "createdAt", i.expires_at AS "expiresAt",
    i.revoked_at AS "revokedAt", i.consumed_at AS "consumedAt", issuer.display_name AS issuer,
    CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.consumed_at IS NOT NULL THEN 'used'
      WHEN i.expires_at <= now() THEN 'expired' ELSE 'available' END AS bucket,
    CASE WHEN i.admin_subject IS NOT NULL THEN 'admin' WHEN i.self_join_subject IS NOT NULL THEN 'self'
      WHEN i.guild_recruitment_only THEN 'recruitment' WHEN i.server_shared THEN 'shared' ELSE 'general' END AS kind,
    COALESCE(consumer.display_name, CASE WHEN e.id IS NOT NULL THEN COALESCE(g.display_name,i.replaced_target_name) END, named.display_name) AS target, catalog.name AS game
  FROM invitations i
  LEFT JOIN members issuer ON issuer.id=i.issued_by_member_id AND issuer.workspace_id=i.workspace_id
  LEFT JOIN members consumer ON consumer.auth_user_id=i.consumed_by_user_id AND consumer.workspace_id=i.workspace_id
  LEFT JOIN members named ON named.discord_subject=COALESCE(i.self_join_subject,i.admin_subject) AND named.workspace_id=i.workspace_id
  LEFT JOIN guild_recruitment_invites g ON g.invitation_id=i.id
  LEFT JOIN events e ON e.id=COALESCE(g.event_id,i.replaced_event_id) AND e.workspace_id=i.workspace_id
  LEFT JOIN game_catalog catalog ON catalog.app_id=e.game_app_id
  WHERE i.workspace_id=$1`

// One row per recorded delivery or shared recruitment link, independent of participation grants.
const recruitment = `WITH attempts AS (
    SELECT n.id, e.id AS event_id, m.id AS member_id, m.display_name AS target, 'dm' AS channel,
      CASE WHEN pg_input_is_valid(n.payload,'jsonb') THEN n.payload::jsonb->>'hostMemberId' END AS issuer_id,
      n.created_at, n.state
    FROM events e JOIN notification_outbox n ON n.kind='recruitment-invitation.v1' AND n.semantic_key='event:'||e.id::text
    JOIN members m ON m.id=n.resolved_recipient_member_id AND m.workspace_id=e.workspace_id
    WHERE e.workspace_id=$1
    UNION ALL
    SELECT i.id, e.id, m.id, COALESCE(m.display_name,g.display_name,i.replaced_target_name), 'link', i.issued_by_member_id::text, i.created_at,
      CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.consumed_at IS NOT NULL THEN 'linked'
        WHEN i.expires_at<=now() THEN 'expired' ELSE 'issued' END
    FROM invitations i LEFT JOIN guild_recruitment_invites g ON g.invitation_id=i.id
    JOIN events e ON e.id=COALESCE(g.event_id,i.replaced_event_id) AND e.workspace_id=i.workspace_id
    LEFT JOIN members m ON m.discord_subject=COALESCE(g.subject,i.replaced_target_subject) AND m.workspace_id=e.workspace_id
    WHERE e.workspace_id=$1
  )
  SELECT a.id, a.event_id AS "eventId", a.channel, a.target, COALESCE(c.name,'이름 없는 게임') AS game,
    sender.display_name AS issuer, a.created_at AS "createdAt", a.state, e.removed_at IS NOT NULL AS removed,
    p.participation AS bucket, p.participation AS participation
  FROM attempts a JOIN events e ON e.id=a.event_id JOIN game_catalog c ON c.app_id=e.game_app_id
  LEFT JOIN members sender ON sender.id::text=a.issuer_id AND sender.workspace_id=e.workspace_id
  CROSS JOIN LATERAL (SELECT COALESCE((SELECT CASE WHEN ep.left_at IS NULL THEN 'current' ELSE 'left' END
    FROM event_participations ep WHERE ep.event_id=e.id AND ep.member_id=a.member_id
    ORDER BY ep.joined_at DESC,ep.id DESC LIMIT 1),'none') AS participation) p`

async function pageOf<T>(client: PoolClient, workspaceId: number, input: DirectoryQuery, source: string, searchable: string) {
  const pageSize = 25
  const result = await client.query<{ total: number; counts: Record<string,number>; items: T[] }>(`
    WITH records AS (${source}), matches AS (
      SELECT * FROM records WHERE $2::text='' OR strpos(lower(${searchable}), lower($2))>0
    ), filtered AS (
      SELECT * FROM matches WHERE $5::text='' OR bucket=$5
    ), page AS (
      SELECT * FROM filtered ORDER BY "createdAt" DESC,id DESC LIMIT $3 OFFSET $4
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT jsonb_object_agg(bucket,n) FROM (SELECT bucket,count(*)::int AS n FROM matches GROUP BY bucket) summary),'{}'::jsonb) AS counts,
      COALESCE((SELECT jsonb_agg(to_jsonb(page)-'bucket' ORDER BY "createdAt" DESC,id DESC) FROM page),'[]'::jsonb) AS items`,
  [workspaceId, input.query, pageSize, (input.page-1)*pageSize, input.status ?? ''])
  return { ...result.rows[0]!, pageSize }
}

export async function readAdminDirectory(input: DirectoryQuery, context: EventCommandContext) {
  return withEventRead(context, async client => {
    const workspace = await adminWorkspace(client, context.actorMemberId)
    switch (input.tab) {
      case 'members': return { tab: 'members' as const, ...await pageOf<MemberRow>(client,workspace,input,members,'name') }
      case 'links': return { tab: 'links' as const, ...await pageOf<JoinLinkRow>(client,workspace,input,links,"concat_ws(' ',target,issuer,game)") }
      case 'recruitment': return { tab: 'recruitment' as const, ...await pageOf<RecruitmentRow>(client,workspace,input,recruitment,"concat_ws(' ',target,issuer,game)") }
    }
  })
}
