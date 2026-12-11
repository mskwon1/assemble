import { guildIconUrl } from '../../lib/guild-icon.js'
import { nextDiscordProfileDay } from '../discord/member-profile-day.server.js'
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { adminWorkspace } from './admin-workspace.server.js'
import { lookupGuildPerson } from '../discord/guild-members.server.js'

const invitationLifetimeMilliseconds = 7 * 24 * 60 * 60 * 1000
const intentLifetimeMilliseconds = 10 * 60 * 1000

export type ActiveMember = {
  readonly authUserId: string
  readonly displayName: string
  readonly id: string
  readonly discordSubject: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
  readonly workspaceId: number
  readonly workspaceName: string
}

export class IdentityError extends Error {}
export class DiscordMembershipRequired extends IdentityError {}
export class DiscordLookupUnavailable extends IdentityError {}
export class EnrollmentUnavailable extends IdentityError {}
export class EnrollmentAccountMismatch extends IdentityError {}
export class InactiveMember extends IdentityError {}
export class PartyUnavailable extends IdentityError {}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return withPool(async client => {
    await client.query('BEGIN')
    try {
      const result = await operation(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}

function sharedToken(id: string): string {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new IdentityError('Shared invitation configuration is unavailable.')
  const signature = createHmac('sha256', secret).update('assemble:server-shared:v1:' + id).digest('base64url')
  return `s1.${id}.${signature}`
}

function signedSharedId(token: string): string | null {
  const match = /^s1\.([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.[A-Za-z0-9_-]{43}$/.exec(token)
  if (!match || match[0] !== token) return null
  const id = match[1]!
  return timingSafeEqual(Buffer.from(token), Buffer.from(sharedToken(id))) ? id : null
}

async function insertInvitation(client: PoolClient, workspaceId: number, issuerId: string | null, serverShared = false) {
  const id = randomUUID()
  const token = serverShared ? sharedToken(id) : randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + invitationLifetimeMilliseconds)
  await client.query(
    'INSERT INTO invitations (id,workspace_id,token_hash,expires_at,issued_by_member_id,server_shared) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, workspaceId, hashToken(token), expiresAt, issuerId, serverShared])
  return { id, token, expiresAt: expiresAt.toISOString() }
}

export async function createInvitation(actorMemberId: string, serverShared = false) {
  return transaction(async client => {
    const workspaceId = await adminWorkspace(client, actorMemberId)
    return insertInvitation(client, workspaceId, actorMemberId, serverShared)
  })
}

export async function readSharedInvitation(invitationId: string, actorMemberId: string): Promise<string> {
  return transaction(async client => {
    const workspaceId = await adminWorkspace(client, actorMemberId)
    const result = await client.query<{ id: string }>(
      `SELECT id FROM invitations WHERE id=$1 AND workspace_id=$2 AND server_shared
       AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR SHARE`,
      [invitationId, workspaceId])
    if (!result.rows[0]) throw new IdentityError('Shared invitation is unavailable.')
    return sharedToken(result.rows[0].id)
  })
}

export async function createBootstrapInvitation(workspaceId: number) {
  return transaction(async client => {
    const workspace = await client.query('SELECT id FROM guild_workspaces WHERE id=$1 FOR UPDATE', [workspaceId])
    if (!workspace.rowCount) throw new IdentityError('Workspace is unavailable.')
    const admin = await client.query("SELECT 1 FROM members WHERE workspace_id=$1 AND role='admin' AND status='active' LIMIT 1", [workspaceId])
    if (admin.rowCount) throw new IdentityError('Bootstrap invitations are unavailable after an administrator exists.')
    return insertInvitation(client, workspaceId, null)
  })
}

export async function revokeInvitation(invitationId: string, actorMemberId: string): Promise<void> {
  await transaction(async client => {
    const workspaceId = await adminWorkspace(client, actorMemberId)
    const result = await client.query('UPDATE invitations SET revoked_at=now() WHERE id=$1 AND workspace_id=$2 AND consumed_at IS NULL AND revoked_at IS NULL', [invitationId, workspaceId])
    if (result.rowCount !== 1) throw new IdentityError('Invitation is not available to revoke.')
  })
}

export async function redeemedRecruitmentForMember(token: string, memberId: string): Promise<string | undefined> {
  return withPool(async client => (await client.query<{ eventId: string }>(
    `SELECT g.event_id AS "eventId" FROM invitations v JOIN guild_workspaces w ON w.id=v.workspace_id
     JOIN guild_recruitment_invites g ON g.invitation_id=v.id AND g.guild_id=w.guild_id
     JOIN events e ON e.id=g.event_id AND e.workspace_id=w.id AND e.removed_at IS NULL
     JOIN members m ON m.auth_user_id=v.consumed_by_user_id AND m.discord_subject=g.subject AND m.workspace_id=w.id
     JOIN members viewer ON viewer.auth_user_id=m.auth_user_id AND viewer.discord_subject=m.discord_subject
     WHERE v.token_hash=$1 AND viewer.id=$2 AND viewer.status='active' AND m.status='active' AND v.consumed_at IS NOT NULL AND v.revoked_at IS NULL`, [hashToken(token), memberId])).rows[0]?.eventId)
}

async function findAvailableInvitation(client: PoolClient, token: string, lock: boolean) {
  return (await client.query<{ id: string; guildId: string | null; iconHash: string | null; workspaceName: string | null; eventId: string | null; selfJoin: boolean; sharedWorkspaceId: number | null }>(
    `SELECT v.id,w.guild_id AS "guildId",w.icon_hash AS "iconHash",NULLIF(NULLIF(w.name,w.guild_id),'') AS "workspaceName",g.event_id AS "eventId",v.self_join_subject IS NOT NULL AS "selfJoin",CASE WHEN v.server_shared THEN w.id END AS "sharedWorkspaceId" FROM invitations v JOIN guild_workspaces w ON w.id=v.workspace_id
       LEFT JOIN guild_recruitment_invites g ON g.invitation_id=v.id AND g.guild_id=w.guild_id
       LEFT JOIN events e ON e.id=g.event_id AND e.workspace_id=w.id AND e.removed_at IS NULL
       WHERE (v.token_hash=$1 OR (v.server_shared AND v.id=$2::uuid))
       AND v.revoked_at IS NULL AND v.consumed_at IS NULL AND v.expires_at>now()
       AND (NOT v.guild_recruitment_only OR e.id IS NOT NULL) ${lock ? 'FOR UPDATE OF v' : ''}`, [hashToken(token), signedSharedId(token)])).rows[0]
}

export function isCurrentWorkspaceIcon(guild: string, icon: string): Promise<boolean> {
  return withPool(async client => Boolean((await client.query(
    'SELECT 1 FROM guild_workspaces WHERE guild_id=$1 AND icon_hash=$2', [guild, icon])).rowCount))
}

export function partyWorkspaceIcon(eventId: string): Promise<string | null> {
  return withPool(async client => {
    const { rows: [row] } = await client.query<{ guildId: string | null; icon: string | null }>(
      `SELECT w.guild_id AS "guildId", w.icon_hash AS icon FROM events e
       JOIN guild_workspaces w ON w.id=e.workspace_id WHERE e.id=$1 AND e.removed_at IS NULL`, [eventId])
    return row ? guildIconUrl(row.guildId, row.icon) : null
  })
}

export function invitationPreview(token: string) {
  return withPool(async client => {
    const row = await findAvailableInvitation(client, token, false)
    if (!row) return null
    const iconUrl = guildIconUrl(row.guildId, row.iconHash)
    return {
      iconUrl,
      card: iconUrl ? `v1-${row.guildId}-${row.iconHash}.png` : null,
      workspaceName: row.workspaceName?.trim() || 'Discord 서버',
      kind: row.eventId ? 'recruitment' : row.selfJoin ? 'self' : row.sharedWorkspaceId ? 'server' : 'general',
    }
  })
}

export async function beginEnrollment(token: string): Promise<{ intentId: string; eventId?: string; selfJoin?: true; sharedWorkspaceId?: number }> {
  return transaction(async client => {
    const row = await findAvailableInvitation(client, token, true)
    if (!row) throw new IdentityError('Invitation is unavailable.')
    const intent = await client.query<{ id: string }>('INSERT INTO enrollment_intents (invitation_id,expires_at) VALUES ($1,$2) RETURNING id', [row.id, new Date(Date.now() + intentLifetimeMilliseconds)])
    return { intentId: intent.rows[0]!.id, ...(row.eventId ? { eventId: row.eventId } : {}), ...(row.sharedWorkspaceId ? { sharedWorkspaceId: row.sharedWorkspaceId } : {}), ...(row.selfJoin ? { selfJoin: true as const } : {}) }
  })
}

type Enrollment = { serverShared: boolean; invitationId: string; workspaceId: number; guildId: string; eventId: string | null; adminSubject: string | null; selfJoinSubject: string | null }

async function readEnrollment(client: PoolClient, intentId: string, subject?: string, lock = false): Promise<Enrollment> {
  const row = (await client.query<Enrollment & { matchesAccount: boolean }>(
    `SELECT v.server_shared AS "serverShared",v.id AS "invitationId",w.id AS "workspaceId",w.guild_id AS "guildId",g.event_id AS "eventId",v.admin_subject AS "adminSubject",v.self_join_subject AS "selfJoinSubject",
       ($2::text IS NULL OR ((v.self_join_subject IS NULL OR v.self_join_subject=$2)
         AND (v.admin_subject IS NULL OR v.admin_subject=$2)
         AND (NOT v.guild_recruitment_only OR g.subject=$2))) AS "matchesAccount"
     FROM enrollment_intents i JOIN invitations v ON v.id=i.invitation_id JOIN guild_workspaces w ON w.id=v.workspace_id
     LEFT JOIN guild_recruitment_invites g ON g.invitation_id=v.id AND g.guild_id=w.guild_id
     WHERE i.id=$1 AND i.completed_at IS NULL AND i.expires_at>now() AND v.revoked_at IS NULL AND v.consumed_at IS NULL AND v.expires_at>now()
     AND (v.admin_subject IS NULL OR v.admin_subject=w.setup_subject)
     AND (NOT v.guild_recruitment_only OR g.event_id IS NOT NULL)
     ${lock ? 'FOR UPDATE OF i,v' : ''}`, [intentId, subject ?? null])).rows[0]
  if (!row) throw new EnrollmentUnavailable('Enrollment intent is unavailable.')
  if (!row.matchesAccount) throw new EnrollmentAccountMismatch('Enrollment intent is unavailable.')
  return row
}

export async function assertEnrollmentIntent(intentId: string, discordSubject?: string): Promise<void> {
  await withPool(client => readEnrollment(client, intentId, discordSubject))
}

const memberColumns = `m.id,m.auth_user_id AS "authUserId",m.discord_subject AS "discordSubject",m.display_name AS "displayName",
   m.profile_image_url AS "profileImageUrl",m.role,w.id AS "workspaceId",COALESCE(NULLIF(w.name,''),w.guild_id) AS "workspaceName"`

type MembershipWithPreference = ActiveMember & { readonly guildId: string | null; readonly iconHash: string | null; readonly preferredWorkspaceId: number | null }

export async function membershipsForAuthUser(authUserId: string): Promise<MembershipWithPreference[]> {
  return withPool(async client => (await client.query<MembershipWithPreference>(
    `SELECT ${memberColumns},w.guild_id AS "guildId",w.icon_hash AS "iconHash",p.workspace_id AS "preferredWorkspaceId"
     FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id
     LEFT JOIN account_workspace_preferences p ON p.auth_user_id=m.auth_user_id
     WHERE m.auth_user_id=$1 AND m.status='active' ORDER BY w.id`, [authUserId])).rows)
}

export async function loginMembership(authUserId: string): Promise<'active' | 'inactive' | 'missing'> {
  return withPool(async client => {
    const result = await client.query<{ active: boolean | null }>(
      "SELECT bool_or(status='active') AS active FROM members WHERE auth_user_id=$1", [authUserId])
    const active = result.rows[0]?.active
    return active == null ? 'missing' : active ? 'active' : 'inactive'
  })
}

async function saveWorkspacePreference(client: PoolClient, authUserId: string, workspaceId: number): Promise<void> {
  const result = await client.query(
    `INSERT INTO account_workspace_preferences (auth_user_id,workspace_id)
     SELECT auth_user_id,workspace_id FROM members
     WHERE auth_user_id=$1 AND workspace_id=$2 AND status='active' FOR SHARE
     ON CONFLICT (auth_user_id) DO UPDATE SET workspace_id=EXCLUDED.workspace_id`, [authUserId, workspaceId])
  if (!result.rowCount) throw new IdentityError('서버를 선택할 수 없습니다.')
}

export async function selectWorkspaceForUser(authUserId: string, workspaceId: number): Promise<void> {
  await withPool(client => saveWorkspacePreference(client, authUserId, workspaceId))
}

export async function workspaceForParty(authUserId: string, eventId: string): Promise<number | undefined> {
  return withPool(async client => (await client.query<{ id: number }>(
    "SELECT e.workspace_id AS id FROM events e JOIN members m ON m.workspace_id=e.workspace_id WHERE e.id=$1 AND e.removed_at IS NULL AND m.auth_user_id=$2 AND m.status='active'", [eventId, authUserId])).rows[0]?.id)
}

export async function workspaceForConfirmation(authUserId: string, token: string): Promise<number | undefined> {
  return withPool(async client => (await client.query<{ id: number }>(
    "SELECT m.workspace_id AS id FROM discord_delivery_challenges d JOIN members m ON m.id=d.member_id WHERE d.token_hash=$1 AND m.auth_user_id=$2 AND m.status='active'", [hashToken(token), authUserId])).rows[0]?.id)
}

export async function assertDiscordAccountBinding(authUserId: string, discordSubject: string): Promise<void> {
  await withPool(async client => {
    const account = await client.query("SELECT 1 FROM account WHERE provider_id='discord' AND account_id=$1 AND user_id=$2", [discordSubject, authUserId])
    if (account.rowCount !== 1) throw new IdentityError('Discord account binding is unavailable.')
  })
}

type Activation = { authUserId: string; intentId: string; discordSubject: string }

async function requireGuildMember(subject: string, guildId: string, lookup = lookupGuildPerson) {
  if (!guildId) throw new DiscordLookupUnavailable('Discord server configuration is unavailable.')
  const guildMember = await lookup(subject, guildId).catch(cause => {
    throw new DiscordLookupUnavailable('Discord membership lookup failed.', { cause })
  })
  if (guildMember === null) throw new DiscordMembershipRequired('Discord server membership is required.')
  if (guildMember?.subject !== subject) throw new DiscordLookupUnavailable('Discord member identity does not match.')
  return guildMember
}

export async function verifyEnrollmentGuild(intentId: string, subject: string, lookup = lookupGuildPerson) {
  const scope = await withPool(client => readEnrollment(client, intentId, subject))
  return { ...scope, profile: await requireGuildMember(subject, scope.guildId, lookup) }
}

type PartyEntry = { eventId: string; discordSubject: string; authUserId: string }

// Never accept a workspace, role or Discord identity from the browser.
export async function verifyPartyEntry(eventId: string, subject: string, authUserId?: string) {
  const target = await withPool(async client => (await client.query<{
    workspaceId: number; guildId: string; userId: string | null; status: string | null
  }>(`SELECT w.id AS "workspaceId",w.guild_id AS "guildId",m.auth_user_id AS "userId",m.status
       FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id
       LEFT JOIN members m ON m.workspace_id=w.id AND m.discord_subject=$2
       WHERE e.id=$1 AND e.removed_at IS NULL AND w.guild_id IS NOT NULL`, [eventId, subject])).rows[0])
  if (!target) throw new PartyUnavailable('Party unavailable.')
  if (target.userId !== null) {
    if (target.userId !== authUserId) throw new IdentityError('Discord account binding is unavailable.')
    if (target.status !== 'active') throw new InactiveMember('Inactive members cannot be enrolled again.')
    return { ...target, profile: null }
  }
  return { ...target, profile: await requireGuildMember(subject, target.guildId) }
}

export async function enterPartyWorkspace({ eventId, discordSubject, authUserId }: PartyEntry) {
  const { workspaceId, guildId, profile } = await verifyPartyEntry(eventId, discordSubject, authUserId)
  if (!profile) return // Existing members keep their roles and preferred workspace.
  await transaction(async client => {
    const account = await client.query("SELECT 1 FROM account WHERE provider_id='discord' AND account_id=$1 AND user_id=$2 FOR UPDATE", [discordSubject, authUserId])
    if (!account.rowCount) throw new IdentityError('Discord account binding is unavailable.')
    const event = await client.query(`SELECT 1 FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id
      WHERE e.id=$1 AND e.workspace_id=$2 AND w.guild_id=$3 AND e.removed_at IS NULL FOR SHARE OF e,w`, [eventId, workspaceId, guildId])
    if (!event.rowCount) throw new PartyUnavailable('Party unavailable.')
    const existing = (await client.query<{ status: string; subject: string }>(
      'SELECT status,discord_subject AS subject FROM members WHERE auth_user_id=$1 AND workspace_id=$2 FOR UPDATE', [authUserId, workspaceId])).rows[0]
    if (existing) {
      if (existing.subject !== discordSubject) throw new IdentityError('Discord account binding is unavailable.')
      if (existing.status !== 'active') throw new InactiveMember('Inactive members cannot be enrolled again.')
      return
    }
    await client.query(`INSERT INTO members (workspace_id,auth_user_id,discord_subject,display_name,profile_image_url,status,role,discord_profile_sync_after)
      VALUES ($1,$2,$3,$4,$5,'active','member',${nextDiscordProfileDay})`,
    [workspaceId, authUserId, discordSubject, profile.displayName, profile.profileImageUrl])
    await saveWorkspacePreference(client, authUserId, workspaceId)
  })
}

export async function activateMember(input: Activation, lookup = lookupGuildPerson): Promise<ActiveMember> {
  const scope = await verifyEnrollmentGuild(input.intentId, input.discordSubject, lookup)
  return transaction(async client => {
    const workspace = await client.query('SELECT 1 FROM guild_workspaces WHERE id=$1 AND guild_id=$2 FOR SHARE', [scope.workspaceId, scope.guildId])
    const account = await client.query("SELECT 1 FROM account WHERE provider_id='discord' AND account_id=$1 AND user_id=$2 FOR UPDATE", [input.discordSubject, input.authUserId])
    if (!workspace.rowCount || !account.rowCount) throw new IdentityError('Discord account binding is unavailable.')
    const invitation = await readEnrollment(client, input.intentId, input.discordSubject, true)
    if (invitation.workspaceId !== scope.workspaceId || invitation.guildId !== scope.guildId) throw new IdentityError('Invitation is unavailable.')
    if (invitation.eventId) {
      const event = await client.query(`SELECT e.id FROM events e WHERE e.id=$1 AND e.workspace_id=$2 AND e.recruitment_status='open'
        AND (e.phase='uncoordinated' OR (e.phase='final' AND EXISTS (SELECT 1 FROM event_schedule_proposals p WHERE p.id=e.current_proposal_id AND p.status='final' AND p.starts_at>now())))
        AND (SELECT count(*) FROM event_participations p WHERE p.event_id=e.id AND p.left_at IS NULL)<e.capacity FOR UPDATE OF e`, [invitation.eventId, scope.workspaceId])
      if (!event.rowCount) throw new EnrollmentUnavailable('Invitation is unavailable.')
    }
    const existing = await client.query<{ id: string; status: string }>(
      'SELECT id,status FROM members WHERE auth_user_id=$1 AND discord_subject=$2 AND workspace_id=$3 FOR UPDATE', [input.authUserId, input.discordSubject, scope.workspaceId])
    let memberId = existing.rows[0]?.id
    if (existing.rows[0] && existing.rows[0].status !== 'active') throw new InactiveMember('Inactive members cannot be enrolled again.')
    if (!memberId) {
      memberId = (await client.query<{ id: string }>(
        `INSERT INTO members (workspace_id,auth_user_id,discord_subject,display_name,profile_image_url,status,role,discord_profile_sync_after)
         VALUES ($1,$2,$3,$4,$5,'active',$6,${nextDiscordProfileDay}) RETURNING id`, [scope.workspaceId, input.authUserId, input.discordSubject, scope.profile.displayName, scope.profile.profileImageUrl, invitation.adminSubject ? 'admin' : 'member'])).rows[0]!.id
    } else {
      await client.query(`UPDATE members SET display_name=$3,profile_image_url=$4,discord_profile_sync_after=${nextDiscordProfileDay},
        role=CASE WHEN $5 THEN 'admin' ELSE role END,updated_at=now() WHERE id=$1 AND workspace_id=$2`,
      [memberId, scope.workspaceId, scope.profile.displayName, scope.profile.profileImageUrl, Boolean(invitation.adminSubject)])
    }
    if (invitation.eventId) await client.query('INSERT INTO event_recruitment_invitations(event_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [invitation.eventId, memberId])
    // A current member following a general invite leaves the single-use link available to its recipient.
    if (invitation.serverShared) {
      if (!existing.rowCount) await client.query('UPDATE invitations SET joined_count=joined_count+1 WHERE id=$1', [invitation.invitationId])
    } else if (!existing.rowCount || invitation.eventId || invitation.adminSubject || invitation.selfJoinSubject) {
      await client.query('UPDATE invitations SET consumed_at=now(),consumed_by_user_id=$1 WHERE id=$2', [input.authUserId, invitation.invitationId])
    }
    await saveWorkspacePreference(client, input.authUserId, scope.workspaceId)
    await client.query('UPDATE enrollment_intents SET completed_at=now() WHERE id=$1', [input.intentId])
    return (await client.query<ActiveMember>(`SELECT ${memberColumns} FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id WHERE m.id=$1`, [memberId])).rows[0]!
  })
}

export async function enrollmentWorkspaceForUser(intentId: string, authUserId: string): Promise<number | undefined> {
  return withPool(async client => (await client.query<{ id: number }>(
    `SELECT v.workspace_id AS id FROM enrollment_intents i JOIN invitations v ON v.id=i.invitation_id
     JOIN members m ON m.workspace_id=v.workspace_id AND m.auth_user_id=$2 AND m.status='active'
     WHERE i.id=$1 AND i.completed_at IS NOT NULL`, [intentId, authUserId])).rows[0]?.id)
}

export async function listActiveMembers(workspaceId: number): Promise<readonly ActiveMember[]> {
  return withPool(async client => (await client.query<ActiveMember>(
    `SELECT ${memberColumns} FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id WHERE w.id=$1 AND m.status='active' ORDER BY m.created_at`, [workspaceId])).rows)
}

export async function promoteAdministrator(discordSubject: string, workspaceId: number): Promise<void> {
  await withPool(async client => {
    const result = await client.query("UPDATE members SET role='admin',updated_at=now() WHERE discord_subject=$1 AND workspace_id=$2 AND status='active'", [discordSubject, workspaceId])
    if (!result.rowCount) throw new IdentityError('No active member has that Discord subject.')
  })
}

export type InvitationSummary = { readonly consumedAt: string | null; readonly expiresAt: string; readonly id: string; readonly revokedAt: string | null }

export async function listInvitations(actorMemberId: string): Promise<readonly InvitationSummary[]> {
  return transaction(async client => {
    const workspaceId = await adminWorkspace(client, actorMemberId)
    const invitations = await client.query<{ consumed_at: Date | null; expires_at: Date; id: string; revoked_at: Date | null }>(
      'SELECT id,expires_at,revoked_at,consumed_at FROM invitations WHERE workspace_id=$1 ORDER BY created_at DESC', [workspaceId])
    return invitations.rows.map(row => ({ id: row.id, expiresAt: row.expires_at.toISOString(), revokedAt: row.revoked_at?.toISOString() ?? null, consumedAt: row.consumed_at?.toISOString() ?? null }))
  })
}
