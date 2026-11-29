import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { EventError, acceptFinalTime, cancelEvent, closeEvent, createEvent, getEventDetail, joinEvent, listEvents, reopenRecruitment } from '../src/modules/events/service.js'
import { submitAvailability, getAvailability } from '../src/modules/events/availability.js'
import { proposeSchedule } from '../src/modules/events/proposals.js'
import { inviteRecruitmentMember, listRecruitmentInvites } from '../src/modules/events/invitations.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Member = { readonly id: string; readonly name: string }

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
    return { id: row.rows[0]!.id, name }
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
  return createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity, durationMinutes: 60 }, { actorMemberId: host.id })
}

describe('recruitment invitations (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(reset)
  afterAll(reset)

  it('shows invite recruitment to everyone and checks the invited account for both join paths', async () => {
    const host = await member('host')
    const friend = await member('invited')
    const other = await member('other')
    const actor = (person: Member) => ({ actorMemberId: person.id })
    const input = { commandId: randomUUID(), gameAppId: 730, period: { kind: 'week' as const, monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }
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
    expect(await listRecruitmentInvites(made.eventId, { actorMemberId: host.id })).toEqual({ candidates: [{ memberId: candidate.id, displayName: candidate.name }], invitations: [] })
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
    expect((await listRecruitmentInvites(eventId, context)).candidates).toEqual([{ memberId: target.id, displayName: target.name }])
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
