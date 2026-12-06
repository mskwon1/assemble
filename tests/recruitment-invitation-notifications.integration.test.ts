import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { createEvent, type CreateEventInput } from '../src/modules/events/service.js'
import { eventNotificationHandlers } from '../src/modules/events/notifications.js'
import { createDiscordClient } from '../src/modules/notifications/discord-client.js'
import { inviteRecruitmentMember } from '../src/modules/events/invitations.server.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Person = { readonly id: string; readonly subject: string }
let nextGameAppId = 990001
let nextDiscordSubject = 0n

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function person(displayName: string, subject: string): Promise<Person> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, displayName, `${userId}@fixture.invalid`])
    const member = await client.query<{ readonly id: string }>('INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,\'active\') RETURNING id', [userId, subject, displayName])
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [member.rows[0]!.id])
    return { id: member.rows[0]!.id, subject }
  })
}

async function fixture(input: { readonly capacity: number; readonly hostSubject?: string; readonly gameName?: string; readonly period?: CreateEventInput['period'] }) {
  nextDiscordSubject += 1n
  const host = await person('민수', input.hostSubject ?? String(12345678901234567n + nextDiscordSubject))
  const target = await person('지수', String(22345678901234567n + nextDiscordSubject))
  const gameAppId = nextGameAppId++
  await db((client) => client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [gameAppId, input.gameName ?? '초대 게임']))
  const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId, period: input.period ?? { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: input.capacity, durationMinutes: 60 }, { actorMemberId: host.id })
  await inviteRecruitmentMember({ commandId: randomUUID(), eventId: event.eventId, targetMemberId: target.id }, { actorMemberId: host.id })
  return { eventId: event.eventId, host, target }
}

async function deliver(): Promise<{ readonly requests: readonly { readonly url: string; readonly body: Record<string, unknown> }[] }> {
  const requests: { url: string; body: Record<string, unknown> }[] = []
  const discord = createDiscordClient(async (input, init) => {
    const url = String(input)
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>
    requests.push({ url, body })
    return url.endsWith('/users/@me/channels') ? Response.json({ id: 'dm-channel' }) : Response.json({ id: 'dm-message' })
  })
  await db((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord, limit: 10 }))
  return { requests }
}

describe('recruitment invitation notifications (real PostgreSQL worker)', () => {
  const previousToken = process.env.DISCORD_BOT_TOKEN
  const previousOrigin = process.env.BETTER_AUTH_URL

  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => {
    await db(client => client.query("UPDATE guild_workspaces SET name='초대 서버' WHERE id=1").then(() => undefined))
    process.env.DISCORD_BOT_TOKEN = 'fixture-token'
    process.env.BETTER_AUTH_URL = 'https://invite.example.test'
    await db(async (client) => {
      await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_outbox CASCADE')
      await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord') ON CONFLICT (provider) DO UPDATE SET global_rate_limited_until=NULL,credential_blocked_at=NULL,block_reason=NULL")
    })
  })
  afterAll(async () => {
    if (previousToken === undefined) delete process.env.DISCORD_BOT_TOKEN; else process.env.DISCORD_BOT_TOKEN = previousToken
    if (previousOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = previousOrigin
    await db((client) => client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_outbox CASCADE').then(() => undefined))
  })

  it('delivers the host mention, safe game name, explicit range, and link without a ping', async () => {
    const value = await fixture({ capacity: 4, gameName: '<@12345678901234567> 게임' })
    const { requests } = await deliver()
    expect(requests).toHaveLength(2)
    expect(requests[0]).toMatchObject({ url: 'https://discord.com/api/v10/users/@me/channels', body: { recipient_id: value.target.subject } })
    expect(requests[1]?.body).toMatchObject({
      allowed_mentions: { parse: [] },
      content: `[초대 서버]\n<@${value.host.subject}>님이 ＜@\u200b12345678901234567＞ 게임 모집에 초대했습니다.\n방장: 민수\n예정 기간: 2099년 1월 5일~11일\n모집 인원: 최소 2명 · 최대 4명\n모집 보기: https://invite.example.test/parties/${value.eventId}`,
    })
    expect((await db((client) => client.query<{ readonly state: string }>("SELECT state FROM notification_outbox WHERE kind='recruitment-invitation.v1'"))).rows).toEqual([{ state: 'delivered' }])
  })

  it('includes only the selected Korean date in a single-day invitation', async () => {
    await fixture({ capacity: 4, period: { kind: 'day', date: '2099-01-01' } })
    expect((await deliver()).requests[1]?.body.content).toContain('플레이 날짜: 2099년 1월 1일\n')
  })

  it('uses the selected Korean calendar month even when its UTC start is in the previous year', async () => {
    await fixture({ capacity: 4, period: { kind: 'month', year: 2099, month: 1 } })
    expect((await deliver()).requests[1]?.body.content).toContain('예정 기간: 2099년 1월\n')
  })

  it('omits the schedule line for an undecided invitation', async () => {
    const value = await fixture({ capacity: 4, period: { kind: 'undecided' } })
    expect((await deliver()).requests[1]?.body.content).toBe(
      `[초대 서버]\n<@${value.host.subject}>님이 초대 게임 모집에 초대했습니다.\n방장: 민수\n모집 인원: 최소 2명 · 최대 4명\n모집 보기: https://invite.example.test/parties/${value.eventId}`,
    )
  })

  it('uses the current final time across Korean midnight when recruiting for a remaining seat', async () => {
    const { eventId, host } = await fixture({ capacity: 4 })
    await db(async (client) => {
      const round = await client.query<{ id: string }>('INSERT INTO availability_rounds (event_id,deadline_at,closed_at) VALUES ($1,now(),now()) RETURNING id', [eventId])
      const proposal = await client.query<{ id: string }>(`INSERT INTO event_schedule_proposals
        (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status)
        SELECT $1,$2,id,'2099-01-05T14:30:00Z','2099-01-05T15:30:00Z',now(),'final'
        FROM event_participations WHERE event_id=$1 AND member_id=$3 RETURNING id`, [eventId, round.rows[0]!.id, host.id])
      await client.query("UPDATE events SET phase='final',current_proposal_id=$2 WHERE id=$1", [eventId, proposal.rows[0]!.id])
    })
    const content = (await deliver()).requests[1]?.body.content
    expect(content).toContain('확정 일정(한국 시간): 2099년 1월 5일 오후 11:30 ~ 2099년 1월 6일 오전 12:30')
    expect(content).not.toContain('예정 기간')
  })

  it('shows identical minimum and maximum values explicitly', async () => {
    await fixture({ capacity: 2 })
    const { requests } = await deliver()
    expect(String(requests[1]?.body.content)).toContain('모집 인원: 2명')
  })

  it('cancels an invitation when the host subject is not a Discord snowflake or recruitment has closed', async () => {
    await fixture({ capacity: 4, hostSubject: 'fixture-host' })
    expect((await deliver()).requests).toHaveLength(0)
    expect((await db((client) => client.query<{ readonly state: string; readonly reason: string }>("SELECT state,failure_code AS reason FROM notification_outbox WHERE kind='recruitment-invitation.v1'"))).rows).toEqual([{ state: 'cancelled', reason: 'invalid_host_discord_subject' }])

    const valid = await fixture({ capacity: 4 })
    await db((client) => client.query("UPDATE events SET recruitment_status='closed' WHERE id=$1", [valid.eventId]))
    expect((await deliver()).requests).toHaveLength(0)
    expect((await db((client) => client.query<{ readonly state: string; readonly reason: string }>("SELECT state,failure_code AS reason FROM notification_outbox WHERE kind='recruitment-invitation.v1' AND payload::jsonb ->> 'eventId'=$1", [valid.eventId]))).rows).toEqual([{ state: 'cancelled', reason: 'stale_recruitment_invitation' }])
  })

  it.each(['joined', 'transferred'] as const)('suppresses a stale queued invite (%s)', async (change) => {
    const value = await fixture({ capacity: 4 })
    await db(async (client) => {
      if (change === 'joined') {
        await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [value.eventId, value.target.id])
      } else {
        const successor = await person('새 방장', '99999999999999999')
        await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [value.eventId, successor.id])
        await client.query('UPDATE events SET host_member_id=$2 WHERE id=$1', [value.eventId, successor.id])
      }
    })
    expect((await deliver()).requests).toHaveLength(0)
    const { rows } = await db((client) => client.query('SELECT state FROM notification_outbox WHERE kind=$1 AND semantic_key=$2', ['recruitment-invitation.v1', `event:${value.eventId}`]))
    expect(rows).toEqual([{ state: 'cancelled' }])
  })

  it('rejects malformed IDs before a handler query can cast them', async () => {
    const handler = eventNotificationHandlers.find((value) => value.kind === 'recruitment-invitation.v1')!
    await expect(handler.resolve({ client: { query: async () => { throw new Error('query must not run') } } as never, payload: { eventId: 'not-a-uuid', hostMemberId: randomUUID(), targetMemberId: randomUUID() }, recipientKey: 'member:any' })).resolves.toEqual({ status: 'cancel', reason: 'invalid_payload' })
  })
})
