import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { getChannelStatusSettings, requestChannelStatusAction, setChannelStatusEnabled } from '../src/modules/discord-channel-status/service.server.js'
import { runDiscordChannelStatusBatch } from '../src/modules/discord-channel-status/worker.server.js'
import type { DiscordChannelStatusClient, DiscordChannelStatusFailure } from '../src/modules/discord-channel-status/types.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
process.env.DATABASE_URL = connectionString

const guildId = '987654321098765432'
const channelId = '876543210987654321'
const messageId = '765432109876543210'

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release() }
}

async function reset(): Promise<void> {
  await db(async (client) => {
    await client.query('TRUNCATE events,steam_games,members,account,session,verification,"user",notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls(provider) VALUES ('discord')")
    await client.query('DELETE FROM discord_channel_status_settings')
  })
}

type Fixture = { readonly eventId: string; readonly participationId: string; readonly memberId: string; readonly roundId: string }

async function fixture(input: { readonly workspace?: { id: number; guildId: string; channelId: string }; readonly roundCreatedAt?: string; readonly enabledAt?: string; readonly status?: 'active' | 'inactive' } = {}): Promise<Fixture> {
  return db(async (client) => {
    const userId = randomUUID(); const memberId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'lifecycle fixture', `${userId}@fixture.invalid`])
    await client.query("INSERT INTO members (id,auth_user_id,discord_subject,display_name,status,role,workspace_id) VALUES ($1,$2,'123456789012345678','fixture',$3,'admin',$4)", [memberId, userId, input.status ?? 'active', input.workspace?.id ?? 1])
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (992,'Lifecycle game') ON CONFLICT (app_id) DO NOTHING")
    const event = await client.query<{ readonly id: string }>("INSERT INTO events (game_app_id,host_member_id,recruitment_status,phase,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes) VALUES (992,$1,'closed','availability','week','2099-01-01T00:00:00Z','2099-01-08T00:00:00Z',1,1,60) RETURNING id", [memberId])
    const participation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [event.rows[0]!.id, memberId])
    const round = await client.query<{ readonly id: string }>("INSERT INTO availability_rounds (event_id,deadline_at,created_at) VALUES ($1,'2099-01-02T00:00:00Z',$2) RETURNING id", [event.rows[0]!.id, input.roundCreatedAt ?? '2098-01-02T00:00:00Z'])
    await client.query('UPDATE events SET current_round_id=$2 WHERE id=$1', [event.rows[0]!.id, round.rows[0]!.id])
    await client.query("INSERT INTO discord_channel_status_settings (id,enabled,revision,guild_id,channel_id,public_origin,enabled_at) VALUES ($4,true,1,$1,$2,'https://assemble.example',$3)", [input.workspace?.guildId ?? guildId, input.workspace?.channelId ?? channelId, input.enabledAt ?? '2098-01-01T00:00:00Z', input.workspace?.id ?? 1])
    return { eventId: event.rows[0]!.id, participationId: participation.rows[0]!.id, memberId, roundId: round.rows[0]!.id }
  })
}

function remote(input: { readonly create?: 'ok' | 'network'; readonly edit?: 'ok' | 'not-found' | 'forbidden' | 'rate-limited' } = {}): { readonly client: DiscordChannelStatusClient; readonly creates: unknown[]; readonly edits: unknown[] } {
  const creates: unknown[] = []; const edits: unknown[] = []
  const failure = (code: DiscordChannelStatusFailure['code']) => ({ ok: false as const, failure: { code } })
  return { creates, edits, client: {
    getChannel: async () => ({ ok: true, channel: { id: channelId, guildId, type: 0 } }),
    create: async (value) => { creates.push(value); return input.create === 'network' ? failure('network') : { ok: true as const, messageId } },
    edit: async (value) => {
      edits.push(value)
      if (input.edit === 'not-found') return failure('not-found')
      if (input.edit === 'forbidden') return failure('forbidden')
      if (input.edit === 'rate-limited') return { ok: false as const, failure: { code: 'rate-limited' as const, retryAfterSeconds: 30 } }
      return { ok: true as const, messageId: value.messageId }
    },
  } }
}

beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
beforeEach(async () => {
  await db(client => client.query('UPDATE guild_workspaces SET guild_id=$1,channel_id=$2 WHERE id=1', [guildId, channelId]))
  process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://assemble.example'
  await reset()
})
afterAll(async () => {
  delete process.env.DISCORD_GUILD_ID
  delete process.env.DISCORD_COMMAND_CHANNEL_ID
  delete process.env.DISCORD_EVENTS_PUBLIC_ORIGIN
  await pool.end()
})

describe('Discord channel status lifecycle', () => {
  it('sends each status card to its own guild and isolates inspection, retries and disable', async () => {
    const secondGuild = '987654321098765433'
    const secondChannel = '876543210987654322'
    const { rows: [row] } = await pool.query<{ id: number }>(`INSERT INTO guild_workspaces (guild_id,channel_id,name)
      VALUES ($1,$2,$1) ON CONFLICT (guild_id) DO UPDATE SET channel_id=EXCLUDED.channel_id RETURNING id`, [secondGuild, secondChannel])
    const a = await fixture()
    const b = await fixture({ workspace: { id: row!.id, guildId: secondGuild, channelId: secondChannel } })
    const sent = new Map<string, string>()
    const discord: DiscordChannelStatusClient = {
      getChannel: async ({ channelId: target }) => ({ ok: true, channel: { id: target, guildId: target === channelId ? guildId : secondGuild, type: 0 } }),
      create: async ({ channelId: target, message }) => {
        sent.set(target, JSON.stringify(message))
        return { ok: true, messageId: target === channelId ? messageId : '765432109876543211' }
      },
      edit: async value => ({ ok: true, messageId: value.messageId }),
    }
    await db(client => runDiscordChannelStatusBatch({ client, discord, limit: 2 }))
    expect(sent.get(channelId)).toContain(a.eventId)
    expect(sent.get(channelId)).not.toContain(b.eventId)
    expect(sent.get(secondChannel)).toContain(b.eventId)
    const bindingA = (await getChannelStatusSettings({ actorMemberId: a.memberId })).bindings
    const before = await getChannelStatusSettings({ actorMemberId: b.memberId })
    expect(bindingA.map(binding => binding.eventId)).toEqual([a.eventId])
    expect(before.bindings.map(binding => binding.eventId)).toEqual([b.eventId])
    await expect(requestChannelStatusAction({ bindingId: before.bindings[0]!.id, expectedRevision: before.revision, action: 'retry' }, { actorMemberId: a.memberId })).rejects.toThrow('unavailable')
    await setChannelStatusEnabled({ enabled: false, expectedRevision: 1, exposureAcknowledged: false }, { actorMemberId: a.memberId })
    await expect(getChannelStatusSettings({ actorMemberId: b.memberId })).resolves.toEqual(before)
  })

  it('creates a new card in the replacement channel after the old card has stopped', async () => {
    const item = await fixture()
    const replacement = '876543210987654323'
    const old = remote()
    await expect(db(client => runDiscordChannelStatusBatch({ client, discord: old.client, limit: 1 }))).resolves.toBe(1)
    expect(old.creates).toHaveLength(1)
    await setChannelStatusEnabled({ enabled: false, expectedRevision: 1, exposureAcknowledged: false }, { actorMemberId: item.memberId })
    await expect(db(client => runDiscordChannelStatusBatch({ client, discord: old.client, limit: 1 }))).resolves.toBe(1)
    expect((await getChannelStatusSettings({ actorMemberId: item.memberId })).bindings[0]?.syncState).toBe('disabled')
    await pool.query('UPDATE guild_workspaces SET channel_id=$1 WHERE id=1', [replacement])
    const next = remote()
    const discord: DiscordChannelStatusClient = { ...next.client, getChannel: async () => ({ ok: true, channel: { id: replacement, guildId, type: 0 } }) }
    await setChannelStatusEnabled({ enabled: true, expectedRevision: 2, exposureAcknowledged: true, discord }, { actorMemberId: item.memberId })
    const round = await pool.query<{ id: string }>(`INSERT INTO availability_rounds (event_id,deadline_at,created_at)
      SELECT $1,'2099-01-03T00:00:00Z',enabled_at + interval '1 second' FROM discord_channel_status_settings WHERE id=1 RETURNING id`, [item.eventId])
    await pool.query('UPDATE events SET current_round_id=$1 WHERE id=$2', [round.rows[0]!.id, item.eventId])
    await expect(db(client => runDiscordChannelStatusBatch({ client, discord, limit: 1 }))).resolves.toBe(1)
    expect(next.creates).toMatchObject([{ channelId: replacement }])
    expect(next.edits).toHaveLength(0)
  })

  it('does not backfill a round created before channel sharing was enabled', async () => {
    await fixture({ roundCreatedAt: '2098-01-01T00:00:00Z', enabledAt: '2098-01-02T00:00:00Z' })
    const fake = remote(); const client = await pool.connect()
    try {
      await expect(runDiscordChannelStatusBatch({ client, discord: fake.client })).resolves.toBe(0)
      expect(fake.creates).toEqual([])
      await expect(client.query('SELECT * FROM discord_channel_status_bindings')).resolves.toMatchObject({ rowCount: 0 })
    } finally { client.release() }
  })

  it('does not treat a draft as submitted, but treats an empty submission as response completion', async () => {
    const item = await fixture(); const fake = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: fake.client })
      await client.query('INSERT INTO availability_responses (round_id,participation_id,draft_updated_at) VALUES ($1,$2,now())', [item.roundId, item.participationId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: fake.client })
      expect(fake.edits).toHaveLength(0)
      await client.query('UPDATE availability_responses SET submitted_at=now() WHERE round_id=$1 AND participation_id=$2', [item.roundId, item.participationId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: fake.client })
      expect(fake.edits).toHaveLength(1)
      expect(JSON.stringify(fake.edits[0])).toContain('응답 완료 1/1명')
    } finally { client.release() }
  })

  it('preserves an unknown create as attention after disable and refuses a blind second POST', async () => {
    const item = await fixture(); const fake = remote({ create: 'network' }); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: fake.client })
      await setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })
      await runDiscordChannelStatusBatch({ client, discord: fake.client })
      expect(fake.creates).toHaveLength(1)
      const state = await client.query<{ readonly state: string; readonly error: string }>('SELECT sync_state AS state,error_code AS error FROM discord_channel_status_bindings')
      expect(state.rows[0]).toEqual({ state: 'needs_attention', error: 'create_outcome_unknown' })
    } finally { client.release() }
  })

  it('requires explicit duplicate acknowledgement after a deleted remote message', async () => {
    const item = await fixture(); const created = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await client.query("UPDATE events SET phase='proposed' WHERE id=$1", [item.eventId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      const missing = remote({ edit: 'not-found' })
      await runDiscordChannelStatusBatch({ client, discord: missing.client })
      const binding = await client.query<{ readonly id: string; readonly state: string; readonly error: string }>('SELECT id,sync_state AS state,error_code AS error FROM discord_channel_status_bindings')
      expect(binding.rows[0]).toMatchObject({ state: 'needs_attention', error: 'remote_deleted' })
      await expect(requestChannelStatusAction({ bindingId: binding.rows[0]!.id, expectedRevision: 1, action: 'recreate' }, { actorMemberId: item.memberId, client })).rejects.toThrow('Duplicate risk acknowledgement is required.')
      await expect(requestChannelStatusAction({ bindingId: binding.rows[0]!.id, expectedRevision: 1, action: 'recreate', duplicateRiskAcknowledged: true }, { actorMemberId: item.memberId, client })).resolves.toMatchObject({ enabled: true })
    } finally { client.release() }
  })

  it('keeps a known message retryable after a permissions failure and respects a rate limit', async () => {
    const item = await fixture(); const created = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await client.query("UPDATE events SET phase='proposed' WHERE id=$1", [item.eventId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: remote({ edit: 'forbidden' }).client })
      const forbidden = await client.query<{ readonly id: string; readonly state: string; readonly error: string }>('SELECT id,sync_state AS state,error_code AS error FROM discord_channel_status_bindings')
      expect(forbidden.rows[0]).toMatchObject({ state: 'needs_attention', error: 'forbidden' })
      await requestChannelStatusAction({ bindingId: forbidden.rows[0]!.id, expectedRevision: 1, action: 'retry' }, { actorMemberId: item.memberId, client })
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: remote({ edit: 'rate-limited' }).client })
      const limited = await client.query<{ readonly state: string; readonly error: string; readonly next: Date; readonly until: Date | null }>(`SELECT b.sync_state AS state,b.error_code AS error,b.next_attempt_at AS next,s.rate_limited_until AS until
        FROM discord_channel_status_bindings b CROSS JOIN discord_channel_status_settings s WHERE b.event_id=$1`, [item.eventId])
      expect(limited.rows[0]!.state).toBe('retry')
      expect(limited.rows[0]!.error).toBe('rate-limited')
      expect(limited.rows[0]!.until?.getTime()).toBeGreaterThan(Date.now())
      expect(limited.rows[0]!.next.getTime()).toBeGreaterThan(Date.now())
    } finally { client.release() }
  })

  it('blocks setting changes during a lease and excludes old rounds after re-enable', async () => {
    const item = await fixture(); const first = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: first.client })
      await client.query("UPDATE discord_channel_status_bindings SET lease_token=gen_random_uuid(),lease_expires_at=now()+interval '1 minute' WHERE event_id=$1", [item.eventId])
      await expect(setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })).rejects.toThrow('currently being synchronized')
      await client.query('UPDATE discord_channel_status_bindings SET lease_token=NULL,lease_expires_at=NULL WHERE event_id=$1', [item.eventId])
      await setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: first.client })
      const disabled = await client.query<{ readonly state: string }>('SELECT sync_state AS state FROM discord_channel_status_bindings WHERE event_id=$1', [item.eventId])
      expect(disabled.rows[0]).toEqual({ state: 'disabled' })
      await client.query("UPDATE availability_rounds SET created_at=now()-interval '1 day' WHERE id=$1", [item.roundId])
      const editsBeforeEnable = first.edits.length
      await setChannelStatusEnabled({ expectedRevision: 2, enabled: true, exposureAcknowledged: true, discord: first.client }, { actorMemberId: item.memberId, client })
      await runDiscordChannelStatusBatch({ client, discord: first.client })
      expect(first.creates).toHaveLength(1)
      expect(first.edits).toHaveLength(editsBeforeEnable)
      await expect(client.query('SELECT sync_state FROM discord_channel_status_bindings')).resolves.toMatchObject({ rows: [{ sync_state: 'disabled' }] })
    } finally { client.release() }
  })

  it('rejects a non-administrator before changing a disabled setting', async () => {
    const item = await fixture(); const client = await pool.connect()
    try {
      await client.query("UPDATE members SET role='member' WHERE id=$1", [item.memberId])
      await expect(setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })).rejects.toThrow('active administrator')
      await expect(client.query<{ readonly enabled: boolean }>('SELECT enabled FROM discord_channel_status_settings')).resolves.toMatchObject({ rows: [{ enabled: true }] })
    } finally { client.release() }
  })

  it('lets concurrent workers create only one status message', async () => {
    await fixture()
    let enteredResolve!: () => void
    let releaseCreate!: () => void
    const entered = new Promise<void>((resolve) => { enteredResolve = resolve })
    const release = new Promise<void>((resolve) => { releaseCreate = resolve })
    let creates = 0
    const slow: DiscordChannelStatusClient = {
      getChannel: async () => ({ ok: true, channel: { id: channelId, guildId, type: 0 } }),
      create: async () => { creates += 1; enteredResolve(); await release; return { ok: true, messageId } },
      edit: async (value) => ({ ok: true, messageId: value.messageId }),
    }
    const first = await pool.connect(); const second = await pool.connect()
    try {
      const firstRun = runDiscordChannelStatusBatch({ client: first, discord: slow })
      await entered
      await expect(runDiscordChannelStatusBatch({ client: second, discord: slow })).resolves.toBe(0)
      expect(creates).toBe(1)
      releaseCreate()
      await expect(firstRun).resolves.toBe(1)
    } finally { first.release(); second.release() }
  })

  it('treats a missing message as cleaned up when status sharing is disabled', async () => {
    const item = await fixture(); const created = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now() WHERE event_id=$1', [item.eventId])
      await runDiscordChannelStatusBatch({ client, discord: remote({ edit: 'not-found' }).client })
      const binding = await client.query<{ readonly state: string; readonly messageId: string | null }>('SELECT sync_state AS state,message_id AS "messageId" FROM discord_channel_status_bindings WHERE event_id=$1', [item.eventId])
      expect(binding.rows[0]).toEqual({ state: 'disabled', messageId: null })
    } finally { client.release() }
  })
  it('allows retrying a forbidden cleanup while sharing stays disabled', async () => {
    const item = await fixture(); const created = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })
      await runDiscordChannelStatusBatch({ client, discord: remote({ edit: 'forbidden' }).client })
      const settings = await getChannelStatusSettings({ actorMemberId: item.memberId, client })
      expect(settings.enabled).toBe(false)
      expect(settings.bindings[0]?.allowedActions).toEqual(['retry'])
      await expect(setChannelStatusEnabled({ expectedRevision: 2, enabled: true, exposureAcknowledged: true, discord: created.client }, { actorMemberId: item.memberId, client })).rejects.toThrow('stopped before enabling again')
      await requestChannelStatusAction({ bindingId: settings.bindings[0]!.id, expectedRevision: 2, action: 'retry' }, { actorMemberId: item.memberId, client })
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await expect(client.query('SELECT sync_state FROM discord_channel_status_bindings')).resolves.toMatchObject({ rows: [{ sync_state: 'disabled' }] })
    } finally { client.release() }
  })

  it('blocks a public-origin change while an old message creation is still uncertain', async () => {
    const item = await fixture(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: remote({ create: 'network' }).client })
      await setChannelStatusEnabled({ expectedRevision: 1, enabled: false, exposureAcknowledged: false }, { actorMemberId: item.memberId, client })
      await runDiscordChannelStatusBatch({ client, discord: remote().client })
      process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://new-assemble.example'
      await expect(setChannelStatusEnabled({ expectedRevision: 2, enabled: true, exposureAcknowledged: true, discord: remote().client }, { actorMemberId: item.memberId, client })).rejects.toThrow('stopped before changing the channel')
      await expect(client.query('SELECT error_code FROM discord_channel_status_bindings')).resolves.toMatchObject({ rows: [{ error_code: 'create_outcome_unknown' }] })
    } finally { client.release() }
  })

  it('resends the current snapshot after an uncertain edit even when business state returns to its old value', async () => {
    const item = await fixture(); const created = remote(); const client = await pool.connect()
    try {
      await runDiscordChannelStatusBatch({ client, discord: created.client })
      await client.query("UPDATE events SET phase='proposed' WHERE id=$1", [item.eventId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now()')
      await runDiscordChannelStatusBatch({ client, discord: { ...created.client, edit: async () => ({ ok: false, failure: { code: 'network' } }) } })
      await client.query("UPDATE events SET phase='availability' WHERE id=$1", [item.eventId])
      await client.query('UPDATE discord_channel_status_bindings SET next_attempt_at=now()')
      const restored = remote()
      await runDiscordChannelStatusBatch({ client, discord: restored.client })
      expect(restored.creates).toHaveLength(0)
      expect(restored.edits).toHaveLength(1)
      expect(restored.edits[0]).toMatchObject({ messageId, message: { content: expect.stringContaining('가능한 시간 입력'), allowed_mentions: { parse: [] } } })
    } finally { client.release() }
  })

})
