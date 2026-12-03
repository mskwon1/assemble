import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { handleDiscordInteraction, runDiscordInteractionBatch } from '../src/modules/discord/interactions.server.js'
import { productionComponentPurposes, productionInteractionAutocompleteRegistry, productionInteractionCommands, productionInteractionRegistry } from '../src/modules/discord/commands/production.server.js'
import { cancelEvent, closeEvent, createEvent, joinEvent, leaveEvent, listEventPage, listEvents, reopenRecruitment } from '../src/modules/events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' }); const keys = generateKeyPairSync('ed25519'); const configuration: GuildFixtureConfiguration = { applicationId: 'recruitment-app', publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), guildId: 'recruitment-guild', commandChannelId: 'recruitment-channel', encryptionKey: randomBytes(32).toString('base64') }
const epoch = 1_420_070_400_000; const issuedAt = Date.now()
function id(label: string): string { let hash = 0; for (const character of label) hash = (hash * 31 + character.charCodeAt(0)) & 0x3fffff; return ((BigInt(issuedAt - epoch) << 22n) | BigInt(hash)).toString() }
async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, events, steam_games, members, account, session, verification, "user" CASCADE')) }
async function member(subject: string): Promise<string> { return db(async (client) => { const user = `user-${subject}`; await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, subject, `${subject}@fixture.invalid`]); const row = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, subject, subject]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [row.rows[0]!.id]); return row.rows[0]!.id }) }
async function readiness(memberId: string, input: { readonly consent: boolean; readonly confirmed: boolean }): Promise<void> { await db((client) => client.query('UPDATE discord_delivery_preferences SET consent_at=$2,confirmed_at=$3 WHERE member_id=$1', [memberId, input.consent ? new Date() : null, input.confirmed ? new Date() : null])) }
function request(body: object): Request { const raw = JSON.stringify(body); const timestamp = String(Math.floor(Date.now() / 1000)); return new Request('http://fixture.invalid', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex') } }) }
function slash(label: string, subject: string, option: object): object { return { id: id(label), application_id: configuration.applicationId, token: `token-${label}`, type: 2, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: '약속', options: [option] } } }
function component(label: string, subject: string, customId: string, messageId: string): object { return { id: id(label), application_id: configuration.applicationId, token: `token-${label}`, type: 3, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, message: { id: messageId }, data: { custom_id: customId } } }
async function receive(body: object): Promise<void> { expect((await handleDiscordInteraction({ request: request(body), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })).status).toBe(200) }
async function work(): Promise<void> { await db((client) => runDiscordInteractionBatch({ client, configuration, registry: productionInteractionRegistry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } })) }
beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); return bindTestDiscordWorkspace(configuration) }); beforeEach(reset); afterAll(reset)

describe('Discord recruitment actions', () => {
  it.each([
    ['https://guide.example', '[스크린샷으로 보는 이용 가이드](https://guide.example/guide)'],
    ['invalid-origin', '웹의 모집 홈이나 내 설정에서 이용 가이드를 열 수 있습니다.'],
  ])('answers help privately in the configured channel with origin %s', async (origin, expectedGuide) => {
    const previous = process.env.BETTER_AUTH_URL
    process.env.BETTER_AUTH_URL = origin
    try {
      const actor = await member('reader')
      await readiness(actor, { consent: false, confirmed: false })
      const body = slash('help', 'reader', { type: 1, name: '도움말' })
      const dispatch = (payload: object) => handleDiscordInteraction({ request: request(payload), configuration, allowedCommands: productionInteractionCommands })
      expect((await dispatch({ ...body, channel_id: 'other-channel' })).status).toBe(403)
      expect((await dispatch({ ...body, guild_id: 'other-guild' })).status).toBe(403)
      const onboarding = await dispatch(slash('guest-help', 'not-enrolled', { type: 1, name: '도움말' }))
      expect(await onboarding.json()).toMatchObject({ type: 4, data: { flags: 64, content: expect.stringContaining('가입 초대') } })
      expect(await (await dispatch(body)).json()).toMatchObject({ type: 5, data: { flags: 64 } })
      await work()
      await db(async (client) => {
        const result = await client.query<{ receipt: string; state: string }>('SELECT receipt,state FROM discord_interaction_inbox WHERE interaction_id=$1', [id('help')])
        expect(result.rows[0]?.state).toBe('completed')
        const response = JSON.parse(result.rows[0]!.receipt) as { content: string }
        for (const action of ['목록', '만들기', '내일정', '마감']) expect(response.content).toContain(`/약속 ${action}`)
        expect(response.content).toContain(expectedGuide)
        expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0)
        expect((await client.query('SELECT 1 FROM discord_interaction_action_bindings')).rowCount).toBe(0)
      })
    } finally {
      if (previous === undefined) delete process.env.BETTER_AUTH_URL
      else process.env.BETTER_AUTH_URL = previous
    }
  })
  it.each([
    { option: '플레이시간', invalid: 45, corrected: '90', minutes: 90, label: '플레이 시간 (분, 30분 단위)' },
    { option: '소요시간', invalid: 169, corrected: '2', minutes: 120, label: '플레이 시간 (시간 단위)' },
  ])('retains the Steam selection and the unit of $option across corrections', async ({ option, invalid, corrected, minutes, label }) => {
    await member('host')
    await member('guest')
    await db(client => client.query("INSERT INTO steam_games (app_id,name) VALUES (84,'Modal fixture')"))
    const message = '123456789012345678'
    const dispatch = (body: object) => handleDiscordInteraction({ request: request(body), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
    const binding = async () => db(async client => (await client.query<{ key: string }>(
      "SELECT action_key AS key FROM discord_interaction_action_bindings WHERE purpose='recruitment.edit.v1' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1")).rows[0]!.key)
    const open = async (label: string, key: string) => (await dispatch(component(label, 'host', key, message))).json()
    const submit = (label: string, modal: string, entries: [string, string][]) => ({
      ...component(label, 'host', modal, message), type: 5, message: undefined,
      data: { custom_id: modal, components: entries.map(([name, value]) => ({ type: 18, component: { type: 4, custom_id: name, value } })) },
    })
    await receive(slash('bad-counts', 'host', { name: '만들기', options: [
      { name: '게임', value: '84' }, { name: '최소인원', value: 4 }, { name: '최대인원', value: 3 },
      { name: option, value: invalid }, { name: '모집방식', value: 'invite' }, { name: '설명', value: '회차 2' }, { name: '모집기간', value: '2099-01-08' },
    ] }))
    await work()
    const key = await binding()
    expect((await dispatch(component('stranger', 'guest', key, message))).status).toBe(403)
    expect((await dispatch(component('other-message', 'host', key, '123'))).status).toBe(403)
    const first = await open('open', key)
    expect(first).toMatchObject({ type: 9, data: { title: '인원 수정', components: [
      { component: { custom_id: 'minimum', value: '4' } }, { component: { custom_id: 'capacity', value: '3' } },
    ] } })
    expect(await open('reopen', key)).toEqual(first)
    const counts = submit('correct-counts', first.data.custom_id, [['minimum','4'],['capacity','5']])
    expect((await dispatch({ ...counts, message: { id: '123' } })).status).toBe(400)
    expect((await dispatch({ ...counts, member: { user: { id: 'guest' } } })).status).toBe(403)
    expect((await dispatch(submit('unexpected-field', first.data.custom_id, [['game','75']]))).status).toBe(403)
    expect((await dispatch(submit('repeat-field', first.data.custom_id, [['minimum','4'],['minimum','5']]))).status).toBe(403)
    await receive(counts)
    await work()
    expect(await (await dispatch(counts)).json()).toEqual({ type: 5, data: { flags: 64 } })
    expect((await dispatch(submit('correct-counts', first.data.custom_id, [['minimum','4'],['capacity','6']]))).status).toBe(409)
    const duration = await open('open-duration', await binding())
    expect(duration.data.components[0]).toMatchObject({ label, component: { custom_id: 'duration', value: String(invalid) } })
    const final = submit('fix-time', duration.data.custom_id, [['duration',corrected]])
    await receive(final)
    await receive({ ...final, id: id('fix-time-again'), message: { id: message } })
    await work()
    expect(await open('stale', key)).toMatchObject({ type: 4, data: { flags: 64 } })
    await db(async client => {
      expect((await client.query("SELECT game_app_id,minimum,capacity,duration_minutes,description,recruitment_mode,period_starts_at FROM events")).rows).toEqual([
        { game_app_id: 84, minimum: 4, capacity: 5, duration_minutes: minutes, description: '회차 2', recruitment_mode: 'invite', period_starts_at: new Date('2099-01-05T00:00:00+09:00') },
      ])
      expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(1)
      expect((await client.query("SELECT 1 FROM discord_interaction_inbox WHERE state <> 'completed'")).rowCount).toBe(0)
    })
  })
  it('explains draft expiry on click and submit without creating an event', async () => {
    await member('host')
    await receive(slash('expire-counts', 'host', { name: '만들기', options: [
      { name: '게임', value: '84' }, { name: '최소인원', value: 4 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 },
    ] }))
    await work()
    const key = await db(async client => (await client.query("UPDATE discord_interaction_action_bindings SET expires_at=now()-interval '1 second' RETURNING action_key")).rows[0].action_key)
    const click = component('expired', 'host', key, '123456789012345678')
    const modal = { ...click, type: 5, data: { custom_id: 'fix:' + key + ':123456789012345678', components: [] } }
    for (const body of [click, modal]) {
      const response = await handleDiscordInteraction({ request: request(body), configuration, componentPurposes: productionComponentPurposes })
      expect(await response.json()).toMatchObject({ type: 4, data: { flags: 64, content: expect.stringContaining('수정 시간이') } })
    }
    expect(await db(async client => (await client.query('SELECT 1 FROM events')).rowCount)).toBe(0)
  })

  it.each([['Stardew', 'name'], ['9007199254740992', 'unsafe'], ['0', 'zero'], ['-1', 'negative'], ['123.5', 'decimal'], [123, 'numeric']])('rejects invalid selected game %s without event writes', async (game, label) => {
    await member('host')
    const interaction = `invalid-game-${label}`
    await receive(slash(interaction, 'host', { name: '만들기', options: [{ name: '게임', value: game }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    await db(async (client) => { expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0); expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(0); const inbox = await client.query<{ readonly state: string; readonly receipt: string }>('SELECT state,receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id(interaction)]); expect(inbox.rows[0]).toMatchObject({ state: 'completed' }); expect(inbox.rows[0]!.receipt).toContain('게임 수정에서 상점 주소에 있는 앱 ID를 입력하십시오.') })
  })

  it.each([
    ['week without a baseline', { kind: 'week', options: [] }, '주 단위 모집은 기준일에 월요일 날짜(YYYY-MM-DD)를 입력하십시오. 연도와 월은 입력하지 않아도 됩니다.'],
    ['week with an invalid baseline', { kind: 'week', options: [{ name: '기준일', value: '2099-02-30' }] }, '주 단위 모집은 기준일에 월요일 날짜(YYYY-MM-DD)를 입력하십시오. 연도와 월은 입력하지 않아도 됩니다.'],
    ['week with a Saturday baseline', { kind: 'week', options: [{ name: '기준일', value: '2099-01-10' }] }, '주 단위 모집은 기준일에 월요일 날짜(YYYY-MM-DD)를 입력하십시오. 연도와 월은 입력하지 않아도 됩니다.'],
    ['month without a year', { kind: 'month', options: [{ name: '월', value: 1 }] }, '월 단위 모집은 연도와 월(1~12)을 입력하십시오. 기준일은 입력하지 않아도 됩니다.'],
    ['month without a month', { kind: 'month', options: [{ name: '연도', value: 2099 }] }, '월 단위 모집은 연도와 월(1~12)을 입력하십시오. 기준일은 입력하지 않아도 됩니다.'],
    ['month with an invalid month', { kind: 'month', options: [{ name: '연도', value: 2099 }, { name: '월', value: 13 }] }, '월 단위 모집은 연도와 월(1~12)을 입력하십시오. 기준일은 입력하지 않아도 됩니다.'],
  ])('explains %s without event or command writes', async (label, period, guidance) => {
    await member('host'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (76,'Period fixture')"))
    const interaction = `invalid-period-${label}`
    await receive(slash(interaction, 'host', { name: '만들기', options: [{ name: '게임', value: '76' }, { name: '기간', value: period.kind }, ...period.options, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0)
      expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(0)
      const inbox = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id(interaction)])
      expect(inbox.rows[0]!.receipt).toContain(guidance)
    })
  })

  it('creates valid week and month recruitments after period guidance validation', async () => {
    await member('host'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (75,'Valid period fixture')"))
    for (const [label, period] of [
      ['valid-week', [{ name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }]],
      ['valid-month', [{ name: '기간', value: 'month' }, { name: '연도', value: 2099 }, { name: '월', value: 1 }]],
    ] as const) await receive(slash(label, 'host', { name: '만들기', options: [{ name: '게임', value: '75' }, ...period, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    await db(async (client) => {
      expect((await client.query('SELECT period_kind FROM events ORDER BY period_kind')).rows).toEqual([{ period_kind: 'month' }, { period_kind: 'week' }])
      expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(2)
    })
  })

  it('creates an undecided recruitment with an optional normalized description and explains the next web action', async () => {
    await member('host')
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (85,'Undecided fixture')"))
    const previous = process.env.BETTER_AUTH_URL
    try {
      process.env.BETTER_AUTH_URL = 'https://cards.fixture/'
      await receive(slash('undecided-create', 'host', { name: '만들기', options: [{ name: '게임', value: '85' }, { name: '최소인원', value: 1 }, { name: '최대인원', value: 2 }, { name: '소요시간', value: 2 }, { name: '설명', value: '  같이 합니다\r\n`편하게`  ' }] }))
      await work()
      await db(async (client) => {
        expect((await client.query('SELECT duration_minutes,period_kind,period_starts_at,period_ends_at,description FROM events')).rows).toEqual([{ duration_minutes: 120, period_kind: 'undecided', period_starts_at: null, period_ends_at: null, description: '같이 합니다\n`편하게`' }])
        const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('undecided-create')])
        const content = JSON.parse(receipt.rows[0]!.receipt).content as string
        expect(content).toContain('일정은 아직 정하지 않았습니다.')
        expect(content).toContain('설명: 같이 합니다\n\\`편하게\\`')
      })
      await receive(slash('undecided-list', 'host', { name: '목록', options: [] }))
      await work()
      await db(async (client) => {
        const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('undecided-list')])
        const embed = JSON.parse(receipt.rows[0]!.receipt).embeds[0].description as string
        expect(embed).toContain('일정 미정')
        expect(embed).toContain('\\`편하게\\`')
      })
    } finally { if (previous === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = previous }
  })

  it('accepts the explicit undecided period choice', async () => {
    await member('host')
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (87,'Explicit undecided fixture')"))
    await receive(slash('explicit-undecided-create', 'host', { name: '만들기', options: [{ name: '게임', value: '87' }, { name: '최소인원', value: 1 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 }, { name: '기간', value: 'undecided' }] }))
    await work()
    await db(async (client) => {
      expect((await client.query('SELECT period_kind,period_starts_at,period_ends_at FROM events')).rows).toEqual([{ period_kind: 'undecided', period_starts_at: null, period_ends_at: null }])
      const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('explicit-undecided-create')])
      expect(receipt.rows[0]!.receipt).toContain('일정은 아직 정하지 않았습니다.')
    })
  })

  it('keeps the stored period and user description on new, refreshed, and legacy cancelled listings', async () => {
    const host = await member('host')
    await db(client => client.query("INSERT INTO steam_games(app_id, name) VALUES (812,'Legacy'),(813,'Pending'),(814,'Week'),(815,'Month')"))
    const openText = '일정 미정 · 방장이 웹에서 기간을 정할 수 있습니다.'
    const closedText = '일정 미정 · 방장이 웹에서 기간을 정하면 시간 조율을 시작합니다.'
    const options = { minimum: 1, capacity: 3, durationMinutes: 60, description: closedText }
    const actor = { actorMemberId: host }
    const pending = await createEvent({ ...options, commandId: 'pending', gameAppId: 813, period: { kind: 'undecided' } }, actor)
    for (const [gameAppId, period] of [
      [812, { kind: 'undecided' }], [814, { kind: 'week', monday: '2099-01-05' }], [815, { kind: 'month', year: 2099, month: 1 }],
    ] as const) {
      const event = await createEvent({ ...options, commandId: 'create-' + gameAppId, gameAppId, period }, actor)
      await cancelEvent({ commandId: 'cancel-' + gameAppId, eventId: event.eventId }, actor)
    }
    await receive(slash('mine-for-cancellation', 'host', { name: '내일정', options: [] }))
    await work()
    type Embed = { title: string; description: string }
    const find = (embeds: Embed[], name: string) => embeds.find(embed => embed.title.endsWith('. ' + name))!
    const periodLine = (embeds: Embed[], name: string) => find(embeds, name).description.split('\n')[2]
    const action = await db(async client => {
      const stored = (await client.query<{ id: string; receipt: string }>(
        'SELECT id,receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('mine-for-cancellation')])).rows[0]!
      const receipt = JSON.parse(stored.receipt) as { embeds: Embed[] }
      expect(periodLine(receipt.embeds, 'Legacy')).toBe('일정 미정')
      expect(periodLine(receipt.embeds, 'Pending')).toBe(openText)
      expect(periodLine(receipt.embeds, 'Week')).toMatch(/^주: .*2099/)
      expect(periodLine(receipt.embeds, 'Month')).toMatch(/^월: .*2099/)
      // Simulate the old, already-cancelled embed without touching the author's identical prose.
      const legacy = find(receipt.embeds, 'Legacy')
      legacy.description = legacy.description.replace('\n일정 미정\n', '\n' + closedText + '\n')
      await client.query('UPDATE discord_interaction_inbox SET receipt=$2 WHERE id=$1', [stored.id, JSON.stringify(receipt)])
      return (await client.query<{ key: string; message: string }>(
        "SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE source_inbox_id=$1 AND purpose='event.close.v1'", [stored.id])).rows[0]!
    })
    await closeEvent({ commandId: 'close-pending', eventId: pending.eventId }, actor)
    await receive(slash('mine-before-cancellation', 'host', { name: '내일정', options: [] }))
    await work()
    const closed = await db(async client => (await client.query<{ receipt: string }>(
      'SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('mine-before-cancellation')])).rows[0]!)
    expect(periodLine(JSON.parse(closed.receipt).embeds, 'Pending')).toBe(closedText)
    await cancelEvent({ commandId: 'cancel-pending', eventId: pending.eventId }, actor)
    const response = await handleDiscordInteraction({ request: request(component('old-cancelled-period', 'host', action.key, action.message)),
      configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
    const update = await response.json()
    expect(update.type).toBe(7)
    for (const name of ['Legacy', 'Pending']) {
      const { description } = find(update.data.embeds, name)
      expect(description).toMatch(/^모집 취소 ·/)
      expect(periodLine(update.data.embeds, name)).toBe('일정 미정')
      expect(description).toContain('\n설명:\n' + closedText)
    }
    expect(update.data.components[0].components[0].disabled).toBe(true)
  })

  it.each([{ label: 'too-long', value: '가'.repeat(501) }, { label: 'nul', value: 'bad\0text' }, { label: 'non-string', value: 1 }])('rejects an invalid optional description without event writes: $label', async ({ label, value }) => {
    await member('host')
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (86,'Description fixture')"))
    const interaction = `invalid-description-${label}`
    await receive(slash(interaction, 'host', { name: '만들기', options: [{ name: '게임', value: '86' }, { name: '최소인원', value: 1 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 }, { name: '설명', value }] }))
    await work()
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0)
      expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(0)
      const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id(interaction)])
      expect(receipt.rows[0]!.receipt).toContain('모집 설명은 500자 이내의 일반 텍스트로 입력하십시오.')
    })
  })

  it('uses only the configured URL origin in cards and omits invalid origins with a Korean message', async () => {
    await member('host'); await member('guest'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (81,'URL fixture')"))
    await receive(slash('url-create', 'host', { name: '만들기', options: [{ name: '게임', value: '81' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    const eventId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM events')).rows[0]!.id)
    const previous = process.env.BETTER_AUTH_URL
    try {
      process.env.BETTER_AUTH_URL = 'https://cards.fixture/ignored/path?value=untrusted'
      await receive(slash('url-valid', 'guest', { name: '목록', options: [] })); await work()
      await db(async (client) => { const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('url-valid')]); expect(receipt.rows[0]!.receipt).toContain(`https://cards.fixture/parties/${eventId}`); expect(receipt.rows[0]!.receipt).not.toContain('/ignored/path') })
      process.env.BETTER_AUTH_URL = 'https://user:password@cards.fixture/'
      await receive(slash('url-invalid', 'guest', { name: '목록', options: [] })); await work()
      await db(async (client) => { const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('url-invalid')]); expect(receipt.rows[0]!.receipt).toContain('웹 주소 설정이 필요합니다.'); expect(receipt.rows[0]!.receipt).not.toContain('cards.fixture') })
    } finally { if (previous === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = previous }
  })

  it('shows the reopened state when a participant clicks an expired button from a previously closed list', async () => {
    const host = await member('host')
    const guest = await member('guest')
    await db(client => client.query("INSERT INTO steam_games (app_id,name) VALUES (811,'Reopened card')"))
    const {eventId} = await createEvent({ commandId:'make', gameAppId:811, period:{kind:'undecided'}, minimum:1, capacity:3, durationMinutes:60 }, { actorMemberId:host })
    await joinEvent({ commandId:'join',eventId }, {actorMemberId:guest})
    await closeEvent({ commandId:'close',eventId }, {actorMemberId:host})
    await receive(slash('closed-list','guest',{ name:'목록',options:[] }))
    await work()
    const old = await db(async client => (await client.query<{key:string;message:string}>(
      "UPDATE discord_interaction_action_bindings SET expires_at=now()-interval '1 second' WHERE member_id=$1 AND purpose='event.leave.v1' RETURNING action_key AS key,message_id AS message", [guest])).rows[0]!)
    await reopenRecruitment({ commandId:'open',eventId }, {actorMemberId:host})
    const response = await handleDiscordInteraction({ request: request(component('closed-expired','guest',old.key,old.message)), configuration, allowedCommands:productionInteractionCommands, componentPurposes:productionComponentPurposes })
    expect(await response.json()).toMatchObject({type:7,data:{content:expect.stringContaining('버튼 만료'),embeds:[{description:expect.stringContaining('모집 중')}],components:[{components:[{disabled:true}]}]}})
  })

  it('shows expiry only on listings with buttons and removes a legacy hint from the other listing', async () => {
    const host = await member('host')
    const guest = await member('guest')
    await db(client => client.query("INSERT INTO steam_games (app_id,name) VALUES (811,'Mixed controls')"))
    const input = { gameAppId: 811, period: { kind: 'undecided' as const }, minimum: 1, capacity: 3, durationMinutes: 60 }
    await createEvent({ ...input, commandId: 'with-controls' }, { actorMemberId: host })
    await createEvent({ ...input, commandId: 'without-controls', recruitmentMode: 'invite' }, { actorMemberId: host })
    await receive(slash('mixed-controls', 'guest', { name: '목록', options: [] }))
    await work()

    const hint = '버튼은 15분 뒤 만료됩니다. 만료되면 /약속 목록을 다시 실행하십시오.'
    const original = await db(async client => {
      const binding = (await client.query<{ key: string; message: string; source: string }>(
        "UPDATE discord_interaction_action_bindings SET expires_at=now()-interval '1 second' WHERE member_id=$1 RETURNING action_key AS key,message_id AS message,source_inbox_id AS source", [guest])).rows
      expect(binding).toHaveLength(1)
      const action = binding[0]!
      const stored = (await client.query<{ receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE id=$1', [action.source])).rows[0]!
      const receipt = JSON.parse(stored.receipt) as { embeds: { description: string }[] }
      expect(receipt.embeds).toHaveLength(2)
      const untouched = receipt.embeds.find(embed => embed.description.includes('초대 모집'))!
      expect(untouched.description).not.toContain(hint)
      expect(receipt.embeds.find(embed => embed.description.includes('자유 모집'))?.description).toContain(hint)
      const originalText = untouched.description
      untouched.description += '\n' + hint
      await client.query('UPDATE discord_interaction_inbox SET receipt=$2 WHERE id=$1', [action.source, JSON.stringify(receipt)])
      return { ...action, originalText }
    })
    const response = await handleDiscordInteraction({ request: request(component('expired-mixed-controls', 'guest', original.key, original.message)),
      configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
    const update = await response.json()
    expect(update.type).toBe(7)
    expect(update.data.embeds).toContainEqual(expect.objectContaining({ description: original.originalText }))
    expect(update.data.embeds).toContainEqual(expect.objectContaining({ description: expect.stringContaining('버튼 만료') }))
    expect(update.data.components[0].components[0].disabled).toBe(true)
  })

  it('updates a closed item in the original private list and preserves another live join button', async () => {
    const host = await member('host')
    const guest = await member('guest')
    await db(client => client.query("INSERT INTO steam_games (app_id,name) VALUES (810,'Card game')"))
    const make = (commandId: string) => createEvent({ commandId, gameAppId: 810, period: { kind: 'undecided' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host })
    const ended = await make('first')
    const live = await make('second')
    await receive(slash('mixed-list', 'guest', { name: '목록', options: [] }))
    await work()
    const bindings = await db(async client => (await client.query<{ key: string; event: string; message: string }>(
      "SELECT action_key AS key,normalized_payload::jsonb->>'eventId' AS event,message_id AS message FROM discord_interaction_action_bindings WHERE member_id=$1 AND purpose='event.join.v1'", [guest])).rows)
    const old = bindings.find(b => b.event === ended.eventId)!
    const other = bindings.find(b => b.event === live.eventId)!
    await closeEvent({ eventId: ended.eventId, commandId: 'web-close' }, { actorMemberId: host })
    const response = await handleDiscordInteraction({ request: request(component('mixed-old','guest',old.key,old.message)), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
    const update = await response.json()
    expect(update).toMatchObject({ type: 7, data: { content: expect.stringContaining('모집 마감') } })
    const buttons = update.data.components.flatMap((row: { components: object[] }) => row.components)
    expect(buttons).toContainEqual(expect.objectContaining({ custom_id: old.key, disabled: true }))
    expect(buttons.find((b: { custom_id: string }) => b.custom_id === other.key)?.disabled).not.toBe(true)
    expect(update.data.embeds).toHaveLength(2)
    expect(JSON.stringify(update.data.embeds)).toContain('일정 미정')
    await receive(component('mixed-valid','guest',other.key,other.message))
    await work()
    expect(await db(async c => (await c.query('SELECT 1 FROM event_participations WHERE member_id=$1 AND event_id=$2',[guest,live.eventId])).rowCount)).toBe(1)
  })

  it('explains DM readiness failures, consumes the old join card, and accepts a fresh card after confirmation', async () => {
    const host = await member('host'); const guest = await member('guest'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (83,'Readiness fixture')"))
    const event = await createEvent({ commandId: 'readiness-create', gameAppId: 83, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 3, durationMinutes: 60 }, { actorMemberId: host })
    for (const [label, state] of [['missing-consent', { consent: false, confirmed: false }], ['missing-confirmation', { consent: true, confirmed: false }]] as const) {
      await readiness(guest, state)
      const previousOrigin = process.env.BETTER_AUTH_URL
      try {
        process.env.BETTER_AUTH_URL = 'https://settings.fixture/ignored/path'
        await receive(slash(`${label}-list`, 'guest', { name: '목록', options: [] })); await work()
        const card = await db(async (client) => (await client.query<{ readonly key: string; readonly message: string }>("SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE member_id=$1 AND purpose='event.join.v1' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1", [guest])).rows[0]!)
        await receive(component(`${label}-click`, 'guest', card.key, card.message)); await work()
        await db(async (client) => {
          expect((await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, guest])).rowCount).toBe(0)
          expect((await client.query('SELECT 1 FROM event_commands WHERE actor_member_id=$1', [guest])).rowCount).toBe(0)
          const result = await client.query<{ readonly receipt: string; readonly consumed: Date | null }>('SELECT i.receipt,b.consumed_at AS consumed FROM discord_interaction_inbox i JOIN discord_interaction_action_bindings b ON b.id=i.action_binding_id WHERE i.interaction_id=$1', [id(`${label}-click`)])
          expect(result.rows[0]!.receipt).toContain('Discord 수신 준비가 필요합니다.')
          expect(result.rows[0]!.receipt).toContain('https://settings.fixture/settings')
          expect(result.rows[0]!.receipt).toContain('/약속 목록')
          expect(result.rows[0]!.consumed).not.toBeNull()
        })
        await readiness(guest, { consent: true, confirmed: true })
        const stale = await handleDiscordInteraction({ request: request(component(`${label}-old`, 'guest', card.key, card.message)), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
        expect(await stale.json()).toMatchObject({ type: 7, data: { content: expect.stringContaining('/약속 목록'), components: expect.any(Array) } })
      } finally { if (previousOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = previousOrigin }
    }
    await receive(slash('readiness-fresh-list', 'guest', { name: '목록', options: [] })); await work()
    const fresh = await db(async (client) => (await client.query<{ readonly key: string; readonly message: string }>("SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE member_id=$1 AND purpose='event.join.v1' AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1", [guest])).rows[0]!)
    await receive(component('readiness-fresh-join', 'guest', fresh.key, fresh.message)); await work()
    await db(async (client) => expect((await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [event.eventId, guest])).rowCount).toBe(1))
  })

  it('explains create readiness failures without unsafe settings links or domain writes', async () => {
    const host = await member('host'); await readiness(host, { consent: true, confirmed: false }); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (84,'Create readiness fixture')"))
    const previousOrigin = process.env.BETTER_AUTH_URL
    try {
      process.env.BETTER_AUTH_URL = 'https://user:password@settings.fixture/'
      await receive(slash('readiness-create-fail', 'host', { name: '만들기', options: [{ name: '게임', value: '84' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
      await db(async (client) => {
        expect((await client.query('SELECT 1 FROM events')).rowCount).toBe(0)
        expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(0)
        const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('readiness-create-fail')])
        expect(receipt.rows[0]!.receipt).toContain('Discord 수신 준비가 필요합니다.')
        expect(receipt.rows[0]!.receipt).toContain('준비 후 다시 시도')
        expect(receipt.rows[0]!.receipt).not.toContain('settings.fixture')
      })
      await readiness(host, { consent: true, confirmed: true })
      const retry = await db(async client => (await client.query("SELECT action_key FROM discord_interaction_action_bindings WHERE purpose='recruitment.retry.v1'")).rows[0].action_key)
      await receive(component('ready-create', 'host', retry, '123456789012345678'))
      await work()
      expect(await db(async client => (await client.query('SELECT game_app_id, minimum, capacity, duration_minutes FROM events')).rows)).toEqual([
        { game_app_id: 84, minimum: 2, capacity: 3, duration_minutes: 60 },
      ])
    } finally { if (previousOrigin === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = previousOrigin }
  })

  it('returns no autocomplete choices for unfocused or non-create options without a write', async () => {
    await member('host'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (82,'Negative autocomplete')"))
    for (const [label, option] of [['unfocused', { name: '만들기', options: [{ name: '게임', value: 'Negative', focused: false }] }], ['wrong-subcommand', { name: '목록', options: [{ name: '게임', value: 'Negative', focused: true }] }]] as const) {
      const body = { id: id(label), application_id: configuration.applicationId, token: `${label}-token`, type: 4, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: 'host' } }, data: { name: '약속', options: [option] } }
      const response = await handleDiscordInteraction({ request: request(body), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes, autocompleteRegistry: productionInteractionAutocompleteRegistry })
      expect(response.status).toBe(200); expect((await response.json() as { readonly data: { readonly choices: readonly unknown[] } }).data.choices).toEqual([])
    }
    await db(async (client) => { expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0); expect((await client.query('SELECT 1 FROM discord_interaction_action_bindings')).rowCount).toBe(0) })
  })

  it('admits exactly one participant when a web join races a signed Discord last-seat button', async () => {
    await member('host'); const discordMember = await member('discord'); const webMember = await member('web'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (80,'Last seat')"))
    await receive(slash('seat-create', 'host', { name: '만들기', options: [{ name: '게임', value: '80' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 }] })); await work()
    const eventId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM events')).rows[0]!.id)
    await receive(slash('seat-list', 'discord', { name: '목록', options: [] })); await work()
    const binding = await db(async (client) => (await client.query<{ readonly key: string; readonly message: string }>("SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE purpose='event.join.v1'")).rows[0]!)
    await receive(component('seat-discord', 'discord', binding.key, binding.message))
    const outcomes = await Promise.allSettled([joinEvent({ commandId: 'web-last-seat', eventId }, { actorMemberId: webMember }), work()])
    expect(outcomes.some((outcome) => outcome.status === 'fulfilled')).toBe(true)
    await db(async (client) => {
      expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [eventId])).rows).toEqual([{ count: '2' }])
      const admitted = await client.query<{ readonly memberId: string }>('SELECT member_id AS "memberId" FROM event_participations WHERE event_id=$1 AND member_id IN ($2,$3) AND left_at IS NULL', [eventId, discordMember, webMember])
      expect(admitted.rowCount).toBe(1)
      const command = await client.query<{ readonly result: string }>("SELECT result FROM event_commands WHERE command_id=$1", [`discord:${configuration.applicationId}:${id('seat-discord')}`])
      expect(command.rowCount === 0 || command.rows[0]!.result !== '{}').toBe(true)
    })
  })

  it('returns at most twenty focused create-game autocomplete choices without an inbox write', async () => {
    await member('host'); await db(async (client) => { for (let index = 1; index <= 21; index += 1) await client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [100 + index, `Focus ${index}`]) })
    const body = { id: id('autocomplete'), application_id: configuration.applicationId, token: 'autocomplete-token', type: 4, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: 'host' } }, data: { name: '약속', options: [{ name: '만들기', options: [{ name: '게임', value: 'Focus', focused: true }] }] } }
    const response = await handleDiscordInteraction({ request: request(body), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes, autocompleteRegistry: productionInteractionAutocompleteRegistry })
    expect(response.status).toBe(200); expect((await response.json() as { readonly data: { readonly choices: readonly unknown[] } }).data.choices).toHaveLength(20)
    await db(async (client) => expect((await client.query('SELECT 1 FROM discord_interaction_inbox')).rowCount).toBe(0))
  })

  it('keeps Discord pages at four items with a stable cursor while web listing stays unlimited', async () => {
    const host = await member('host'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (79,'Page fixture')"))
    for (let index = 0; index < 5; index += 1) await createEvent({ commandId: `web-page-${index}`, gameAppId: 79, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host })
    const first = await db((client) => listEventPage(client, { actorMemberId: host, mode: 'all' }))
    expect(first.events).toHaveLength(4); expect(first.nextCursor).not.toBeNull()
    const second = await db((client) => listEventPage(client, { actorMemberId: host, mode: 'all', cursor: first.nextCursor! }))
    expect(second.events).toHaveLength(1); expect(second.nextCursor).toBeNull()
    await expect(listEvents(host)).resolves.toHaveLength(5)
  })

  it('shows the matching slash command when a list has a next button, including on a used card', async () => {
    const host = await member('host')
    await db(client => client.query("INSERT INTO steam_games (app_id,name) VALUES (79,'Page fixture')"))
    for (let i = 0; i < 5; i++) {
      await createEvent({ commandId: 'page-' + i, gameAppId: 79, period: { kind: 'undecided' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host })
    }
    type Page = { content: string; components?: { components: { label: string; custom_id: string }[] }[] }
    const receipt = (label: string) => db(async client => {
      const result = await client.query<{ receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id(label)])
      return JSON.parse(result.rows[0]!.receipt) as Page
    })
    const nextButton = (page: Page) => page.components?.flatMap(row => row.components).find(button => button.label === '다음 목록')
    for (const action of ['목록', '내일정', '마감']) {
      const label = 'nav-' + action
      const hint = `목록 이동은 15분 동안 사용할 수 있습니다. 만료되면 /약속 ${action} 명령으로 다시 여십시오.`
      await receive(slash(label, 'host', { name: action, options: [] }))
      await work()
      const first = await receipt(label)
      expect(first.content).toContain(hint)
      const next = nextButton(first)!
      expect(next).toBeDefined()
      const message = '123456789012345678'
      await receive(component(label + '-next', 'host', next.custom_id, message))
      await work()
      const last = await receipt(label + '-next')
      expect(nextButton(last)).toBeUndefined()
      expect(last.content).not.toContain('목록 이동')
      // Old receipts had no recovery text. Their original page binding still identifies the list.
      await db(client => client.query("UPDATE discord_interaction_inbox SET receipt=jsonb_set(receipt::jsonb,'{content}',to_jsonb(''::text))::text WHERE interaction_id=$1", [id(label)]))
      const used = await handleDiscordInteraction({ request: request(component(label + '-used', 'host', next.custom_id, message)),
        configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
      expect(await used.json()).toMatchObject({ type: 7, data: { content: '이미 사용한 버튼 · ' + hint } })
      if (action === '내일정') {
        await db(client => client.query("UPDATE discord_interaction_action_bindings SET normalized_payload=(normalized_payload::jsonb - 'mode')::text WHERE action_key=$1", [next.custom_id]))
        const unknown = await handleDiscordInteraction({ request: request(component(label + '-unknown', 'host', next.custom_id, message)),
          configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })
        expect(await unknown.json()).toMatchObject({ type: 7, data: { content: '이미 사용한 버튼 · 목록을 처음 열 때 사용한 /약속 명령을 다시 실행하십시오.' } })
      }
    }
  })

  it('shows Korean Steam prices and the store link in recruitment cards and creation receipts', async () => {
    await member('host')
    await db(async (client) => {
      await client.query('INSERT INTO steam_games (app_id,name,kr_price,kr_price_checked_at) VALUES ($1,$2,$3,now())', [91, '가격 모집', JSON.stringify({ kind: 'paid', currentWon: 8000, originalWon: 16000, discountPercent: 50 })])
    })
    await receive(slash('price-create', 'host', { name: '만들기', options: [{ name: '게임', value: '91' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 1 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 }] }))
    await work()
    await receive(slash('price-list', 'host', { name: '목록', options: [] }))
    await work()
    await db(async (client) => {
      const created = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('price-create')])
      expect(created.rows[0]!.receipt).toContain('Steam 한국 상점: 8,000원 · 50% 할인 (정가 16,000원)')
      expect(created.rows[0]!.receipt).toContain('<https://store.steampowered.com/app/91/?cc=kr>')
      const listed = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('price-list')])
      expect(JSON.parse(listed.rows[0]!.receipt).embeds[0].description).toContain('Steam 한국 상점: 8,000원 · 50% 할인 (정가 16,000원)')
      expect(JSON.parse(listed.rows[0]!.receipt).embeds[0].description).toContain('https://store.steampowered.com/app/91/?cc=kr')
    })
  })

  it('shows a regular price and identifies unavailable prices without inventing a discount', async () => {
    const host = await member('host')
    await db(async (client) => {
      await client.query('INSERT INTO steam_games (app_id,name,kr_price,kr_price_checked_at) VALUES ($1,$2,$3,now()),($4,$5,NULL,NULL)', [92, '정가 모집', JSON.stringify({ kind: 'paid', currentWon: 16000, originalWon: 16000, discountPercent: 0 }), 93, '미확인 모집'])
    })
    await createEvent({ commandId: 'regular-price', gameAppId: 92, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 2, durationMinutes: 60 }, { actorMemberId: host })
    await createEvent({ commandId: 'unknown-price', gameAppId: 93, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 2, durationMinutes: 60 }, { actorMemberId: host })
    await receive(slash('price-states', 'host', { name: '목록', options: [] }))
    await work()
    await db(async (client) => {
      const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('price-states')])
      const descriptions = JSON.parse(receipt.rows[0]!.receipt).embeds.map((embed: { readonly description: string }) => embed.description).join('\n')
      expect(descriptions).toContain('Steam 한국 상점: 16,000원')
      expect(descriptions).toContain('Steam 한국 상점: 가격 확인 불가')
      expect(descriptions).not.toContain('16,000원 · 0% 할인')
    })
  })

  it('keeps four long described cards within Discord’s aggregate embed limit', async () => {
    const host = await member('host')
    const description = '*🎮'.repeat(250)
    await db(async (client) => {
      for (let index = 0; index < 4; index += 1) await client.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [200 + index, `G${index}${'x'.repeat(300)}`])
    })
    for (let index = 0; index < 4; index += 1) {
      await createEvent({ commandId: `long-card-${index}`, gameAppId: 200 + index, period: { kind: 'week', monday: '2099-01-05' }, description, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: host })
    }
    await receive(slash('long-card-list', 'host', { name: '목록', options: [] }))
    await work()
    await db(async (client) => {
      const inbox = await client.query<{ readonly receipt: string; readonly state: string }>('SELECT receipt,state FROM discord_interaction_inbox WHERE interaction_id=$1', [id('long-card-list')])
      expect(inbox.rows[0]).toMatchObject({ state: 'completed' })
      const receipt = JSON.parse(inbox.rows[0]!.receipt) as { readonly embeds: readonly { readonly title: string; readonly description: string }[] }
      expect(receipt.embeds).toHaveLength(4)
      expect(receipt.embeds.reduce((total, embed) => total + embed.title.length + embed.description.length, 0)).toBeLessThanOrEqual(6_000)
      for (const embed of receipt.embeds) {
        expect(embed.title.length).toBeLessThanOrEqual(256)
        expect(embed.description.length).toBeLessThanOrEqual(1_244)
        expect(embed.description).toContain('설명:\n\\*🎮')
      }
    })
  })

  it('rejects a stale Discord leave card after web leave and rejoin', async () => {
    await member('host'); const guest = await member('guest'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (78,'Stale fixture')"))
    await receive(slash('stale-create', 'host', { name: '만들기', options: [{ name: '게임', value: '78' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    const eventId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM events')).rows[0]!.id)
    await joinEvent({ commandId: 'web-join-first', eventId }, { actorMemberId: guest })
    await receive(slash('stale-list', 'guest', { name: '내일정', options: [] })); await work()
    const old = await db(async (client) => (await client.query<{ readonly key: string; readonly message: string }>("SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE purpose='event.leave.v1'")).rows[0]!)
    await leaveEvent({ commandId: 'web-leave', eventId }, { actorMemberId: guest }); await joinEvent({ commandId: 'web-rejoin', eventId }, { actorMemberId: guest })
    await receive(component('stale-leave', 'guest', old.key, old.message)); await work()
    await db(async (client) => { expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, guest])).rows).toEqual([{ count: '1' }]); const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('stale-leave')]); expect(receipt.rows[0]!.receipt).toContain('요청을 처리할 수 없습니다.'); expect(receipt.rows[0]!.receipt).toContain('/약속 목록') })
  })

  it('rolls back an expected create failure to its savepoint while keeping a failure receipt', async () => {
    await member('host')
    await receive(slash('invalid-create', 'host', { name: '만들기', options: [{ name: '게임', value: '999' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM event_commands')).rowCount).toBe(0)
      const inbox = await client.query<{ readonly receipt: string; readonly state: string }>('SELECT receipt,state FROM discord_interaction_inbox WHERE interaction_id=$1', [id('invalid-create')])
      expect(inbox.rows[0]).toMatchObject({ state: 'completed' }); expect(inbox.rows[0]!.receipt).toContain('목록에서 게임을 찾을 수 없습니다.')
    })
  })

  it('creates, lists, and joins through a trusted actor-bound card', async () => {
    await member('host'); await member('guest'); await member('outsider'); await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (77,'Fixture game')"))
    await receive(slash('create', 'host', { name: '만들기', options: [{ name: '게임', value: '77' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 2 }, { name: '최대인원', value: 3 }, { name: '플레이시간', value: 60 }] })); await work()
    await receive(slash('list', 'guest', { name: '목록', options: [] })); await work()
    const binding = await db(async (client) => (await client.query<{ readonly key: string; readonly source: string; readonly message: string }>("SELECT action_key AS key,source_kind AS source,message_id AS message FROM discord_interaction_action_bindings WHERE purpose='event.join.v1'")).rows[0])
    expect(binding).toMatchObject({ source: 'guild_component', message: '123456789012345678' })
    expect((await handleDiscordInteraction({ request: request(component('wrong-actor', 'outsider', binding!.key, binding!.message)), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })).status).toBe(403)
    await receive(component('join', 'guest', binding!.key, binding!.message)); await work()
    await db(async (client) => { expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM event_participations WHERE left_at IS NULL')).rows).toEqual([{ count: '2' }]); const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('list')]); expect(receipt.rows[0]!.receipt).toContain('1. Fixture game'); expect(receipt.rows[0]!.receipt).toContain('참가 · 1번 Fixture game') })
  })
})
