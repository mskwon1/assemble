import { beginEnrollment, createBootstrapInvitation, createInvitation, listInvitations, readSharedInvitation, revokeInvitation } from '../src/modules/identity/service.js'
import { getChannelStatusSettings } from '../src/modules/discord-channel-status/service.server.js'
import { getPublicationSettings } from '../src/modules/discord-events/service.js'
import { readAdminDirectory } from '../src/modules/identity/admin-directory.server.js'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { createEvent, editEvent, getEventDetail, joinEvent, listEvents, listMyEvents } from '../src/modules/events/service.js'
import { inviteRecruitmentMember, listRecruitmentInvites } from '../src/modules/events/invitations.server.js'
import { getAvailability } from '../src/modules/events/availability.js'
import { getProposal } from '../src/modules/events/proposals.js'
import { listConfirmedSchedules } from '../src/modules/events/calendar.js'
import { listInterestGames, setInterest } from '../src/modules/games/interests.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
const userId = randomUUID()
const gameId = 2119000001
const guildId = '1110000000000000119'
let workspace: number
let a: string
let b: string
let eventId: string

describe('the same Discord account participates separately in two servers', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = connectionString
    await migrateDatabase({ purpose: 'test' })
    await pool.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, '테스터', userId+'@fixture.invalid'])
    workspace = (await pool.query('INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ($1,$2,$3) RETURNING id', [guildId, '2220000000000000119', '두 번째 서버'])).rows[0].id
    const members = await pool.query('INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role) VALUES (1,$1,$1,$2,\'active\',\'admin\'),($3,$1,$1,$4,\'active\',\'member\') RETURNING id,workspace_id', [userId, 'A 회원', workspace, 'B 회원'])
    a = members.rows.find(row => row.workspace_id===1)!.id
    b = members.rows.find(row => row.workspace_id===workspace)!.id
    await pool.query('INSERT INTO discord_delivery_preferences(member_id,generation,consent_at,confirmed_at) SELECT id,1,now(),now() FROM members WHERE auth_user_id=$1', [userId])
    await pool.query('INSERT INTO steam_games(app_id,name) VALUES ($1,$2)', [gameId, '서버별 시험 게임'])
    const options = { commandId:'same-command', gameAppId:gameId, period: { kind:'week' as const, monday:'2099-01-05' }, minimum:2, capacity:3, durationMinutes:60 }
    eventId = (await createEvent(options, { actorMemberId:b })).eventId
    await createEvent(options, { actorMemberId:a })
  })
  afterAll(async () => {
    try {
      await pool.query('DELETE FROM events WHERE game_app_id=$1', [gameId])
      await pool.query('DELETE FROM event_commands WHERE actor_member_id IN (SELECT id FROM members WHERE auth_user_id=$1)', [userId])
      await pool.query('DELETE FROM "user" WHERE id=$1', [userId])
      await pool.query('DELETE FROM steam_games WHERE app_id=$1', [gameId])
      await pool.query('DELETE FROM guild_workspaces WHERE guild_id=$1', [guildId])
    } finally { await pool.end() }
  })
  it('scopes administrator directory reads to the selected membership', async () => {
    for (const tab of ['members','links','recruitment'] as const) {
      await expect(readAdminDirectory({tab,page:1,query:''},{actorMemberId:b})).rejects.toThrow('administrator')
    }
    expect((await readAdminDirectory({tab:'members',page:1,query:'B 회원'},{actorMemberId:a})).total).toBe(0)
    expect((await readAdminDirectory({tab:'members',page:1,query:'A 회원'},{actorMemberId:a})).items)
      .toEqual([expect.objectContaining({name:'A 회원',role:'admin',status:'active'})])
  })
  it('keeps invitation administration in the actor’s server and rechecks changed roles', async () => {
    const initial = await createBootstrapInvitation(workspace)
    const issued = await createInvitation(a)
    try {
      await expect(createBootstrapInvitation(1)).rejects.toThrow('administrator exists')
      const idsA = (await listInvitations(a)).map(link => link.id)
      expect(idsA).toContain(issued.id)
      expect(idsA).not.toContain(initial.id)
      await expect(revokeInvitation(initial.id, a)).rejects.toThrow('not available')

      for (const [role, status] of [['admin', 'inactive'], ['member', 'active']]) {
        await pool.query('UPDATE members SET role=$2,status=$3 WHERE id=$1', [b, role, status])
        await expect(listInvitations(b)).rejects.toThrow('administrator')
        await expect(createInvitation(b)).rejects.toThrow('administrator')
        await expect(revokeInvitation(initial.id, b)).rejects.toThrow('administrator')
        await expect(readAdminDirectory({tab:'links',page:1,query:''},{actorMemberId:b})).rejects.toThrow('administrator')
        await expect(getPublicationSettings({actorMemberId:b})).rejects.toThrow('administrator')
        await expect(getChannelStatusSettings({actorMemberId:b})).rejects.toThrow('administrator')
      }

      await pool.query("UPDATE members SET role='admin' WHERE id=$1", [b])
      expect(await listInvitations(b)).toEqual([expect.objectContaining({id:initial.id,revokedAt:null})])
      await expect(createBootstrapInvitation(workspace)).rejects.toThrow('administrator exists')
      await revokeInvitation(initial.id, b)
      expect((await listInvitations(b))[0]?.revokedAt).toEqual(expect.any(String))
    } finally {
      await pool.query("UPDATE members SET role='member',status='active' WHERE id=$1", [b])
      await pool.query('DELETE FROM invitations WHERE id=ANY($1::uuid[])', [[initial.id, issued.id]])
    }
  })
  it('reopens only live shared invites for their server administrators, including earlier links', async () => {
    const legacy = await createInvitation(a)
    const single = await createInvitation(a)
    await pool.query('UPDATE invitations SET server_shared=true WHERE id=$1', [legacy.id])
    vi.stubEnv('BETTER_AUTH_SECRET', 'workspace-shared-invite-test-secret')
    try {
      const token = await readSharedInvitation(legacy.id, a)
      expect(token).not.toEqual(legacy.token)
      const first = await beginEnrollment(legacy.token)
      const again = await beginEnrollment(token)
      const intents = await pool.query('SELECT DISTINCT invitation_id FROM enrollment_intents WHERE id=ANY($1::uuid[])', [[first.intentId, again.intentId]])
      expect(intents.rows).toEqual([{invitation_id:legacy.id}])
      await expect(readSharedInvitation(single.id, a)).rejects.toThrow('unavailable')
      await expect(readSharedInvitation(legacy.id, b)).rejects.toThrow('administrator')
      await pool.query("UPDATE members SET role='admin' WHERE id=$1", [b])
      await expect(readSharedInvitation(legacy.id, b)).rejects.toThrow('unavailable')
      await pool.query("UPDATE invitations SET expires_at=now()-interval '1 minute' WHERE id=$1", [legacy.id])
      await expect(readSharedInvitation(legacy.id, a)).rejects.toThrow('unavailable')
      await expect(beginEnrollment(token)).rejects.toThrow('unavailable')
      await pool.query("UPDATE invitations SET expires_at=now()+interval '1 day' WHERE id=$1", [legacy.id])
      await revokeInvitation(legacy.id, a)
      await expect(readSharedInvitation(legacy.id, a)).rejects.toThrow('unavailable')
      await expect(beginEnrollment(legacy.token)).rejects.toThrow('unavailable')
      await expect(beginEnrollment(token)).rejects.toThrow('unavailable')
    } finally {
      vi.unstubAllEnvs()
      await pool.query("UPDATE members SET role='member' WHERE id=$1", [b])
      await pool.query('DELETE FROM enrollment_intents WHERE invitation_id=$1', [legacy.id])
      await pool.query('DELETE FROM invitations WHERE id=ANY($1::uuid[])', [[legacy.id,single.id]])
    }
  })

  it('scopes feed, detail, join, candidates and direct invitations to the selected membership', async () => {
    expect((await listEvents(b)).map(e=>e.id)).toContain(eventId)
    expect((await listEvents(a)).map(e=>e.id)).not.toContain(eventId)
    expect(await getEventDetail(a,eventId)).toBeUndefined()
    const editVersion = (await getEventDetail(b, eventId))!.editVersion
    await expect(editEvent({ eventId, expectedVersion: editVersion, commandId: randomUUID(), gameAppId: gameId,
      period: { kind: 'undecided' }, minimum: 2, capacity: 3, durationMinutes: 60, recruitmentMode: 'open', description: '다른 서버' },
      { actorMemberId: a })).rejects.toThrow('Event is unavailable')
    expect((await listMyEvents(a)).map(event => event.id)).not.toContain(eventId)
    expect(await getAvailability(a,{eventId})).toBeUndefined()
    expect(await getProposal(a,{eventId,proposalId:randomUUID()})).toBeUndefined()
    await expect(joinEvent({eventId,commandId:randomUUID()},{actorMemberId:a})).rejects.toThrow('Event is unavailable')
    expect((await listRecruitmentInvites(eventId,{actorMemberId:b})).candidates.map(m=>m.memberId)).not.toContain(a)
    await expect(inviteRecruitmentMember({eventId,commandId:randomUUID(),targetMemberId:a},{actorMemberId:b})).rejects.toThrow()
    expect((await pool.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2',[eventId,a])).rowCount).toBe(0)
  })
  it('isolates confirmed public schedules and community interest in a shared Steam game', async () => {
    await setInterest(b, gameId, true)
    expect((await listInterestGames(b)).find(g=>g.appId===gameId)?.interestedMembers.map(m=>m.displayName)).toEqual(['B 회원'])
    expect((await listInterestGames(a)).find(g=>g.appId===gameId)).toBeUndefined()
    const round = await pool.query("INSERT INTO availability_rounds(event_id,deadline_at) VALUES ($1,'2099-01-05 10:00Z') RETURNING id", [eventId])
    const schedule = await pool.query(`INSERT INTO event_schedule_proposals(event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status)
      SELECT $1,$2,id,'2099-01-06 10:00Z','2099-01-06 11:00Z','2099-01-05 10:00Z','final'
      FROM event_participations WHERE event_id=$1 AND member_id=$3 RETURNING id`, [eventId, round.rows[0].id, b])
    await pool.query("UPDATE events SET phase='final',current_proposal_id=$2 WHERE id=$1",[eventId,schedule.rows[0].id])
    const range = { startsAt:'2099-01-01T00:00:00Z', endsAt:'2099-02-01T00:00:00Z' }
    expect((await listConfirmedSchedules(b,range)).map(e=>e.eventId)).toContain(eventId)
    expect((await listConfirmedSchedules(a,range)).map(e=>e.eventId)).not.toContain(eventId)
  })
})
