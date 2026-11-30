import { createHash, randomBytes } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'

const invitationLifetimeMilliseconds = 7 * 24 * 60 * 60 * 1000
const intentLifetimeMilliseconds = 10 * 60 * 1000

export type ActiveMember = {
  readonly authUserId: string
  readonly displayName: string
  readonly id: string
  readonly discordSubject: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
}

export class IdentityError extends Error {}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function applicationPool(): Pool {
  return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
}

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = applicationPool()
  const client = await pool.connect()
  try {
    return await operation(client)
  } finally {
    client.release()
    await pool.end()
  }
}

export async function createInvitation({ bootstrap = false }: { readonly bootstrap?: boolean } = {}): Promise<{ readonly id: string; readonly token: string; readonly expiresAt: string }> {
  return withPool(async (client) => {
    await client.query('BEGIN')
    try {
      if (bootstrap) {
        const { rows } = await client.query<{ count: string }>("SELECT count(*) FROM members WHERE role = 'admin' AND status = 'active'")
        if (rows[0]?.count !== '0') throw new IdentityError('Bootstrap invitations are unavailable after an administrator exists.')
      }
      const token = randomBytes(32).toString('base64url')
      const expiresAt = new Date(Date.now() + invitationLifetimeMilliseconds)
      const invitation = await client.query<{ readonly id: string }>(
        'INSERT INTO invitations (token_hash, expires_at) VALUES ($1, $2) RETURNING id',
        [hashToken(token), expiresAt],
      )
      await client.query('COMMIT')
      return { id: invitation.rows[0]!.id, token, expiresAt: expiresAt.toISOString() }
    } catch (error: unknown) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}

export async function revokeInvitation(invitationId: string): Promise<void> {
  await withPool(async (client) => {
    const result = await client.query(
      'UPDATE invitations SET revoked_at = now() WHERE id = $1 AND consumed_at IS NULL AND revoked_at IS NULL',
      [invitationId],
    )
    if (result.rowCount !== 1) throw new IdentityError('Invitation is not available to revoke.')
  })
}

export async function redeemedRecruitmentForMember(token: string, memberId: string): Promise<string | undefined> {
  return withPool(async client => (await client.query<{ eventId: string }>(
    `SELECT g.event_id AS "eventId" FROM invitations v JOIN guild_recruitment_invites g ON g.invitation_id=v.id
      JOIN members m ON m.auth_user_id=v.consumed_by_user_id AND m.discord_subject=g.subject
      WHERE v.token_hash=$1 AND m.id=$2 AND m.status='active' AND v.consumed_at IS NOT NULL
        AND v.revoked_at IS NULL AND g.guild_id=$3`, [hashToken(token), memberId, process.env.DISCORD_GUILD_ID ?? ''])).rows[0]?.eventId)
}

export async function beginEnrollment(token: string): Promise<{ readonly intentId: string; readonly eventId?: string }> {
  return withPool(async (client) => {
    await client.query('BEGIN')
    try {
      const invitation = await client.query<{ id: string; eventId: string | null }>(
        `SELECT v.id,g.event_id AS "eventId" FROM invitations v LEFT JOIN guild_recruitment_invites g ON g.invitation_id=v.id
         WHERE v.token_hash=$1 AND v.revoked_at IS NULL AND v.consumed_at IS NULL AND v.expires_at>now()
           AND (NOT v.guild_recruitment_only OR (g.event_id IS NOT NULL AND g.guild_id=$2)) FOR UPDATE OF v`,
        [hashToken(token), process.env.DISCORD_GUILD_ID ?? ''],
      )
      if (invitation.rowCount !== 1) throw new IdentityError('Invitation is unavailable.')
      const intent = await client.query<{ id: string }>(
        'INSERT INTO enrollment_intents (invitation_id, expires_at) VALUES ($1, $2) RETURNING id',
        [invitation.rows[0]!.id, new Date(Date.now() + intentLifetimeMilliseconds)],
      )
      await client.query('COMMIT')
      return { intentId: intent.rows[0]!.id, ...(invitation.rows[0]!.eventId ? { eventId: invitation.rows[0]!.eventId } : {}) }
    } catch (error: unknown) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}

export async function activateMember(input: {
  readonly authUserId: string
  readonly displayName: string
  readonly intentId: string
  readonly discordSubject: string
  readonly profileImageUrl?: string
}): Promise<ActiveMember> {
  return withPool((client) => activateMemberWithClient(client, input))
}

export async function assertEnrollmentIntent(intentId: string, discordSubject?: string): Promise<void> {
  await withPool(async (client) => {
    const intent = await client.query(
      `SELECT 1 FROM enrollment_intents i JOIN invitations v ON v.id=i.invitation_id
        LEFT JOIN guild_recruitment_invites g ON g.invitation_id=v.id
        WHERE i.id=$1 AND i.completed_at IS NULL AND i.expires_at>now() AND v.consumed_at IS NULL AND v.revoked_at IS NULL AND v.expires_at>now()
          AND (NOT v.guild_recruitment_only OR (g.guild_id=$3 AND ($2::text IS NULL OR g.subject=$2)))`,
      [intentId, discordSubject ?? null, process.env.DISCORD_GUILD_ID ?? ''],
    )
    if (intent.rowCount !== 1) throw new IdentityError('Enrollment intent is unavailable.')
  })
}

export async function findMemberByIdentity(authUserId: string, discordSubject: string): Promise<{ readonly status: string } | undefined> {
  return withPool(async (client) => (await client.query<{ readonly status: string }>(
    'SELECT status FROM members WHERE auth_user_id = $1 AND discord_subject = $2',
    [authUserId, discordSubject],
  )).rows[0])
}

export async function memberForAuthUser(authUserId: string): Promise<ActiveMember | undefined> {
  return withPool(async (client) => (await client.query<ActiveMember>(
    "SELECT id, auth_user_id AS \"authUserId\", discord_subject AS \"discordSubject\", display_name AS \"displayName\", profile_image_url AS \"profileImageUrl\", role FROM members WHERE auth_user_id = $1 AND status = 'active'",
    [authUserId],
  )).rows[0])
}

export async function assertDiscordAccountBinding(authUserId: string, discordSubject: string): Promise<void> {
  return withPool(async (client) => {
    const account = await client.query(
      "SELECT 1 FROM account WHERE provider_id = 'discord' AND account_id = $1 AND user_id = $2",
      [discordSubject, authUserId],
    )
    if (account.rowCount !== 1) throw new IdentityError('Discord account binding is unavailable.')
  })
}

export async function authUserProfile(authUserId: string): Promise<{ readonly displayName: string; readonly profileImageUrl?: string }> {
  return withPool(async (client) => {
    const user = await client.query<{ readonly name: string; readonly image: string | null }>('SELECT name, image FROM "user" WHERE id = $1', [authUserId])
    if (user.rowCount !== 1) throw new IdentityError('Authentication user is unavailable.')
    return { displayName: user.rows[0]!.name, profileImageUrl: user.rows[0]!.image ?? undefined }
  })
}

async function activateMemberWithClient(client: PoolClient, input: {
  readonly authUserId: string
  readonly displayName: string
  readonly intentId: string
  readonly discordSubject: string
  readonly profileImageUrl?: string
}): Promise<ActiveMember> {
  await client.query('BEGIN')
  try {
    const account = await client.query(
      "SELECT 1 FROM account WHERE provider_id = 'discord' AND account_id = $1 AND user_id = $2 FOR KEY SHARE",
      [input.discordSubject, input.authUserId],
    )
    if (account.rowCount !== 1) throw new IdentityError('Discord account binding is unavailable.')
    const scope = (await client.query<{ targeted: boolean; eventId: string | null; subject: string | null; guild: string | null }>(
      `SELECT v.guild_recruitment_only AS targeted,g.event_id AS "eventId",g.subject,g.guild_id AS guild
       FROM enrollment_intents i JOIN invitations v ON v.id=i.invitation_id LEFT JOIN guild_recruitment_invites g ON g.invitation_id=v.id
       WHERE i.id=$1`, [input.intentId])).rows[0]
    if (scope?.targeted) {
      if (!scope.eventId || scope.subject !== input.discordSubject || scope.guild !== process.env.DISCORD_GUILD_ID) throw new IdentityError('Invitation is unavailable.')
      await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [scope.eventId])
      const event = await client.query(`SELECT e.id FROM events e WHERE e.id=$1 AND e.recruitment_status='open'
        AND (e.phase='uncoordinated' OR (e.phase='final' AND EXISTS (SELECT 1 FROM event_schedule_proposals p WHERE p.id=e.current_proposal_id AND p.status='final' AND p.starts_at>now())))
        AND (SELECT count(*) FROM event_participations p WHERE p.event_id=e.id AND p.left_at IS NULL)<e.capacity`, [scope.eventId])
      if (!event.rowCount) throw new IdentityError('Invitation is unavailable.')
    }
    const existing = await client.query<ActiveMember>(
      "SELECT id, auth_user_id AS \"authUserId\", discord_subject AS \"discordSubject\", display_name AS \"displayName\", profile_image_url AS \"profileImageUrl\", role FROM members WHERE auth_user_id = $1 AND discord_subject = $2 AND status = 'active' FOR UPDATE",
      [input.authUserId, input.discordSubject],
    )
    if (existing.rowCount === 1 && !scope?.targeted) {
      await client.query('COMMIT')
      return existing.rows[0]!
    }
    const inactive = await client.query('SELECT 1 FROM members WHERE auth_user_id = $1 OR discord_subject = $2 FOR UPDATE', [input.authUserId, input.discordSubject])
    if (inactive.rowCount && !existing.rowCount) throw new IdentityError('Inactive members cannot be enrolled again.')
    const intent = await client.query<{ invitationId: string }>(
      'SELECT id, invitation_id AS "invitationId" FROM enrollment_intents WHERE id = $1 AND completed_at IS NULL AND expires_at > now() FOR UPDATE',
      [input.intentId],
    )
    if (intent.rowCount !== 1) throw new IdentityError('Enrollment intent is unavailable.')
    const invitation = await client.query(
      'SELECT id FROM invitations WHERE id = $1 AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at > now() FOR UPDATE',
      [intent.rows[0]!.invitationId],
    )
    if (invitation.rowCount !== 1) throw new IdentityError('Invitation is unavailable.')
    const created = existing.rowCount ? existing : await client.query<ActiveMember>(
      "INSERT INTO members (auth_user_id, discord_subject, display_name, profile_image_url, status, role) VALUES ($1, $2, $3, $4, 'active', 'member') RETURNING id, auth_user_id AS \"authUserId\", discord_subject AS \"discordSubject\", display_name AS \"displayName\", profile_image_url AS \"profileImageUrl\", role",
      [input.authUserId, input.discordSubject, input.displayName, input.profileImageUrl ?? null],
    )
    if (scope?.targeted) await client.query('INSERT INTO event_recruitment_invitations(event_id,member_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [scope.eventId, created.rows[0]!.id])
    await client.query('UPDATE invitations SET consumed_at = now(), consumed_by_user_id = $1 WHERE id = $2', [input.authUserId, invitation.rows[0]!.id])
    await client.query('UPDATE enrollment_intents SET completed_at = now() WHERE id = $1', [input.intentId])
    await client.query('COMMIT')
    return created.rows[0]!
  } catch (error: unknown) {
    await client.query('ROLLBACK')
    throw error
  }
}

export async function listActiveMembers(): Promise<readonly ActiveMember[]> {
  return withPool(async (client) => (await client.query<ActiveMember>(
    "SELECT id, auth_user_id AS \"authUserId\", discord_subject AS \"discordSubject\", display_name AS \"displayName\", profile_image_url AS \"profileImageUrl\", role FROM members WHERE status = 'active' ORDER BY created_at",
  )).rows)
}

export async function promoteAdministrator(discordSubject: string): Promise<void> {
  await withPool(async (client) => {
    const result = await client.query("UPDATE members SET role = 'admin', updated_at = now() WHERE discord_subject = $1 AND status = 'active'", [discordSubject])
    if (result.rowCount !== 1) throw new IdentityError('No active member has that Discord subject.')
  })
}

export type InvitationSummary = {
  readonly consumedAt: string | null
  readonly expiresAt: string
  readonly id: string
  readonly revokedAt: string | null
}

export async function listInvitations(): Promise<readonly InvitationSummary[]> {
  return withPool(async (client) => {
    const invitations = await client.query<{
      readonly consumedAt: Date | null
      readonly expiresAt: Date
      readonly id: string
      readonly revokedAt: Date | null
    }>('SELECT id, expires_at AS "expiresAt", revoked_at AS "revokedAt", consumed_at AS "consumedAt" FROM invitations ORDER BY created_at DESC')
    return invitations.rows.map((invitation) => ({
      id: invitation.id,
      expiresAt: invitation.expiresAt.toISOString(),
      revokedAt: invitation.revokedAt?.toISOString() ?? null,
      consumedAt: invitation.consumedAt?.toISOString() ?? null,
    }))
  })
}
