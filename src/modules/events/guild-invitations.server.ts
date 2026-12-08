import { createHash, createHmac, randomUUID } from 'node:crypto'
import { findGuildPerson, listGuildPeoplePage, searchGuildPeople, type GuildPerson } from '../discord/guild-members.server.js'
import { assertHost, assertRecruitmentCanInvite, inviteRecruitmentMember } from './invitations.server.js'
import { withEventRead } from './internal/command.server.js'
import { EventError, withEventTransaction, type EventCommandContext } from './service.js'

export type GuildInviteDelivery = { readonly kind: 'dm' } | { readonly kind: 'link'; readonly path: string }

function tokenFor(id: string, expiresAt: Date): string {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new EventError('Guild directory unavailable.')
  return createHmac('sha256', secret).update(`guild-recruitment:${id}:${expiresAt.toISOString()}`).digest('base64url')
}

async function invitationGuild(eventId: string, context: EventCommandContext): Promise<string> {
  return withEventRead(context, async client => {
    await assertRecruitmentCanInvite(client, await assertHost(client, eventId, context.actorMemberId))
    const result = await client.query<{ guildId: string | null }>(
      'SELECT w.guild_id AS "guildId" FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id WHERE e.id=$1', [eventId])
    const guildId = result.rows[0]?.guildId
    if (!guildId) throw new EventError('Guild directory unavailable.')
    return guildId
  })
}

async function eligibleGuildPeople(eventId: string, context: EventCommandContext, people: readonly GuildPerson[]) {
  if (!people.length) return []
  return withEventRead(context, async client => {
    await assertRecruitmentCanInvite(client, await assertHost(client, eventId, context.actorMemberId))
    const excluded = await client.query<{ subject: string }>(`SELECT m.discord_subject AS subject FROM members m
      WHERE m.workspace_id=(SELECT workspace_id FROM events WHERE id=$1) AND m.discord_subject=ANY($2::text[]) AND (m.status<>'active' OR EXISTS (
        SELECT 1 FROM event_participations p WHERE p.member_id=m.id AND p.event_id=$1 AND p.left_at IS NULL)
        OR EXISTS (SELECT 1 FROM notification_outbox n WHERE n.resolved_recipient_member_id=m.id
          AND n.kind='recruitment-invitation.v1' AND n.semantic_key='event:'||$1::text))`, [eventId, people.map(p => p.subject)])
    const unavailable = new Set(excluded.rows.map(r => r.subject))
    // A previously shared link can be copied again without sending another invitation.
    return people.filter(p => !unavailable.has(p.subject))
  })
}

export async function searchRecruitmentGuild(eventId: string, query: string, context: EventCommandContext, directory = searchGuildPeople): Promise<readonly GuildPerson[]> {
  const guild = await invitationGuild(eventId, context)
  if (query.trim()) return eligibleGuildPeople(eventId, context, await directory(query, guild))

  const preview: GuildPerson[] = []
  let after: string | undefined
  do {
    const page = await listGuildPeoplePage(guild, after)
    preview.push(...await eligibleGuildPeople(eventId, context, page.people))
    after = page.after
  } while (after && preview.length < 10)
  return preview.slice(0, 10)
}

export async function inviteGuildPerson(input: { eventId: string; commandId: string; subject: string }, context: EventCommandContext, directory = findGuildPerson): Promise<GuildInviteDelivery> {
  const guild = await invitationGuild(input.eventId, context)
  const person = await directory(input.subject, guild)
  if (!person || person.subject !== input.subject) throw new EventError('Invitation target is unavailable.')
  return withEventTransaction(context, async client => {
    const event = await assertHost(client, input.eventId, context.actorMemberId)
    await assertRecruitmentCanInvite(client, event)
    const target = (await client.query<{ id: string; authUserId: string; status: string; participating: boolean; ready: boolean; dmRequested: boolean }>(`SELECT m.id,m.auth_user_id AS "authUserId",m.status,
      EXISTS(SELECT 1 FROM event_participations p WHERE p.event_id=$1 AND p.member_id=m.id AND p.left_at IS NULL) AS participating,
      EXISTS(SELECT 1 FROM discord_delivery_preferences d WHERE d.member_id=m.id AND d.consent_at IS NOT NULL) AS ready,
      EXISTS(SELECT 1 FROM notification_outbox n WHERE n.kind='recruitment-invitation.v1' AND n.semantic_key='event:'||$1::text AND n.recipient_key='member:'||m.id::text) AS "dmRequested"
      FROM members m WHERE m.discord_subject=$2 AND m.workspace_id=(SELECT workspace_id FROM events WHERE id=$1) FOR UPDATE OF m`, [event.id, person.subject])).rows[0]
    if (target && (target.status !== 'active' || target.participating)) throw new EventError('Invitation target is unavailable.')
    if (target?.dmRequested) return { kind: 'dm' }
    const previous = (await client.query<{ id: string; expires: Date; valid: boolean }>(`SELECT i.id,i.expires_at AS expires,
      (i.expires_at>now() AND i.revoked_at IS NULL AND i.consumed_at IS NULL) AS valid
      FROM guild_recruitment_invites g JOIN invitations i ON i.id=g.invitation_id WHERE g.event_id=$1 AND g.subject=$2 AND g.guild_id=$3 FOR UPDATE OF i`, [event.id, person.subject, guild])).rows[0]
    if (target?.ready && !previous) {
      await inviteRecruitmentMember({ commandId: input.commandId, eventId: event.id, targetMemberId: target.id }, { ...context, client })
      return { kind: 'dm' }
    }
    let id = previous?.id
    let expires = previous?.expires
    if (!id || !expires || (!target && !previous?.valid)) {
      id = randomUUID()
      expires = new Date(Date.now() + 7 * 86400000)
      const hash = createHash('sha256').update(tokenFor(id, expires)).digest('hex')
      if (previous) await client.query(`UPDATE invitations i SET revoked_at=COALESCE(i.revoked_at,now()),
        replaced_event_id=g.event_id, replaced_target_subject=g.subject, replaced_target_name=g.display_name
        FROM guild_recruitment_invites g WHERE g.invitation_id=i.id AND i.id=$1`, [previous.id])
      await client.query('INSERT INTO invitations(id,token_hash,expires_at,guild_recruitment_only,workspace_id,issued_by_member_id) SELECT $1,$2,$3,true,workspace_id,$5 FROM events WHERE id=$4', [id, hash, expires, event.id, context.actorMemberId])
      await client.query(`INSERT INTO guild_recruitment_invites(invitation_id,event_id,guild_id,subject,display_name) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT(event_id,subject) DO UPDATE SET invitation_id=EXCLUDED.invitation_id,guild_id=EXCLUDED.guild_id,display_name=EXCLUDED.display_name`, [id,event.id,guild,person.subject,person.displayName])
    }
    if (target) {
      await client.query('INSERT INTO event_recruitment_invitations(event_id,member_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [event.id, target.id])
      await client.query('UPDATE invitations SET consumed_at=COALESCE(consumed_at,now()),consumed_by_user_id=$2 WHERE id=$1 AND revoked_at IS NULL', [id, target.authUserId])
      return { kind: 'link', path: '/parties/' + event.id }
    }
    return { kind: 'link', path: '/invite/' + tokenFor(id, expires) }
  })
}
