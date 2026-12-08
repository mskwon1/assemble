import { listManagedRecruitments, moderateRecruitment } from '../src/modules/events/moderation.server.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { publishRecruitmentAnnouncements } from '../src/modules/discord/recruitment-announcements.server.js'
import type { DiscordChannelStatusClient } from '../src/modules/discord-channel-status/types.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'
import { cancelEvent, closeEvent, createEvent, editEvent, getEventDetail, joinEvent, leaveEvent, listMyEvents, reopenRecruitment } from '../src/modules/events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
const guildId = '600000000000000188'
const channelId = '600000000000000189'
const messageId = '600000000000000190'
let workspace: number
let actorMemberId: string

function transport() {
  return {
    getChannel: vi.fn<DiscordChannelStatusClient['getChannel']>(async () => ({ ok: true, channel: { id: channelId, guildId, type: 0 } })),
    create: vi.fn<DiscordChannelStatusClient['create']>(async () => ({ ok: true, messageId })),
    edit: vi.fn<DiscordChannelStatusClient['edit']>(async () => ({ ok: true, messageId })),
  }
}
async function batch(discord: DiscordChannelStatusClient) {
  const client = await pool.connect()
  try { return await publishRecruitmentAnnouncements(client, discord, undefined, 1) } finally { client.release() }
}
function inputs() {
  return { commandId: randomUUID(), gameAppId: 730, minimum: 2, capacity: 4, durationMinutes: 60,
    period: { kind: 'undecided' as const }, recruitmentMode: 'invite' as const, description: '같이 농장 꾸며요!\n초보 환영 @everyone' }
}
async function job(eventId: string) {
  return (await pool.query('SELECT * FROM discord_recruitment_announcements WHERE event_id=$1', [eventId])).rows[0]!
}
async function retry(eventId: string) {
  await pool.query('UPDATE discord_recruitment_announcements SET next_attempt_at=now() WHERE event_id=$1', [eventId])
}
function gate() {
  let open!: () => void
  const wait = new Promise<void>(resolve => { open = resolve })
  return { wait, open }
}
describe('public recruitment announcements', () => {
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', connectionString)
    vi.stubEnv('DISCORD_EVENTS_PUBLIC_ORIGIN', 'https://assemble.example')
    await migrateDatabase({ purpose: 'test' })
    workspace = (await pool.query("INSERT INTO guild_workspaces(name,guild_id,channel_id) VALUES ('QA',$1,$2) RETURNING id", [guildId, channelId])).rows[0].id
  })
  beforeEach(async () => {
    await pool.query('TRUNCATE events,steam_games,members,notification_provider_controls,"user" CASCADE')
    await pool.query("INSERT INTO notification_provider_controls(provider) VALUES ('discord')")
    await pool.query('UPDATE guild_workspaces SET channel_id=$2,recruitment_rate_limited_until=NULL WHERE id=$1', [workspace, channelId])
    await pool.query("INSERT INTO steam_games(app_id,name) VALUES (730,'Game @everyone')")
    const user = randomUUID()
    await pool.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [user, '방장', user+'@fixture.invalid'])
    actorMemberId = (await pool.query("INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$2,'방장','active') RETURNING id", [workspace,user])).rows[0].id
  })
  afterAll(async () => {
    await pool.query('TRUNCATE events,steam_games,members,"user" CASCADE')
    await pool.query('DELETE FROM guild_workspaces WHERE id=$1', [workspace])
    await pool.end()
    vi.unstubAllEnvs()
  })

  it('only a local administrator can cancel another host’s recruitment and remove the published card', async () => {
    const { eventId } = await createEvent(inputs(), { actorMemberId })
    const discord = transport()
    await batch(discord)
    const user = randomUUID()
    await pool.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [user,'관리자',user+'@fixture.invalid'])
    const {rows} = await pool.query(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role)
      VALUES ($1,$2,$2,'관리자','active','admin'),(1,$2,$2,'다른 서버 관리자','active','admin') RETURNING id,workspace_id`,[workspace,user])
    const admin = { actorMemberId: rows.find(r=>r.workspace_id===workspace).id }
    const external = { actorMemberId: rows.find(r=>r.workspace_id!==workspace).id }
    const command = { eventId, action:'cancel' as const, commandId:randomUUID() }
    await expect(listManagedRecruitments({state:'active',page:1},{actorMemberId})).rejects.toThrow('administrator')
    await expect(moderateRecruitment(command,{actorMemberId})).rejects.toThrow('administrator')
    await expect(moderateRecruitment(command,external)).rejects.toThrow('unavailable')
    expect((await listManagedRecruitments({state:'active',page:1},external)).items.map(r=>r.id)).not.toContain(eventId)
    await Promise.all([moderateRecruitment(command,admin),moderateRecruitment(command,admin)])
    expect((await listManagedRecruitments({state:'cancelled',page:1},admin)).items).toEqual([expect.objectContaining({id:eventId,handledBy:'관리자'})])
    expect((await getEventDetail(actorMemberId,eventId))?.phase).toBe('cancelled')
    await batch(discord)
    expect((await job(eventId)).next_attempt_at).toBeNull()
    const remove = { ...command,action:'remove' as const,commandId:randomUUID() }
    await moderateRecruitment(remove,admin)
    await moderateRecruitment({...remove,commandId:randomUUID()},admin)
    await batch(discord)
    expect(discord.edit.mock.calls.at(-1)?.[0].message).toEqual({ content:'관리자가 제거한 모집입니다.', embeds:[], components:[], allowed_mentions:{parse:[]} })
    expect((await pool.query('SELECT cancelled_by_member_id FROM event_cancellations WHERE event_id=$1',[eventId])).rows)
      .toEqual([{cancelled_by_member_id:admin.actorMemberId}])
    expect(await getEventDetail(actorMemberId,eventId)).toBeUndefined()
    expect((await listMyEvents(actorMemberId)).map(r=>r.id)).not.toContain(eventId)
    expect((await listManagedRecruitments({state:'removed',page:1},admin)).items).toEqual([expect.objectContaining({id:eventId,handledBy:'관리자'})])
    const fresh = await createEvent(inputs(), {actorMemberId})
    await moderateRecruitment({eventId:fresh.eventId,commandId:randomUUID(),action:'remove'},admin)
    expect(await getEventDetail(actorMemberId,fresh.eventId)).toBeUndefined()
    expect((await pool.query('SELECT count(*)::int AS n FROM event_cancellations WHERE event_id=$1',[fresh.eventId])).rows[0].n).toBe(1)
    await pool.query("UPDATE members SET role='member' WHERE id=$1",[admin.actorMemberId])
    await expect(moderateRecruitment(remove,admin)).rejects.toThrow('administrator')
  })

  it('publishes once across command replays and parallel workers, then edits the same public message', async () => {
    const form = inputs(), ctx = { actorMemberId }
    const { eventId } = await createEvent(form, ctx)
    await createEvent(form, ctx)
    const discord = transport()
    await Promise.all([batch(discord),batch(discord)])
    expect(discord.create).toHaveBeenCalledTimes(1)
    const sent = discord.create.mock.calls[0]![0]
    expect(sent.channelId).toBe(channelId)
    expect(sent.message.content).toContain('초대 모집 · **모집 중**')
    expect(sent.message.embeds).toEqual([{
      author: { name: '방장 · 방장' }, title: 'Game @\u200beveryone', color: 0x5865f2, description: '같이 농장 꾸며요!\n초보 환영 @\u200beveryone',
      image: { url: 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/header.jpg' },
      fields: [
        { name: '플레이 기간', value: '일정 미정', inline: true },
        { name: '플레이 시간', value: '1시간', inline: true },
        { name: '참가 인원', value: '1/4명 · 최소 2명', inline: true },
      ],
    }])
    expect(sent.message.content).not.toContain('@everyone')
    expect(JSON.stringify(sent.message)).not.toContain('@everyone')
    expect(sent.message.allowed_mentions).toEqual({ parse: [] })
    expect(sent.message.components[0]?.components[0]?.url).toBe('https://assemble.example/parties/' + eventId)
    expect(await job(eventId)).toMatchObject({ message_id: messageId, next_attempt_at: null })
    await editEvent({ ...form, commandId: randomUUID(), eventId, expectedVersion: (await getEventDetail(actorMemberId,eventId))!.editVersion, capacity: 5, recruitmentMode: 'open' },ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('자유 모집 · **모집 중**')
    expect(discord.edit.mock.lastCall![0].message.embeds![0]!.fields[2]!.value).toBe('1/5명 · 최소 2명')
    await closeEvent({ eventId, commandId: randomUUID() },ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0]).toMatchObject({ channelId, messageId, message: { content: expect.stringContaining('모집 마감') } })
    await cancelEvent({eventId, commandId: randomUUID()},ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('모집 취소')
    expect(discord.create).toHaveBeenCalledTimes(1)
  })

  it('updates play period, duration and descriptions independently, including removing a published description', async () => {
    const discord = transport(), ctx = { actorMemberId }, form = inputs()
    const { eventId } = await createEvent(form, ctx)
    const message = () => discord.edit.mock.lastCall![0].message.embeds![0]!
    await batch(discord)
    let values: Parameters<typeof editEvent>[0] = { ...form, eventId, expectedVersion: '' }
    async function update(changes: Partial<Parameters<typeof editEvent>[0]>) {
      const detail = (await getEventDetail(actorMemberId, eventId))!
      expect(detail.shareDescription).toBe(true)
      values = { ...values, ...changes, expectedVersion: detail.editVersion, commandId: randomUUID() }
      await editEvent(values, ctx)
      expect(await batch(discord)).toBe(1)
      expect(discord.edit.mock.lastCall![0].messageId).toBe(messageId)
    }
    await update({ period: { kind: 'day', date: '2099-01-01' } })
    expect(message().fields[0]!.value).toBe('2099년 1월 1일 (목)')
    await update({ period: { kind: 'week', monday: '2098-12-29' } })
    expect(message().fields[0]!.value).toBe('12월 29일–1월 4일')
    await update({ period: { kind: 'month', year: 2099, month: 1 } })
    expect(message().fields[0]!.value).toBe('2099년 1월')
    await update({ durationMinutes: 120 })
    expect(message().fields[1]!.value).toBe('2시간')
    await update({ description: '[링크](https://example.org) <@123>' })
    expect(message().description).not.toMatch(/https:\/\/|<@|\]\(/)
    await update({ description: null })
    expect(message().description).toBeUndefined()
  })

  it('refreshes active seat counts when someone joins or leaves below capacity', async () => {
    const discord = transport()
    const { eventId } = await createEvent({ ...inputs(), recruitmentMode: 'open' }, { actorMemberId })
    await batch(discord)
    const user = randomUUID()
    await pool.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [user, '참가자', user+'@fixture.invalid'])
    const member = await pool.query("INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$2,'참가자','active') RETURNING id", [workspace,user])
    const ctx = { actorMemberId: member.rows[0].id }
    await joinEvent({ commandId: randomUUID(), eventId }, ctx)
    expect(await batch(discord)).toBe(1)
    expect(discord.edit.mock.lastCall![0].message.embeds![0]!.fields[2]!.value).toBe('2/4명 · 최소 2명')
    const other = (await getEventDetail(actorMemberId,eventId))!.participants.find(person => person.member.id === ctx.actorMemberId)!
    const transfer = await requestHostTransfer({ commandId:randomUUID(), eventId, targetParticipationId:other.id },{ actorMemberId })
    expect(await batch(discord)).toBe(0)
    await respondHostTransfer({ commandId:randomUUID(), eventId, transferId:transfer.transferId, answer:'accept' },ctx)
    expect(await batch(discord)).toBe(1)
    expect(discord.edit.mock.lastCall![0]).toMatchObject({messageId, message:{embeds:[{author:{name:'방장 · 참가자'}}]}})
    await leaveEvent({ commandId: randomUUID(), eventId }, { actorMemberId })
    expect(await batch(discord)).toBe(1)
    expect(discord.edit.mock.lastCall![0].message.embeds![0]!.fields[2]!.value).toBe('1/4명 · 최소 2명')
    expect(discord.create).toHaveBeenCalledTimes(1)
  })

  it('upgrades a legacy public message without publishing its description, through backoff and later edits', async () => {
    const discord = transport(), ctx = { actorMemberId }, form = inputs()
    const { eventId } = await createEvent(form, ctx)
    await pool.query("UPDATE discord_recruitment_announcements SET message_id=$2,next_attempt_at=NULL,share_description=false WHERE event_id=$1",[eventId,messageId])
    discord.edit.mockResolvedValueOnce({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 5 } })
    await batch(discord)
    const row = await job(eventId)
    expect(row).toMatchObject({ card_version: 1, error_code: 'rate-limited' })
    await pool.query('UPDATE guild_workspaces SET recruitment_rate_limited_until=NULL WHERE id=$1',[workspace])
    expect(await batch(discord)).toBe(0)
    await retry(eventId)
    await batch(discord)
    expect(await job(eventId)).toMatchObject({ card_version: 3, next_attempt_at: null, share_description: false })
    expect(await batch(discord)).toBe(0)
    const detail = (await getEventDetail(actorMemberId, eventId))!
    expect(detail.shareDescription).toBe(false)
    await editEvent({ ...form, eventId, commandId: randomUUID(), expectedVersion: detail.editVersion, description: '비공개 내용 수정' },ctx)
    await batch(discord)
    expect(discord.edit).toHaveBeenCalledTimes(3)
    for (const [request] of discord.edit.mock.calls) {
      expect(request.messageId).toBe(messageId)
      expect(request.message.embeds![0]!.description).toBeUndefined()
    }
    expect(discord.create).not.toHaveBeenCalled()
  })

  it.each(['cancel','move','other guild'] as const)('stops the initial POST when the final scope check sees %s', async action => {
    const ctx = { actorMemberId }
    const { eventId } = await createEvent(inputs(), ctx)
    const discord = transport()
    discord.getChannel.mockImplementationOnce(async () => {
      if (action === 'cancel') await cancelEvent({ eventId, commandId: randomUUID() }, ctx)
      if (action === 'move') await pool.query('UPDATE guild_workspaces SET channel_id=$2 WHERE id=$1', [workspace, '600000000000000199'])
      return { ok: true, channel: { id: channelId, guildId: action === 'other guild' ? '600000000000000299' : guildId, type: 0 } }
    })
    await batch(discord)
    expect(discord.create).not.toHaveBeenCalled()
    expect((await job(eventId)).next_attempt_at).toBeNull()
  })

  it.each(['manual','capacity'] as const)('publishes the rich %s closure with the current participants once', async mode => {
    const discord = transport()
    const { eventId } = await createEvent({ ...inputs(), recruitmentMode: 'open', capacity: mode === 'capacity' ? 2 : 4 }, { actorMemberId })
    const host = '123456789012345678', peer = '234567890123456789', user = randomUUID()
    await pool.query('UPDATE members SET discord_subject=$1 WHERE id=$2', [host,actorMemberId])
    await pool.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [user,'guest',user+'@fixture.invalid'])
    const guest = (await pool.query("INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'guest','active') RETURNING id",[workspace,user,peer])).rows[0]!.id
    if (mode === 'manual') await batch(discord)
    await joinEvent({eventId,commandId:randomUUID()},{actorMemberId:guest})
    if (mode === 'manual') await closeEvent({eventId,commandId:randomUUID()},{actorMemberId})
    await batch(discord)
    const sent = mode === 'manual' ? discord.edit.mock.lastCall![0].message : discord.create.mock.lastCall![0].message
    expect(sent.content).toContain('모집 마감')
    expect(sent.embeds![0]!.fields).toContainEqual({ name:'참가자', value:`<@${host}> <@${peer}>`, inline:false })
    expect(sent.embeds![0]!.image).toBeDefined()
    expect(sent.allowed_mentions).toEqual({parse:[]})
    expect(await batch(discord)).toBe(0)
    expect(discord.create).toHaveBeenCalledTimes(1)
  })

  it('serializes a close during POST, then patches the acknowledged message', async () => {
    const ctx = { actorMemberId }
    const { eventId } = await createEvent(inputs(),ctx)
    const entered = gate(), resume = gate(), discord = transport()
    discord.create.mockImplementationOnce(async () => { entered.open(); await resume.wait; return { ok: true, messageId } })
    const publishing = batch(discord)
    await entered.wait
    const closing = closeEvent({ eventId, commandId: randomUUID() },ctx)
    try {
      const observer = await pool.connect()
      try {
        let blocked = false
        for (let i = 0; i < 50 && !blocked; i++) {
          blocked = (await observer.query("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM events%FOR UPDATE%') AS blocked")).rows[0].blocked
          if (!blocked) await new Promise(resolve => setTimeout(resolve, 20))
        }
        expect(blocked).toBe(true)
      } finally { observer.release() }
    } finally { resume.open(); await Promise.all([publishing, closing]) }
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('모집 마감')
    expect(discord.create).toHaveBeenCalledTimes(1)
  })

  it('keeps the first nonce window through 429 and patches the recovered message with the latest content', async () => {
    const form = inputs(), ctx = { actorMemberId }
    const { eventId } = await createEvent(form,ctx)
    const discord = transport()
    discord.create.mockResolvedValueOnce({ ok: false, failure: { code: 'timeout' } })
    await batch(discord)
    const first = await job(eventId)
    expect(first.first_post_at).toBeInstanceOf(Date)
    await editEvent({ ...form, eventId, commandId: randomUUID(), expectedVersion: (await getEventDetail(actorMemberId,eventId))!.editVersion, capacity: 6 },ctx)
    discord.create.mockResolvedValueOnce({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 6, global: true } })
    await retry(eventId); await batch(discord)
    expect((await job(eventId)).first_post_at).toEqual(first.first_post_at)
    await retry(eventId)
    expect(await batch(discord)).toBe(0)
    await pool.query("UPDATE notification_provider_controls SET global_rate_limited_until=NULL WHERE provider='discord'")
    await batch(discord); await batch(discord)
    expect(new Set(discord.create.mock.calls.map(([request]) => request.nonce)).size).toBe(1)
    expect(discord.edit.mock.lastCall![0]).toMatchObject({ messageId, message: { embeds: [{ fields: expect.arrayContaining([expect.objectContaining({ value: '1/6명 · 최소 2명' })]) }] } })
  })

  it('rechecks global backoff after channel verification and before the final POST', async () => {
    const discord = transport()
    const { eventId } = await createEvent(inputs(), { actorMemberId })
    discord.getChannel.mockImplementationOnce(async () => {
      await pool.query("UPDATE notification_provider_controls SET global_rate_limited_until=now()+interval '20 seconds' WHERE provider='discord'")
      return { ok: true, channel: { id: channelId, guildId, type: 0 } }
    })
    await batch(discord)
    expect(discord.create).not.toHaveBeenCalled()
    expect(await job(eventId)).toMatchObject({ error_code: 'rate-limited', first_post_at: null })
  })

  it('pauses other recruitments in the same channel for the provider retry-after period', async () => {
    const discord = transport()
    await createEvent(inputs(), { actorMemberId })
    await createEvent(inputs(), { actorMemberId })
    discord.create.mockResolvedValueOnce({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 8 } })
    await batch(discord)
    expect(await batch(discord)).toBe(0)
    expect(discord.create).toHaveBeenCalledTimes(1)
    const pending = await pool.query('SELECT count(*)::int AS n FROM discord_recruitment_announcements WHERE message_id IS NULL AND next_attempt_at IS NOT NULL')
    expect(pending.rows[0].n).toBe(2)
    await pool.query('UPDATE guild_workspaces SET recruitment_rate_limited_until=NULL WHERE id=$1', [workspace])
    await batch(discord)
    expect(discord.create).toHaveBeenCalledTimes(2)
  })

  it('shows final vacancy recruitment and rechecks the message at the scheduled start', async () => {
    const ctx = { actorMemberId }, discord = transport()
    const { eventId } = await createEvent({ ...inputs(), period: { kind: 'week', monday: '2099-01-05' } }, ctx)
    await batch(discord)
    await closeEvent({ eventId, commandId: randomUUID() }, ctx)
    const proposal = await pool.query(`INSERT INTO event_schedule_proposals(event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status)
      SELECT e.id,e.current_round_id,p.id,'2099-01-06 10:00Z','2099-01-06 11:00Z','2099-01-05 10:00Z','final'
      FROM events e JOIN event_participations p ON p.event_id=e.id WHERE e.id=$1 RETURNING id`,[eventId])
    await pool.query("UPDATE events SET phase='final',current_proposal_id=$2 WHERE id=$1", [eventId,proposal.rows[0].id])
    await reopenRecruitment({eventId,commandId:randomUUID()},ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('일정 확정 · 빈자리 모집 중')
    expect(discord.edit.mock.lastCall![0].message.embeds![0]!.fields[0]).toMatchObject({ name: '확정 일정', value: `<t:${Date.parse('2099-01-06T10:00:00Z') / 1000}:F>` })
    await pool.query('UPDATE discord_recruitment_announcements SET card_version=2 WHERE event_id=$1',[eventId])
    await batch(discord)
    expect(await job(eventId)).toMatchObject({ card_version: 3, next_attempt_at: new Date('2099-01-06T10:00:00Z') })
    expect(await batch(discord)).toBe(0)
    await closeEvent({eventId,commandId:randomUUID()},ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('일정 확정 · 모집 마감')
    expect((await job(eventId)).next_attempt_at).toBeNull()
    await reopenRecruitment({eventId,commandId:randomUUID()},ctx)
    await batch(discord)
    await pool.query("UPDATE event_schedule_proposals SET starts_at=now()-interval '1 minute', ends_at=now()+interval '59 minutes',deadline_at=now()-interval '2 minutes' WHERE id=$1",[proposal.rows[0].id])
    await retry(eventId)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('일정 확정 · 모집 마감')
    expect(discord.create).toHaveBeenCalledTimes(1)
    // An initial delivery delayed past the start must not announce this expired vacancy.
    await pool.query('UPDATE discord_recruitment_announcements SET message_id=NULL,next_attempt_at=now() WHERE event_id=$1',[eventId])
    await batch(discord)
    expect(discord.create).toHaveBeenCalledTimes(1)
    expect((await job(eventId)).error_code).toBe('closed_before_post')
  })

  it('never re-posts beyond the nonce window or re-creates a deleted public card', async () => {
    const discord = transport()
    const { eventId } = await createEvent(inputs(), { actorMemberId })
    await pool.query("UPDATE discord_recruitment_announcements SET first_post_at=now()-interval '5 minutes' WHERE event_id=$1", [eventId])
    await batch(discord)
    expect(discord.create).not.toHaveBeenCalled()
    expect((await job(eventId)).error_code).toBe('create_outcome_unknown')
    const other = await createEvent(inputs(), { actorMemberId })
    await batch(discord)
    await closeEvent({ eventId: other.eventId, commandId: randomUUID() },{ actorMemberId })
    discord.edit.mockResolvedValueOnce({ ok:false, failure:{ code:'not-found' } })
    await batch(discord); await batch(discord)
    expect(discord.create).toHaveBeenCalledTimes(1)
    expect((await job(other.eventId)).next_attempt_at).toBeNull()
  })
})
