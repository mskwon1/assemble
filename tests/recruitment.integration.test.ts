import { answerDiscordNudge, getDiscordReadiness, setDiscordConsent } from '../src/modules/identity/discord-delivery.js'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { type CreateEventInput, EventError, editEvent, cancelEvent, closeEvent, createEvent, getEventDetail, joinEvent, leaveEvent, listEvents, listMyEvents, reopenRecruitment, setEventPeriod } from '../src/modules/events/service.js'
import { inviteRecruitmentMember } from '../src/modules/events/invitations.server.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'
import { createDiscordClient } from '../src/modules/notifications/discord-client.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

type Member = { readonly id: string; readonly subject: string }

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function member(name: string, options: { readonly active?: boolean; readonly ready?: boolean } = {}): Promise<Member> {
  return withClient(async (client) => {
    const id = randomUUID()
    const subject = `discord-${name}-${id}`
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [id, name, `${id}@example.invalid`])
    const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,$4) RETURNING id", [id, subject, name, options.active === false ? 'inactive' : 'active'])
    const memberId = result.rows[0]!.id
    if (options.ready !== false) await client.query("INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now() - interval '2 minutes',now() - interval '2 minutes')", [memberId])
    return { id: memberId, subject }
  })
}

async function seedGame(appId = 730): Promise<void> {
  await withClient((client) => client.query('INSERT INTO steam_games (app_id,name,image_url) VALUES ($1,$2,$3)', [appId, `Game ${appId}`, null]).then(() => undefined))
}

async function create(host: Member, overrides: Partial<Parameters<typeof createEvent>[0]> = {}) {
  return createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 730, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 3, durationMinutes: 60, ...overrides }, { actorMemberId: host.id })
}

async function count(table: string, where = 'TRUE', values: unknown[] = []): Promise<number> {
  return withClient(async (client) => Number((await client.query<{ readonly count: string }>(`SELECT count(*) FROM ${table} WHERE ${where}`, values)).rows[0]!.count))
}

async function reset(): Promise<void> {
  await withClient(async (client) => {
    await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
  })
}

function fakeDiscord(onMessage: (content: string) => void) {
  return createDiscordClient(async (input, init) => {
    const url = String(input)
    if (url.endsWith('/users/@me/channels')) return Response.json({ id: 'fixture-channel' })
    onMessage((JSON.parse(String(init?.body ?? '{}')) as { readonly content?: string }).content ?? '')
    return Response.json({ id: 'fixture-message' })
  })
}

describe('recruitment commands (real PostgreSQL)', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => { process.env.DISCORD_BOT_TOKEN = 'test-token'; process.env.BETTER_AUTH_URL = 'https://schedule.example.test/ignored-path'; await reset(); await seedGame() })
  afterAll(reset)

  async function editInput(host: Member, eventId: string) {
    const detail = (await getEventDetail(host.id, eventId))!
    return { eventId, expectedVersion: detail.editVersion, commandId: randomUUID(), gameAppId: 730, minimum: 2, capacity: 3,
      durationMinutes: 60, recruitmentMode: 'open' as const, description: '새 모집 설명', period: { kind: 'week' as const, monday: '2099-01-05' } }
  }

  it('edits the same recruitment, preserving members and invitations and enforcing the new mode', async () => {
    const host = await member('host'), guest = await member('guest'), invited = await member('invited'), outsider = await member('outsider')
    const event = await create(host, { capacity: 5 })
    await joinEvent({ eventId: event.eventId, commandId: randomUUID() }, { actorMemberId: guest.id })
    await inviteRecruitmentMember({ eventId: event.eventId, targetMemberId: invited.id, commandId: randomUUID() }, { actorMemberId: host.id })
    // Older open recruitments retained only the delivery record for a DM invitation.
    await withClient(client => client.query('DELETE FROM event_recruitment_invitations WHERE event_id=$1', [event.eventId]))
    await seedGame(731)
    const data = { ...await editInput(host,event.eventId), gameAppId: 731, durationMinutes: 240, capacity: 4,
      recruitmentMode: 'invite' as const, period: { kind: 'day' as const, date: '2099-01-08' } }
    await expect(editEvent(data,{ actorMemberId: guest.id })).rejects.toThrow('Only the host')
    await editEvent(data,{ actorMemberId: host.id })
    expect(await getEventDetail(guest.id,event.eventId)).toMatchObject({ id: event.eventId, recruitmentMode: 'invite', game: { appId: 731 }, durationMinutes: 240, capacity: 4, participantCount: 2, joined: true, period: { kind: 'day' }, description: data.description })
    await expect(joinEvent({ eventId: event.eventId, commandId: randomUUID() }, { actorMemberId: outsider.id })).rejects.toThrow('invitation required')
    await expect(joinEvent({ eventId: event.eventId, commandId: randomUUID() }, { actorMemberId: invited.id })).resolves.toHaveProperty('eventId')
  })

  it('rejects a former host with an open edit form after an accepted transfer', async () => {
    const host = await member('former host')
    const successor = await member('new host')
    const { eventId } = await create(host)
    await joinEvent({ eventId, commandId: randomUUID() }, { actorMemberId: successor.id })
    const form = await editInput(host, eventId)
    const detail = (await getEventDetail(host.id, eventId))!
    const targetParticipationId = detail.participants.find(p => p.member.id === successor.id)!.id
    const offer = await requestHostTransfer({ eventId, commandId: randomUUID(), targetParticipationId }, { actorMemberId: host.id })
    await respondHostTransfer({ eventId, commandId: randomUUID(), transferId: offer.transferId, answer: 'accept' }, { actorMemberId: successor.id })
    await expect(editEvent(form, { actorMemberId: host.id })).rejects.toThrow('Only the host')
    await expect(editEvent(await editInput(successor, eventId), { actorMemberId: successor.id })).resolves.toHaveProperty('eventId', eventId)
  })

  it('serializes edits against one revision and replays the winner', async () => {
    const host = await member('host'), event = await create(host), ctx = { actorMemberId: host.id }
    const data = await editInput(host,event.eventId)
    const updates = [data, { ...data, commandId: randomUUID(), description: '두 번째 편집' }]
    const results = await Promise.allSettled(updates.map(change => editEvent(change,ctx)))
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')[0]).toMatchObject({ reason: new Error('Recruitment edit is stale.') })
    const winner = updates[results.findIndex(result => result.status === 'fulfilled')]!
    await expect(editEvent(winner,ctx)).resolves.toHaveProperty('eventId',event.eventId)
    await expect(editEvent({ ...winner, description: '다른 요청' },ctx)).rejects.toThrow('reused')
  })

  it.each(['week', 'undecided'] as const)('auto-closes once at current attendance with a %s period', async kind => {
    const host = await member('host'), first = await member('first'), second = await member('second')
    const event = await create(host, { capacity: 5 })
    for (const guest of [first,second]) await joinEvent({ eventId: event.eventId, commandId: randomUUID() }, { actorMemberId: guest.id })
    const data = await editInput(host,event.eventId), ctx = { actorMemberId: host.id }
    await expect(editEvent({ ...data, capacity: 2 },ctx)).rejects.toThrow('below current attendance')
    const change = { ...data, period: kind === 'week' ? data.period : { kind: 'undecided' as const } }
    const result = await editEvent(change,ctx)
    expect(result).toMatchObject({ recruitmentStatus: 'closed', phase: kind === 'week' ? 'availability' : 'uncoordinated' })
    expect(await editEvent(change,ctx)).toEqual(result)
    expect(await count('availability_rounds')).toBe(kind === 'week' ? 1 : 0)
    await expect(editEvent({ ...change, commandId: randomUUID(), description: '마감 후' },ctx)).rejects.toThrow('closed')
  })

  it('enforces web options before writing the recruitment, roster, announcement or receipt', async () => {
    const host = await member('web-host')
    const ctx = { actorMemberId: host.id }
    const input = baseCreate()
    for (const options of [
      { capacity: 21 }, { minimum: 21, capacity: 21 },
      { durationMinutes: 30 }, { durationMinutes: 180 }, { durationMinutes: 540 },
    ]) {
      await expect(createEvent({ ...input, ...options }, ctx)).rejects.toBeInstanceOf(EventError)
    }
    for (const table of ['events', 'event_participations', 'discord_recruitment_announcements', 'event_commands']) {
      expect(await count(table)).toBe(0)
    }
    for (const [index, durationMinutes] of [60, 120, 240, 360, 480].entries()) {
      const people = index === 0 ? 2 : 20
      const result = await createEvent({ ...input, commandId: index === 0 ? input.commandId : randomUUID(),
        minimum: people, capacity: people, durationMinutes }, ctx)
      expect(await getEventDetail(host.id, result.eventId)).toMatchObject({ minimum: people, capacity: people, durationMinutes })
    }
  })

  it('keeps successful receipts for earlier nonstandard inputs when the web request is retried', async () => {
    const host = await member('returning-host')
    const ctx = { actorMemberId: host.id }
    const input = { ...baseCreate(), capacity: 24, durationMinutes: 180 }
    const original = await createEvent(input, ctx, 'discord')
    await expect(createEvent(input, ctx)).resolves.toEqual(original)
    await expect(createEvent({ ...input, commandId: randomUUID() }, ctx)).rejects.toThrow('size')
    expect(await count('events')).toBe(1)
  })

  it('keeps historical sizes and durations on unrelated edits and rejects new unsupported values', async () => {
    const host = await member('host'), event = await create(host), ctx = { actorMemberId: host.id }
    await withClient(client => client.query('UPDATE events SET minimum=1,capacity=24,duration_minutes=90 WHERE id=$1',[event.eventId]).then(() => undefined))
    const data = { ...await editInput(host,event.eventId), minimum: 1, capacity: 24, durationMinutes: 90 }
    await expect(editEvent({ ...data, capacity: 25 },ctx)).rejects.toThrow('size')
    await expect(editEvent({ ...data, durationMinutes: 180 },ctx)).rejects.toThrow('duration')
    expect((await getEventDetail(host.id, event.eventId))?.editVersion).toBe(data.expectedVersion)
    expect(await count('event_commands', 'command_id=$1', [data.commandId])).toBe(0)
    await editEvent(data,ctx)
    expect(await getEventDetail(host.id,event.eventId)).toMatchObject({ minimum: 1, capacity: 24, durationMinutes: 90, description: data.description })
    const changeDuration = { ...data, commandId: randomUUID(), expectedVersion: (await getEventDetail(host.id, event.eventId))!.editVersion, durationMinutes: 240 }
    await editEvent(changeDuration, ctx)
    expect(await getEventDetail(host.id, event.eventId)).toMatchObject({ minimum: 1, capacity: 24, durationMinutes: 240 })
  })

  it('shares one Korean price across existing recruitments and keeps a stale-price recruitment joinable', async () => {
    const host = await member('price-host')
    const guest = await member('price-guest')
    const first = await create(host)
    await create(host)
    expect((await getEventDetail(host.id, first.eventId))?.game.price).toBeNull()

    const price = { kind: 'paid', currentWon: 8_800, originalWon: 44_000, discountPercent: 80 }
    await withClient((client) => client.query('UPDATE steam_games SET kr_price=$1,kr_price_checked_at=now() WHERE app_id=730', [price]))
    expect((await listEvents(guest.id)).map((party) => party.game.price)).toEqual([price, price])
    expect((await listMyEvents(host.id)).map((party) => party.game.price)).toEqual([price, price])

    await withClient((client) => client.query("UPDATE steam_games SET kr_price_checked_at=now()-interval '61 minutes' WHERE app_id=730"))
    expect((await getEventDetail(guest.id, first.eventId))?.game.price).toBeNull()
    await joinEvent({ eventId: first.eventId, commandId: 'join-without-price' }, { actorMemberId: guest.id })
    expect((await getEventDetail(guest.id, first.eventId))?.joined).toBe(true)
  })

  it('creates for an active host and strictly validates KST periods, limits, catalog, and command IDs', async () => {
    const host = await member('host')
    const created = await create(host)
    const detail = await getEventDetail(host.id, created.eventId)
    expect(detail).toMatchObject({ phase: 'uncoordinated', recruitmentStatus: 'open', participantCount: 1, period: { kind: 'week', startsAt: '2099-01-04T15:00:00.000Z', endsAt: '2099-01-11T15:00:00.000Z' } })

    for (const input of [
      { ...baseCreate(), commandId: 'bad command' },
      { ...baseCreate(), period: { kind: 'week' as const, monday: '2099-02-30' } },
      { ...baseCreate(), period: { kind: 'week' as const, monday: '2099-01-06' } },
      { ...baseCreate(), period: { kind: 'month' as const, year: 2099, month: 13 } },
      { ...baseCreate(), period: { kind: 'day' } as never },
      { ...baseCreate(), minimum: 1, capacity: 1 },
      { ...baseCreate(), minimum: 1, capacity: 4 },
      { ...baseCreate(), minimum: 3, capacity: 2 },
      { ...baseCreate(), durationMinutes: 45 },
      { ...baseCreate(), durationMinutes: 7 * 24 * 60 + 30 },
      { ...baseCreate(), capacity: Number.MAX_SAFE_INTEGER },
      { ...baseCreate(), gameAppId: 999_999 },
    ]) await expect(createEvent(input, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)

    const inactive = await member('inactive', { active: false })
    const notReady = await member('not-ready', { ready: false })
    await expect(create(inactive)).rejects.toBeInstanceOf(EventError)
    await expect(create(notReady)).resolves.toMatchObject({ dmNudge: true })
    const joined = await joinEvent({ eventId: created.eventId, commandId: 'opt-out-join' }, { actorMemberId: notReady.id })
    expect(joined.eventId).toBe(created.eventId)
    expect(joined.dmNudge).toBeUndefined()
  })

  it('offers once across concurrent successes, preserves dismissal and scopes the choice to one server', async () => {
    const first = await member('new-host', { ready: false })
    const make = (commandId: string) => createEvent({ ...baseCreate(), commandId }, { actorMemberId: first.id })
    const attempts = await Promise.all([make('first'), make('second')])
    expect(attempts.filter(result => result.dmNudge)).toHaveLength(1)
    const other = await withClient(async client => {
      const workspace = (await client.query("INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ('800000000000011191','800000000000011192','Nudge scope') RETURNING id")).rows[0].id
      return (await client.query(`INSERT INTO members(auth_user_id,discord_subject,workspace_id,display_name)
        SELECT auth_user_id,discord_subject,$2,display_name FROM members WHERE id=$1 RETURNING id`,[first.id,workspace])).rows[0].id as string
    })
    try {
      await answerDiscordNudge(first.id, false)
      expect(await getDiscordReadiness(first.id)).toEqual({ status: 'awaiting-consent' })
      expect((await make('third')).dmNudge).toBeUndefined()
      expect((await answerDiscordNudge(first.id, true)).consentedAt).toBeUndefined()
      const created = await createEvent({ ...baseCreate(), commandId:'other' },{ actorMemberId:other })
      expect(created.dmNudge).toBe(true)
      const enabled = await answerDiscordNudge(other,true)
      expect(enabled.consentedAt).toBeTruthy()
      expect(enabled.confirmedAt).toBeUndefined()
      expect((await getDiscordReadiness(first.id)).consentedAt).toBeUndefined()
      await setDiscordConsent(other,false)
      expect((await answerDiscordNudge(other,true)).consentedAt).toBeUndefined()
    } finally {
      await reset()
      await withClient(client => client.query("DELETE FROM guild_workspaces WHERE guild_id='800000000000011191'"))
    }
  })

  it('deduplicates concurrent create retries but rejects changed kind/payload and scopes receipts to the actor', async () => {
    const host = await member('host')
    const other = await member('other')
    const input = { ...baseCreate(), commandId: 'same-create' }
    const [first, second] = await Promise.all([createEvent(input, { actorMemberId: host.id }), createEvent(input, { actorMemberId: host.id })])
    expect(first).toEqual(second)
    expect(await count('events')).toBe(1)
    await expect(createEvent({ ...input, capacity: 4 }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
    await expect(joinEvent({ commandId: input.commandId, eventId: first.eventId }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
    await expect(createEvent({ ...input, commandId: input.commandId }, { actorMemberId: other.id })).resolves.toMatchObject({ eventId: expect.any(String) })
  })

  it('allows concurrent distinct create commands from the same actor without a lock-upgrade deadlock', async () => {
    const host = await member('host')
    const [first, second] = await Promise.all([
      createEvent({ ...baseCreate(), commandId: 'parallel-create-one' }, { actorMemberId: host.id }),
      createEvent({ ...baseCreate(), commandId: 'parallel-create-two' }, { actorMemberId: host.id }),
    ])
    expect(first.eventId).not.toBe(second.eventId)
    expect(await count('events')).toBe(2)
    expect(await count('event_commands', "kind='create'")).toBe(2)
  })

  it('replays a successful create receipt after Discord readiness is withdrawn, while retaining the active-member check', async () => {
    const host = await member('host')
    const input = { ...baseCreate(), commandId: 'replay-after-withdrawal' }
    const created = await createEvent(input, { actorMemberId: host.id })
    await withClient((client) => client.query('UPDATE discord_delivery_preferences SET consent_at=NULL WHERE member_id=$1', [host.id]))
    await expect(createEvent(input, { actorMemberId: host.id })).resolves.toEqual(created)
    await withClient((client) => client.query("UPDATE members SET status='inactive' WHERE id=$1", [host.id]))
    await expect(createEvent(input, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
    expect(await count('events')).toBe(1)
  })

  it('replays a successful create after its period ends but rejects a new command without claiming a receipt', async () => {
    const host = await member('host')
    const input = { ...baseCreate(), commandId: 'replay-after-period-end' }
    const created = await createEvent(input, { actorMemberId: host.id })
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2099-01-12T00:00:00.000Z'))
      await expect(createEvent(input, { actorMemberId: host.id })).resolves.toEqual(created)
      await expect(createEvent({ ...input, commandId: 'new-after-period-end' }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
      expect(await count('events')).toBe(1)
      expect(await count('event_commands', "kind='create'")).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('rolls every event, participation, receipt, round, and outbox change back with its caller transaction', async () => {
    const host = await member('host')
    await withClient(async (client) => {
      await client.query('BEGIN')
      const event = await createEvent(baseCreate(), { actorMemberId: host.id, client })
      await closeEvent({ eventId: event.eventId, commandId: 'close-rollback' }, { actorMemberId: host.id, client })
      await client.query('ROLLBACK')
    })
    for (const table of ['events', 'event_participations', 'event_commands', 'availability_rounds', 'notification_outbox']) expect(await count(table)).toBe(0)
  })

  it('serializes the final seat and creates exactly one availability round/request set', async () => {
    const host = await member('host')
    const one = await member('one')
    const two = await member('two')
    const event = await create(host, { capacity: 2 })
    const results = await Promise.allSettled([
      joinEvent({ eventId: event.eventId, commandId: 'join-one' }, { actorMemberId: one.id }),
      joinEvent({ eventId: event.eventId, commandId: 'join-two' }, { actorMemberId: two.id }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(await count('event_participations', 'event_id=$1 AND left_at IS NULL', [event.eventId])).toBe(2)
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(2)
  })

  it('notifies the host on manual close and treats concurrent manual/automatic close as one round', async () => {
    const host = await member('host')
    const created = await create(host, { capacity: 2 })
    const singleton = await closeEvent({ eventId: created.eventId, commandId: 'close-before-join' }, { actorMemberId: host.id })
    expect(singleton).toMatchObject({ phase: 'availability', recruitmentStatus: 'closed' })
    expect(await count('availability_rounds', 'event_id=$1', [singleton.eventId])).toBe(1)
    const availabilityMessages: string[] = []
    await withClient((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: fakeDiscord((message) => availabilityMessages.push(message)) }))
    const singletonDetail = await getEventDetail(host.id, singleton.eventId)
    expect(availabilityMessages).toHaveLength(1)
    expect(availabilityMessages[0]).toContain('Game 730')
    expect(availabilityMessages[0]).toMatch(/[가-힣]/)
    expect(availabilityMessages[0]).toContain(`https://schedule.example.test/parties/${singleton.eventId}/availability?roundId=${singletonDetail!.currentRoundId}`)

    const guest = await member('guest')
    const event = await create(host, { capacity: 2 })
    const results = await Promise.allSettled([
      closeEvent({ eventId: event.eventId, commandId: 'manual-close' }, { actorMemberId: host.id }),
      joinEvent({ eventId: event.eventId, commandId: 'auto-close' }, { actorMemberId: guest.id }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled').length).toBeGreaterThanOrEqual(1)
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
  })

  it('holds an undated recruitment closed until its host sets a concrete availability period', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { capacity: 2, period: { kind: 'undecided' }, description: '  같이 해요\r\n주말 저녁  ' })
    expect(await getEventDetail(host.id, event.eventId)).toMatchObject({ period: { kind: 'undecided' }, description: '같이 해요\n주말 저녁', recruitmentStatus: 'open', phase: 'uncoordinated', canSetPeriod: true })
    await expect(joinEvent({ eventId: event.eventId, commandId: 'undated-join' }, { actorMemberId: guest.id })).resolves.toMatchObject({ recruitmentStatus: 'closed', phase: 'uncoordinated' })
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(0)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(0)
    await expect(setEventPeriod({ eventId: event.eventId, commandId: 'not-host-set-period', period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: guest.id })).rejects.toBeInstanceOf(EventError)
    const result = await setEventPeriod({ eventId: event.eventId, commandId: 'host-set-period', period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id })
    await expect(setEventPeriod({ eventId: event.eventId, commandId: 'host-set-period', period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id })).resolves.toEqual(result)
    await expect(setEventPeriod({ eventId: event.eventId, commandId: 'host-set-period', period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2099-01-12T00:00:00.000Z'))
      await expect(setEventPeriod({ eventId: event.eventId, commandId: 'host-set-period', period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id })).resolves.toEqual(result)
    } finally {
      vi.useRealTimers()
    }
    expect(result).toMatchObject({ recruitmentStatus: 'closed', phase: 'availability' })
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(2)
    expect(await getEventDetail(host.id, event.eventId)).toMatchObject({ period: { kind: 'week', startsAt: '2099-01-04T15:00:00.000Z', endsAt: '2099-01-11T15:00:00.000Z' }, canSetPeriod: false, phase: 'availability' })
  })

  it('lets a host set an undated period while recruitment remains open, and closes an undated recruitment without requests', async () => {
    const host = await member('host')
    const open = await create(host, { period: { kind: 'undecided' }, capacity: 3 })
    await expect(setEventPeriod({ eventId: open.eventId, commandId: 'set-open-period', period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: host.id })).resolves.toMatchObject({ recruitmentStatus: 'open', phase: 'uncoordinated' })
    expect(await count('availability_rounds', 'event_id=$1', [open.eventId])).toBe(0)

    await expect(create(host, { period: { kind: 'undecided' }, minimum: 1, capacity: 1 })).rejects.toThrow('at least two')
    const manual = await create(host, { period: { kind: 'undecided' }, capacity: 3 })
    await expect(closeEvent({ eventId: manual.eventId, commandId: 'close-undated' }, { actorMemberId: host.id })).resolves.toMatchObject({ recruitmentStatus: 'closed', phase: 'uncoordinated' })
    expect(await count('availability_rounds', 'event_id=$1', [manual.eventId])).toBe(0)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(0)
  })

  it('keeps one availability round when concurrent period selections race and enforces undecided database bounds', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { period: { kind: 'undecided' }, capacity: 2 })
    await joinEvent({ eventId: event.eventId, commandId: 'join-before-race' }, { actorMemberId: guest.id })
    const results = await Promise.allSettled([
      setEventPeriod({ eventId: event.eventId, commandId: 'set-period-one', period: { kind: 'week', monday: '2099-01-05' } }, { actorMemberId: host.id }),
      setEventPeriod({ eventId: event.eventId, commandId: 'set-period-two', period: { kind: 'month', year: 2099, month: 1 } }, { actorMemberId: host.id }),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(await count('availability_rounds', 'event_id=$1', [event.eventId])).toBe(1)
    expect(await count('notification_outbox', "kind='availability-request.v1'")).toBe(2)

    const unchecked = await create(host, { period: { kind: 'undecided' }, capacity: 3 })
    await expect(withClient((client) => client.query("UPDATE events SET phase='availability' WHERE id=$1", [unchecked.eventId]))).rejects.toThrow()
    await expect(withClient((client) => client.query("UPDATE events SET period_starts_at=now() WHERE id=$1", [unchecked.eventId]))).rejects.toThrow()
  })

  it('allows an undated recruitment to reopen after a vacancy and preserves cancellation behavior', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { period: { kind: 'undecided' }, capacity: 2 })
    await joinEvent({ eventId: event.eventId, commandId: 'undated-join-for-reopen' }, { actorMemberId: guest.id })
    await leaveEvent({ eventId: event.eventId, commandId: 'undated-leave-for-reopen' }, { actorMemberId: guest.id })
    await expect(reopenRecruitment({ eventId: event.eventId, commandId: 'undated-reopen' }, { actorMemberId: host.id })).resolves.toMatchObject({ recruitmentStatus: 'open', phase: 'uncoordinated' })
    await expect(cancelEvent({ eventId: event.eventId, commandId: 'cancel-undated' }, { actorMemberId: host.id })).resolves.toMatchObject({ recruitmentStatus: 'closed', phase: 'cancelled' })
  })

  it('caps Discord undecided durations at the longest selectable month', async () => {
    const host = await member('host')
    const input = { ...baseCreate(), period: { kind: 'undecided' as const }, durationMinutes: 31 * 24 * 60 }
    const ctx = { actorMemberId: host.id }
    await expect(createEvent(input, ctx, 'discord')).resolves.toMatchObject({ eventId: expect.any(String) })
    await expect(createEvent({ ...input, commandId: randomUUID(), durationMinutes: input.durationMinutes + 30 }, ctx, 'discord')).rejects.toBeInstanceOf(EventError)
  })

  it('allows below-minimum manual close and rejects inactive/non-host/host-leave command calls', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const inactive = await member('inactive', { active: false })
    const event = await create(host, { minimum: 3, capacity: 4 })
    await expect(closeEvent({ eventId: event.eventId, commandId: 'close' }, { actorMemberId: host.id })).resolves.toMatchObject({ phase: 'availability' })
    await expect(closeEvent({ eventId: event.eventId, commandId: 'bad-close' }, { actorMemberId: guest.id })).rejects.toBeInstanceOf(EventError)
    await expect(joinEvent({ eventId: event.eventId, commandId: 'inactive-join' }, { actorMemberId: inactive.id })).rejects.toBeInstanceOf(EventError)
    await expect(leaveEvent({ eventId: event.eventId, commandId: 'host-leave' }, { actorMemberId: host.id })).rejects.toBeInstanceOf(EventError)
  })

  it('leaves a non-host once, cancels their pending request without reopening, and delivers to the current host', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { capacity: 2 })
    await joinEvent({ eventId: event.eventId, commandId: 'join' }, { actorMemberId: guest.id })
    const participation = (await withClient((client) => client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2', [event.eventId, guest.id]))).rows[0]!
    await leaveEvent({ eventId: event.eventId, commandId: 'leave' }, { actorMemberId: guest.id })
    const request = await withClient((client) => client.query<{ readonly state: string }>("SELECT state FROM notification_outbox WHERE kind='availability-request.v1' AND payload LIKE $1", [`%${participation.id}%`]))
    expect(request.rows[0]).toEqual({ state: 'cancelled' })
    const state = await withClient((client) => client.query<{ readonly state: string; readonly phase: string }>("SELECT recruitment_status AS state,phase FROM events WHERE id=$1", [event.eventId]))
    expect(state.rows[0]).toEqual({ state: 'closed', phase: 'availability' })
    const messages: string[] = []
    await withClient((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: fakeDiscord((message) => messages.push(message)) }))
    expect(messages.some((message) => message.includes('guest') && message.includes('Game 730') && message.includes(`https://schedule.example.test/parties/${event.eventId}`) && /[가-힣]/.test(message))).toBe(true)
  })

  it('assigns a fresh participation ID to a member who leaves and joins again', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { capacity: 3 })
    await joinEvent({ eventId: event.eventId, commandId: 'first-join' }, { actorMemberId: guest.id })
    const first = await withClient((client) => client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, guest.id]))
    await leaveEvent({ eventId: event.eventId, commandId: 'leave' }, { actorMemberId: guest.id })
    await joinEvent({ eventId: event.eventId, commandId: 'second-join' }, { actorMemberId: guest.id })
    const second = await withClient((client) => client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, guest.id]))
    expect(second.rows[0]!.id).not.toBe(first.rows[0]!.id)
  })

  it('preserves cancellation snapshots including host and delivers cancellation notices after old jobs are invalidated', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const event = await create(host, { capacity: 2 })
    await joinEvent({ eventId: event.eventId, commandId: 'join' }, { actorMemberId: guest.id })
    await cancelEvent({ eventId: event.eventId, commandId: 'cancel' }, { actorMemberId: host.id })
    await expect(leaveEvent({ eventId: event.eventId, commandId: 'leave-after-cancel' }, { actorMemberId: guest.id })).rejects.toBeInstanceOf(EventError)
    expect(await count('event_cancellation_recipients')).toBe(2)
    expect(await count('notification_outbox', "kind='event-cancelled.v1' AND state='scheduled'")).toBe(2)
    expect(await count('notification_outbox', "kind='availability-request.v1' AND state='cancelled'")).toBe(2)
    const messages: string[] = []
    await withClient((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: fakeDiscord((message) => messages.push(message)) }))
    expect(messages).toHaveLength(2)
    for (const message of messages) {
      expect(message).toContain('Game 730')
      expect(message).toContain(`https://schedule.example.test/parties/${event.eventId}`)
      expect(message).toMatch(/[가-힣]/)
    }
  })

  it('defers every event notification without provider HTTP when BETTER_AUTH_URL is missing or unsafe', async () => {
    const original = process.env.BETTER_AUTH_URL
    try {
      for (const baseUrl of [undefined, 'not-a-url', 'ftp://schedule.example.test', 'https://user:secret@schedule.example.test']) {
        await reset()
        await seedGame()
        const host = await member(`misconfigured-${baseUrl ?? 'missing'}`)
        const event = await create(host, { capacity: 2 })
        await closeEvent({ eventId: event.eventId, commandId: 'close-for-notification' }, { actorMemberId: host.id })
        if (baseUrl === undefined) delete process.env.BETTER_AUTH_URL
        else process.env.BETTER_AUTH_URL = baseUrl
        const messages: string[] = []
        await withClient((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: fakeDiscord((message) => messages.push(message)) }))
        expect(messages).toEqual([])
        const jobs = await withClient((client) => client.query<{ readonly state: string; readonly failureCode: string }>("SELECT state,failure_code AS \"failureCode\" FROM notification_outbox WHERE kind='availability-request.v1'"))
        expect(jobs.rows).toEqual([{ state: 'retry_wait', failureCode: 'configuration' }])
      }
    } finally {
      if (original === undefined) delete process.env.BETTER_AUTH_URL
      else process.env.BETTER_AUTH_URL = original
    }
  })

  it('returns actor-scoped list, mine, and detail DTOs without leaking inactive or cancelled events', async () => {
    const host = await member('host')
    const guest = await member('guest')
    const outsider = await member('outsider')
    const event = await create(host, { capacity: 3 })
    await joinEvent({ eventId: event.eventId, commandId: 'join' }, { actorMemberId: guest.id })
    expect(await listEvents(outsider.id)).toEqual([expect.objectContaining({ id: event.eventId, joined: false, canJoin: true, canLeave: false, canClose: false, canCancel: false })])
    expect(await listMyEvents(guest.id)).toEqual([expect.objectContaining({ id: event.eventId, joined: true, canLeave: true })])
    expect(await getEventDetail(guest.id, event.eventId)).toMatchObject({ id: event.eventId, participants: expect.arrayContaining([expect.objectContaining({ member: expect.objectContaining({ id: host.id }) }), expect.objectContaining({ member: expect.objectContaining({ id: guest.id }) })]) })
    await cancelEvent({ eventId: event.eventId, commandId: 'cancel' }, { actorMemberId: host.id })
    expect(await listEvents(outsider.id)).toEqual([])
    expect(await listMyEvents(guest.id)).toEqual([expect.objectContaining({ id: event.eventId, phase: 'cancelled' })])
  })
})

function baseCreate(): CreateEventInput {
  return { commandId: `command:${randomUUID()}`, gameAppId: 730, period: { kind: 'week' as const, monday: '2099-01-05' }, minimum: 2, capacity: 3, durationMinutes: 60 }
}
