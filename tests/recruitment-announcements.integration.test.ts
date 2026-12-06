import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { publishRecruitmentAnnouncements } from '../src/modules/discord/recruitment-announcements.server.js'
import type { DiscordChannelStatusClient } from '../src/modules/discord-channel-status/types.js'
import { cancelEvent, closeEvent, createEvent, editEvent, getEventDetail, reopenRecruitment } from '../src/modules/events/service.js'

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
    period: { kind: 'undecided' as const }, recruitmentMode: 'invite' as const, description: '회원 전용 모집 설명' }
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

  it('publishes once across command replays and parallel workers, then edits the same public message', async () => {
    const form = inputs(), ctx = { actorMemberId }
    const { eventId } = await createEvent(form, ctx)
    await createEvent(form, ctx)
    const discord = transport()
    await Promise.all([batch(discord),batch(discord)])
    expect(discord.create).toHaveBeenCalledTimes(1)
    const sent = discord.create.mock.calls[0]![0]
    expect(sent.channelId).toBe(channelId)
    expect(sent.message.content).toContain('초대 모집 · 모집 중 · 희망 인원 2~4명')
    expect(sent.message.content).not.toContain('@everyone')
    expect(sent.message.content).not.toContain(form.description)
    expect(sent.message.allowed_mentions).toEqual({ parse: [] })
    expect(sent.message.components[0]?.components[0]?.url).toBe('https://assemble.example/parties/' + eventId)
    expect(await job(eventId)).toMatchObject({ message_id: messageId, next_attempt_at: null })
    await editEvent({ ...form, commandId: randomUUID(), eventId, expectedVersion: (await getEventDetail(actorMemberId,eventId))!.editVersion, capacity: 5, recruitmentMode: 'open' },ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('자유 모집 · 모집 중 · 희망 인원 2~5명')
    await closeEvent({ eventId, commandId: randomUUID() },ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0]).toMatchObject({ channelId, messageId, message: { content: expect.stringContaining('모집 마감') } })
    await cancelEvent({eventId, commandId: randomUUID()},ctx)
    await batch(discord)
    expect(discord.edit.mock.lastCall![0].message.content).toContain('모집 취소')
    expect(discord.create).toHaveBeenCalledTimes(1)
  })

  it.each(['close','move','other guild'] as const)('stops the initial POST when the final scope check sees %s', async action => {
    const ctx = { actorMemberId }
    const { eventId } = await createEvent(inputs(), ctx)
    const discord = transport()
    discord.getChannel.mockImplementationOnce(async () => {
      if (action === 'close') await closeEvent({ eventId, commandId: randomUUID() }, ctx)
      if (action === 'move') await pool.query('UPDATE guild_workspaces SET channel_id=$2 WHERE id=$1', [workspace, '600000000000000199'])
      return { ok: true, channel: { id: channelId, guildId: action === 'other guild' ? '600000000000000299' : guildId, type: 0 } }
    })
    await batch(discord)
    expect(discord.create).not.toHaveBeenCalled()
    expect((await job(eventId)).next_attempt_at).toBeNull()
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
    expect(discord.edit.mock.lastCall![0]).toMatchObject({ messageId, message: { content: expect.stringContaining('2~6명') } })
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
    expect((await job(eventId)).next_attempt_at).toEqual(new Date('2099-01-06T10:00:00Z'))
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
