import { readAdminDirectory } from '../src/modules/identity/admin-directory.server.js'
import { bindTestWorkspace } from './helpers/workspace-fixture.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { activateMember, assertEnrollmentIntent, beginEnrollment, redeemedRecruitmentForMember } from '../src/modules/identity/service.js'
import { inviteGuildPerson, searchRecruitmentGuild } from '../src/modules/events/guild-invitations.server.js'
import { syncRecruitmentCards } from '../src/modules/notifications/recruitment-cards.server.js'
import { createDiscordClient } from '../src/modules/notifications/discord-client.js'
import { EventError, acceptFinalTime, cancelEvent, closeEvent, createEvent, editEvent, getEventDetail, joinEvent, listEvents, reopenRecruitment } from '../src/modules/events/service.js'
import { submitAvailability, getAvailability } from '../src/modules/events/availability.js'
import { proposeSchedule } from '../src/modules/events/proposals.js'
import { inviteRecruitmentMember, listRecruitmentInvites } from '../src/modules/events/invitations.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Member = { readonly id: string; readonly name: string; readonly subject: string }

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString }); const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function member(name: string, options: { readonly ready?: boolean; readonly active?: boolean } = {}): Promise<Member> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const row = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,$4) RETURNING id", [userId, `subject-${userId}`, name, options.active === false ? 'inactive' : 'active'])
    if (options.ready !== false) await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [row.rows[0]!.id])
    return { id: row.rows[0]!.id, name, subject: `subject-${userId}` }
  })
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Invitation fixture')")
  })
}

async function event(host: Member, capacity = 3) {
  return createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity, durationMinutes: 60 }, { actorMemberId: host.id })
}

describe('recruitment invitations (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it.each([3, 99])('previews the first ten eligible profiles or all %i available after a page of bots', async available => {
    const guild = '600000000000000122'
    const restoreWorkspace = await bindTestWorkspace(guild)
    const id = (n: number) => String(610000000000000000n + BigInt(n))
    const botPage = Array.from({ length: 100 }, (_, i) => ({ user: { id: id(i), bot: true } }))
    const hostId = id(100)
    const hostEntry = { user: { id: hostId, username: 'host', discriminator: '0', avatar: null } }
    const eligible = Array.from({ length: available }, (_, i) => ({
      nick: `후보 ${i + 1}`,
      avatar: i === 0 ? 'serverportrait' : null,
      user: { id: id(i + 101), username: `member${i}`, discriminator: '0001', avatar: i === 1 ? 'accountportrait' : null },
    }))
    const requests: (string | null)[] = []
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const url = new URL(input instanceof Request ? input.url : input.toString())
      expect(url.pathname).toBe(`/api/v10/guilds/${guild}/members`)
      const after = url.searchParams.get('after')
      requests.push(after)
      if (requests.length === 1 && !after) return Response.json(botPage)
      if (requests.length === 2 && after === id(99)) return Response.json([hostEntry, ...eligible])
      throw Error('Unexpected guild member page')
    })
    vi.stubEnv('DISCORD_BOT_TOKEN', 'fixture')
    try {
      const host = await member('preview host')
      await db(client => client.query('UPDATE members SET discord_subject=$1 WHERE id=$2', [hostId, host.id]))
      const { eventId } = await event(host)
      const outsider = await member('non-host')
      await expect(searchRecruitmentGuild(eventId, '', { actorMemberId: outsider.id })).rejects.toThrow('Only the host')
      expect(requests).toEqual([])
      const preview = await searchRecruitmentGuild(eventId, '', { actorMemberId: host.id })
      expect(requests).toEqual([null, id(99)])
      expect(preview.map(person => person.subject)).toEqual(eligible.slice(0, 10).map(person => person.user.id))
      expect(preview[0]).toMatchObject({ displayName: '후보 1', profileImageUrl: `https://cdn.discordapp.com/guilds/${guild}/users/${id(101)}/avatars/serverportrait.webp?size=128` })
      expect(preview[1]?.profileImageUrl).toBe(`https://cdn.discordapp.com/avatars/${id(102)}/accountportrait.webp?size=128`)
      expect(preview[2]?.profileImageUrl).toBe('https://cdn.discordapp.com/embed/avatars/1.png')
    } finally {
      fetcher.mockRestore()
      vi.unstubAllEnvs()
      await restoreWorkspace()
    }
  })

  it('binds guild enrollment to one Discord account and grants the party without joining or sending a DM', async () => {
    const previousGuild = process.env.DISCORD_GUILD_ID
    const previousSecret = process.env.BETTER_AUTH_SECRET
    const previousBot = process.env.DISCORD_BOT_TOKEN
    const restoreWorkspace = await bindTestWorkspace('600000000000000122')
    process.env.DISCORD_GUILD_ID = '600000000000000122'
    process.env.BETTER_AUTH_SECRET = 'fixture-signing-secret'
    process.env.DISCORD_BOT_TOKEN = 'fixture'
    try {
      const host = await member('guild-host')
      const context = { actorMemberId: host.id }
      const { eventId } = await createEvent({ commandId: randomUUID(), gameAppId: 730, period: { kind: 'undecided' }, minimum: 2, capacity: 2, durationMinutes: 60, recruitmentMode: 'invite' }, context)
      const subject = '123456789012345679'
      const person = { subject, displayName: '새 친구' }
      expect(await searchRecruitmentGuild(eventId, '친구', context, async () => [person])).toEqual([person])
      const issue = () => inviteGuildPerson({ eventId, commandId: randomUUID(), subject }, context, async () => person)
      const first = await issue()
      expect(await issue()).toEqual(first)
      if (first.kind !== 'link') throw Error('Expected a targeted invitation')
      const intent = await beginEnrollment(first.path.split('/').pop()!)
      expect(intent.eventId).toBe(eventId)
      const other = { subject: '123456789012345680', displayName: person.displayName }
      const otherLink = await inviteGuildPerson({ eventId, commandId: randomUUID(), subject: other.subject }, context, async () => other)
      if (otherLink.kind !== 'link') throw Error('Expected a second targeted invitation')
      expect(otherLink.path).not.toBe(first.path)
      const otherIntent = await beginEnrollment(otherLink.path.slice('/invite/'.length))
      await assertEnrollmentIntent(otherIntent.intentId, other.subject)
      await expect(assertEnrollmentIntent(otherIntent.intentId, subject)).rejects.toThrow('unavailable')
      await expect(assertEnrollmentIntent(intent.intentId, other.subject)).rejects.toThrow('unavailable')
      await expect(assertEnrollmentIntent(intent.intentId, '999999999999999999')).rejects.toThrow('unavailable')
      await assertEnrollmentIntent(intent.intentId, subject)
      const authUserId = randomUUID()
      await db(async client => {
        await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [authUserId, person.displayName, authUserId+'@fixture.invalid'])
        await client.query("INSERT INTO account(id,account_id,provider_id,user_id) VALUES ($1,$2,'discord',$3)", [randomUUID(),subject,authUserId])
      })
      const joined = await activateMember({ authUserId, discordSubject: subject, intentId: intent.intentId }, async () => ({ ...person, profileImageUrl: '/avatar.png' }))
      expect(await redeemedRecruitmentForMember(first.path.slice('/invite/'.length), joined.id)).toBe(eventId)
      expect(await redeemedRecruitmentForMember(first.path.slice('/invite/'.length), host.id)).toBeUndefined()
      expect(await getEventDetail(joined.id,eventId)).toMatchObject({ invitationRequired:false, joined:false, participantCount:1 })
      await expect(joinEvent({ eventId,commandId:randomUUID() },{ actorMemberId:joined.id })).resolves.toMatchObject({ eventId, dmNudge: true })
      await db(async client => {
        const count = await client.query("SELECT count(*)::int AS n FROM notification_outbox WHERE kind='recruitment-invitation.v1' AND semantic_key=$1", ['event:'+eventId])
        expect(count.rows[0].n).toBe(0)
      })
    } finally {
      await restoreWorkspace()
      for (const [name, value] of Object.entries({ DISCORD_GUILD_ID: previousGuild, BETTER_AUTH_SECRET: previousSecret, DISCORD_BOT_TOKEN: previousBot })) {
        if (value === undefined) delete process.env[name]; else process.env[name]=value
      }
    }
  })

  it('keeps a shared invitation after the recipient enables DMs and suppresses duplicate delivery in both host controls', async () => {
    const prior = process.env.DISCORD_GUILD_ID
    const token = process.env.DISCORD_BOT_TOKEN
    const secret = process.env.BETTER_AUTH_SECRET
    const restoreWorkspace = await bindTestWorkspace('600000000000000122')
    process.env.DISCORD_GUILD_ID = '600000000000000122'
    process.env.DISCORD_BOT_TOKEN = 'fixture'
    process.env.BETTER_AUTH_SECRET = 'fixture-signing-secret'
    try {
      const host = await member('issuer')
      const target = await member('existing', { ready: false })
      const person = { subject: '123456789012345671', displayName: 'existing' }
      await db(c => c.query('UPDATE members SET discord_subject=$1 WHERE id=$2', [person.subject, target.id]))
      const { eventId } = await event(host)
      const context = { actorMemberId: host.id }
      const issue = () => inviteGuildPerson({ eventId, commandId: randomUUID(), subject: person.subject }, context, async () => person)
      expect(await issue()).toEqual({ kind: 'link', path: '/parties/' + eventId })
      await db(c => c.query('INSERT INTO discord_delivery_preferences(member_id,generation,consent_at,confirmed_at) VALUES($1,1,now(),now())', [target.id]))
      expect(await issue()).toEqual({ kind: 'link', path: '/parties/' + eventId })
      expect(await listRecruitmentInvites(eventId,context)).toMatchObject({ candidates: [], invitations: [{ state: 'link' }] })
      await expect(inviteRecruitmentMember({ commandId:randomUUID(), eventId, targetMemberId:target.id }, context)).rejects.toThrow('already sent')
      expect(await db(async c => (await c.query("SELECT 1 FROM notification_outbox WHERE kind='recruitment-invitation.v1'")).rowCount)).toBe(0)
      // Before editing was introduced, a shared link in an open party had no separate join permission.
      await db(c => c.query('DELETE FROM event_recruitment_invitations WHERE event_id=$1', [eventId]))
      const original = (await getEventDetail(host.id, eventId))!
      await editEvent({ eventId, commandId: randomUUID(), expectedVersion: original.editVersion, gameAppId: original.game.appId,
        durationMinutes: original.durationMinutes, minimum: original.minimum, capacity: original.capacity,
        recruitmentMode: 'invite', description: null, period: { kind: 'undecided' } }, context)
      await expect(joinEvent({ eventId, commandId: randomUUID() }, { actorMemberId: target.id })).resolves.toHaveProperty('eventId', eventId)
      const another = await event(host)
      const retry = () => inviteGuildPerson({ eventId:another.eventId, commandId:randomUUID(), subject:person.subject },context,async()=>person)
      expect(await retry()).toEqual({kind:'dm'})
      await db(c => c.query("UPDATE members SET role='admin' WHERE id=$1",[host.id]))
      const adminList = await readAdminDirectory({tab:'recruitment',page:1,query:'existing'}, context)
      expect(adminList.items).toEqual(expect.arrayContaining([
        expect.objectContaining({eventId, channel:'link',state:'linked',participation:'current',issuer:'issuer'}),
        expect.objectContaining({eventId:another.eventId,channel:'dm',state:'scheduled',participation:'none',issuer:'issuer'}),
      ]))
      expect(adminList.total).toBe(2)
      const guest = {subject:'123456789012345690', displayName:'미가입 친구'}
      const issueGuest = () => inviteGuildPerson({eventId,commandId:randomUUID(),subject:guest.subject}, context,async()=>guest)
      await issueGuest()
      await db(c => c.query(`UPDATE invitations SET expires_at=now()-interval '1 second' WHERE id IN
        (SELECT invitation_id FROM guild_recruitment_invites WHERE event_id=$1 AND subject=$2)`,[eventId,guest.subject]))
      await issueGuest()
      for (const tab of ['links','recruitment'] as const) {
        const history = await readAdminDirectory({tab,page:1,query:guest.displayName},context)
        expect(history.total).toBe(2)
        expect(history.items.every(row=>'target' in row && row.target===guest.displayName && row.issuer==='issuer')).toBe(true)
      }
      await db(c => c.query('UPDATE discord_delivery_preferences SET consent_at=NULL,confirmed_at=NULL WHERE member_id=$1',[target.id]))
      expect(await retry()).toEqual({kind:'dm'})
      expect(await db(async c => (await c.query('SELECT 1 FROM guild_recruitment_invites WHERE event_id=$1',[another.eventId])).rowCount)).toBe(0)
    } finally {
      await restoreWorkspace()
      for (const [name, value] of Object.entries({ DISCORD_GUILD_ID: prior, DISCORD_BOT_TOKEN: token, BETTER_AUTH_SECRET: secret })) {
        if (value === undefined) delete process.env[name]; else process.env[name]=value
      }
    }
  })

  it('edits the same delivered invite after close, reopen and cancellation and retries provider errors', async () => {
    const host = await member('card host'); const friend = await member('card friend')
    const context = { actorMemberId:host.id }; const {eventId}=await event(host)
    const cmd=()=>({commandId:randomUUID(),eventId})
    await inviteRecruitmentMember({...cmd(),targetMemberId:friend.id},context)
    await db(client=>client.query("UPDATE notification_outbox SET state='delivered',final_channel_id='channel',final_message_id='message',sent_at=now() WHERE kind='recruitment-invitation.v1' AND semantic_key=$1",['event:'+eventId]))
    const statuses: string[]=[]
    const provider={...createDiscordClient(),updateInviteCard:async (input:{channelId:string;messageId:string;status:string})=>{
      expect([input.channelId,input.messageId]).toEqual(['channel','message']); statuses.push(input.status);return {ok:true as const}
    }}
    await closeEvent(cmd(),context)
    await db(client=>syncRecruitmentCards(client,{...provider,updateInviteCard:async()=>({ok:false,failure:{code:'network'}})}))
    await db(client=>client.query("UPDATE notification_outbox SET recruitment_card_retry_at=now() WHERE semantic_key=$1",['event:'+eventId]))
    expect(await db(client=>syncRecruitmentCards(client,provider))).toBe(1)
    expect(await db(client=>syncRecruitmentCards(client,provider))).toBe(0)
    await reopenRecruitment(cmd(),context)
    await db(client=>syncRecruitmentCards(client,provider))
    // Discord can apply the edit while the HTTP acknowledgement is lost.
    await closeEvent(cmd(),context)
    await db(client=>syncRecruitmentCards(client,{...provider,updateInviteCard:async()=>({ok:false,failure:{code:'timeout'}})}))
    await reopenRecruitment(cmd(),context)
    await db(client=>client.query("UPDATE notification_outbox SET recruitment_card_retry_at=now() WHERE semantic_key=$1",['event:'+eventId]))
    expect(await db(client=>syncRecruitmentCards(client,provider))).toBe(1)
    await closeEvent(cmd(),context)
    await expect(db(client=>syncRecruitmentCards(client,{...provider,updateInviteCard:async()=>{ throw Error('worker stopped after patch') }}))).rejects.toThrow('worker stopped')
    await reopenRecruitment(cmd(),context)
    await db(client=>client.query("UPDATE notification_outbox SET recruitment_card_retry_at=now() WHERE semantic_key=$1",['event:'+eventId]))
    expect(await db(client=>syncRecruitmentCards(client,provider))).toBe(1)
    await cancelEvent(cmd(),context)
    await db(client=>syncRecruitmentCards(client,provider))
    expect(statuses).toEqual(['모집 마감 · 1/3명','모집 중 · 1/3명','모집 중 · 1/3명','모집 중 · 1/3명','모집 취소 · 1/3명'])
  })

  it('shows invite recruitment to everyone and checks the invited account for both join paths', async () => {
    const host = await member('host')
    const friend = await member('invited')
    const other = await member('other')
    const actor = (person: Member) => ({ actorMemberId: person.id })
    const input = { commandId: randomUUID(), gameAppId: 730, period: { kind: 'week' as const, monday: '2099-01-05' }, minimum: 2, capacity: 3, durationMinutes: 60 }
    const open = await createEvent(input, actor(host))
    expect(await createEvent({ ...input, recruitmentMode: 'open' }, actor(host))).toEqual(open)
    expect(await getEventDetail(other.id, open.eventId)).toMatchObject({ recruitmentMode: 'open', canJoin: true })
    const { eventId } = await createEvent({ ...input, commandId: randomUUID(), recruitmentMode: 'invite' }, actor(host))
    const command = () => ({ eventId, commandId: randomUUID() })
    expect(await listEvents(other.id)).toEqual(expect.arrayContaining([expect.objectContaining({ id: eventId, invitationRequired: true, canJoin: false })]))
    await expect(joinEvent(command(), actor(other))).rejects.toThrow('Recruitment invitation required')
    await inviteRecruitmentMember({ ...command(), targetMemberId: friend.id }, actor(host))
    expect(await getEventDetail(friend.id, eventId)).toMatchObject({ canJoin: true })
    await closeEvent(command(), actor(host))
    const availability = await getAvailability(host.id, { eventId })
    if (availability?.status !== 'current') throw new Error('Expected an active round')
    const startAt = '2099-01-06T01:00:00.000Z'
    await submitAvailability({ ...command(), roundId: availability.roundId, participationId: availability.participationId, ranges: [{ startAt, endAt: '2099-01-06T03:00:00.000Z' }] }, actor(host))
    const final = await proposeSchedule({ ...command(), roundId: availability.roundId, startAt }, actor(host))
    await reopenRecruitment(command(), actor(host))
    if (final.phase !== 'final') throw new Error('Expected a confirmed solo event')
    const proposalId = final.proposalId
    await expect(acceptFinalTime({ ...command(), proposalId }, actor(other))).rejects.toThrow('Recruitment invitation required')
    expect(await getEventDetail(other.id, eventId)).toMatchObject({ canAcceptFinalTime: false })
    expect(await getEventDetail(friend.id, eventId)).toMatchObject({ canAcceptFinalTime: true })
    await acceptFinalTime({ ...command(), proposalId }, actor(friend))
    expect(await getEventDetail(friend.id, eventId)).toMatchObject({ participantCount: 2, joined: true })
  })

  it('lists only ready, active nonparticipants and exposes invite state to the host', async () => {
    const host = await member('host'); const candidate = await member('candidate'); const joined = await member('joined')
    await member('not-ready', { ready: false }); await member('inactive', { active: false })
    const made = await event(host)
    await joinEvent({ commandId: 'join', eventId: made.eventId }, { actorMemberId: joined.id })
    expect(await listRecruitmentInvites(made.eventId, { actorMemberId: host.id })).toEqual({ candidates: [{ memberId: candidate.id, displayName: candidate.name, subject: candidate.subject, profileImageUrl: null }], invitations: [] })
    await inviteRecruitmentMember({ commandId: 'invite', eventId: made.eventId, targetMemberId: candidate.id }, { actorMemberId: host.id })
    expect(await listRecruitmentInvites(made.eventId, { actorMemberId: host.id })).toEqual({ candidates: [], invitations: [{ memberId: candidate.id, displayName: candidate.name, state: 'pending' }] })
  })

  it('is host-only, keeps the recipient out of participation, and replays the original command', async () => {
    const host = await member('host'); const candidate = await member('candidate'); const other = await member('other')
    const made = await event(host)
    await expect(listRecruitmentInvites(made.eventId, { actorMemberId: other.id })).rejects.toThrow(EventError)
    await expect(inviteRecruitmentMember({ commandId: 'not-host', eventId: made.eventId, targetMemberId: candidate.id }, { actorMemberId: other.id })).rejects.toThrow(EventError)
    const input = { commandId: 'invite-once', eventId: made.eventId, targetMemberId: candidate.id }
    const first = await inviteRecruitmentMember(input, { actorMemberId: host.id })
    await expect(inviteRecruitmentMember(input, { actorMemberId: host.id })).resolves.toEqual(first)
    await expect(inviteRecruitmentMember({ ...input, commandId: 'invite-again' }, { actorMemberId: host.id })).resolves.toEqual(first)
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [made.eventId, candidate.id])).rowCount).toBe(0)
      expect((await client.query("SELECT 1 FROM notification_outbox WHERE kind='recruitment-invitation.v1' AND recipient_key=$1", [`member:${candidate.id}`])).rowCount).toBe(1)
    })
  })

  it('rejects unavailable targets and invitations after the last seat is filled', async () => {
    const host = await member('host'); const candidate = await member('candidate'); const notReady = await member('not-ready', { ready: false })
    const made = await event(host, 2)
    await expect(inviteRecruitmentMember({ commandId: 'not-ready', eventId: made.eventId, targetMemberId: notReady.id }, { actorMemberId: host.id })).rejects.toThrow('Invitation target is unavailable.')
    await joinEvent({ commandId: 'fill', eventId: made.eventId }, { actorMemberId: candidate.id })
    await expect(inviteRecruitmentMember({ commandId: 'full', eventId: made.eventId, targetMemberId: notReady.id }, { actorMemberId: host.id })).rejects.toThrow('Event is not accepting invitations.')
  })

  it('accepts invitations for a reopened final schedule only until play starts', async () => {
    const host = await member('host')
    const target = await member('target')
    const { eventId } = await event(host)
    const context = { actorMemberId: host.id }
    const proposalId = await db(async (client) => {
      const round = await client.query<{ id: string }>('INSERT INTO availability_rounds (event_id,deadline_at,closed_at) VALUES ($1,now(),now()) RETURNING id', [eventId])
      const proposal = await client.query<{ id: string }>(`INSERT INTO event_schedule_proposals
        (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status)
        SELECT $1,$2,id,now()+interval '1 day',now()+interval '25 hours',now(),'final'
        FROM event_participations WHERE event_id=$1 AND member_id=$3 RETURNING id`, [eventId, round.rows[0]!.id, host.id])
      const id = proposal.rows[0]!.id
      await client.query("UPDATE events SET phase='final',current_proposal_id=$2 WHERE id=$1", [eventId, id])
      return id
    })
    expect((await listRecruitmentInvites(eventId, context)).candidates).toEqual([{ memberId: target.id, displayName: target.name, subject: target.subject, profileImageUrl: null }])
    await inviteRecruitmentMember({ eventId, targetMemberId: target.id, commandId: randomUUID() }, context)
    await db((client) => client.query("UPDATE event_schedule_proposals SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour',deadline_at=now()-interval '3 hours' WHERE id=$1", [proposalId]))
    const late = await member('late')
    const list = await listRecruitmentInvites(eventId, context)
    expect(list.candidates).toEqual([])
    expect(list.invitations).toHaveLength(1)
    await expect(inviteRecruitmentMember({ eventId, targetMemberId: late.id, commandId: randomUUID() }, context)).rejects.toThrow('Event is not accepting invitations.')
  })

  it('keeps the host-facing delivery history after recruitment closes', async () => {
    const host = await member('host'); const candidate = await member('candidate')
    const made = await event(host)
    await inviteRecruitmentMember({ commandId: 'invite', eventId: made.eventId, targetMemberId: candidate.id }, { actorMemberId: host.id })
    await cancelEvent({ commandId: 'cancel', eventId: made.eventId }, { actorMemberId: host.id })
    expect(await listRecruitmentInvites(made.eventId, { actorMemberId: host.id })).toEqual({ candidates: [], invitations: [{ memberId: candidate.id, displayName: candidate.name, state: 'cancelled' }] })
  })
})
