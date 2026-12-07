import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { recordFinalPublicationIntent } from '../src/modules/discord-events/transitions.server.js'
import { runDiscordEventSyncBatch } from '../src/modules/discord-events/worker.server.js'
import type { DiscordScheduledEvent, DiscordScheduledEventClient } from '../src/modules/discord-events/client.server.js'
import { requestPublicationAction } from '../src/modules/discord-events/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
process.env.DATABASE_URL = connectionString

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString })
  const client = await pool.connect()
  try { return await operation(client) } finally { client.release(); await pool.end() }
}

async function reset(): Promise<void> {
  await withClient(async (client) => {
    await client.query('TRUNCATE discord_event_sync_attempts, discord_event_sync_jobs, discord_event_bindings, discord_event_publication_settings, event_schedule_proposals, availability_rounds, event_participations, events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE')
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
  })
}

const remote = (id = 'remote-1'): DiscordScheduledEvent => ({ id, guildId: 'guild-1', creatorId: 'bot-1', name: 'Fixture game', description: '[assemble:marker-1]', scheduledStartAt: '2099-01-02T10:00:00.000Z', scheduledEndAt: '2099-01-02T11:00:00.000Z', status: 'SCHEDULED', location: 'https://assemble.example/parties/event-1', url: `https://discord.com/events/guild-1/${id}` })

function matchingRemote(item: { readonly eventId: string }, id: string): DiscordScheduledEvent {
  const location = `https://assemble.example/parties/${item.eventId}`
  return { ...remote(id), description: `Fixture game\n${location}\n\n[assemble:marker-1]`, location }
}

function client(input: Partial<DiscordScheduledEventClient>): DiscordScheduledEventClient {
  return {
    getCurrentBot: async () => ({ ok: true, userId: 'bot-1' }),
    list: async () => ({ ok: true, events: [] }),
    get: async () => ({ ok: true, event: remote() }),
    createExternal: async () => ({ ok: true, event: remote() }),
    restoreExternal: async () => ({ ok: true, event: remote() }),
    updateStatus: async () => ({ ok: true, event: remote() }),
    ...input,
  }
}

async function fixture(workspace = { id: 1, guildId: 'guild-1' }): Promise<{ readonly bindingId: string; readonly jobId: string; readonly remoteId: string; readonly eventId: string; readonly proposalId: string; readonly memberId: string }> {
  return withClient(async (db) => {
    const userId = randomUUID()
    const memberId = randomUUID()
    const eventId = randomUUID()
    const gameAppId = Math.floor(Math.random() * 1_000_000_000) + 1
    const roundId = randomUUID()
    const participationId = randomUUID()
    const proposalId = randomUUID()
    const remoteId = `remote-${randomUUID()}`
    await db.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, 'fixture', `${userId}@example.invalid`])
    await db.query('INSERT INTO members (id,auth_user_id,discord_subject,display_name,role,workspace_id) VALUES ($1,$2,$3,$4,$5,$6)', [memberId, userId, `fixture-${userId}`, 'fixture', 'admin', workspace.id])
    await db.query('INSERT INTO steam_games (app_id,name) VALUES ($1,$2)', [gameAppId, 'Fixture game'])
    await db.query("INSERT INTO events (id,game_app_id,host_member_id,recruitment_status,phase,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes,current_round_id,current_proposal_id) VALUES ($1,$2,$3,'closed','final','week','2099-01-01T00:00:00Z','2099-01-08T00:00:00Z',1,1,60,$4,$5)", [eventId, gameAppId, memberId, roundId, proposalId])
    await db.query("INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,'2099-01-01T00:00:00Z')", [roundId, eventId])
    await db.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [participationId, eventId, memberId])
    await db.query("INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status) VALUES ($1,$2,$3,$4,'2099-01-02T10:00:00Z','2099-01-02T11:00:00Z','2099-01-01T00:00:00Z','final')", [proposalId, eventId, roundId, participationId])
    await db.query("INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin) VALUES ($1,true,1,$2,'https://assemble.example') ON CONFLICT (id) DO UPDATE SET enabled=EXCLUDED.enabled,revision=EXCLUDED.revision,guild_id=EXCLUDED.guild_id,public_origin=EXCLUDED.public_origin,rate_limited_until=NULL", [workspace.id,workspace.guildId])
    const binding = await db.query<{ readonly id: string }>("INSERT INTO discord_event_bindings (event_id,proposal_id,guild_id,settings_revision,marker,desired_payload) VALUES ($1,$2,$4,1,'marker-1',$3) RETURNING id", [eventId, proposalId, JSON.stringify({ gameName: 'Fixture game', startsAt: '2099-01-02T10:00:00.000Z', endsAt: '2099-01-02T11:00:00.000Z', location: `https://assemble.example/parties/${eventId}`, marker: 'marker-1' }), workspace.guildId])
    const job = await db.query<{ readonly id: string }>("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key) VALUES ($1,1,'create','create') RETURNING id", [binding.rows[0]!.id])
    return { bindingId: binding.rows[0]!.id, jobId: job.rows[0]!.id, remoteId, eventId, proposalId, memberId }
  })
}

function deferred<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((complete) => { resolve = complete })
  return { promise, resolve }
}

function controlled<T>(): { readonly promise: Promise<T>; readonly resolve: (value: T) => void; readonly entered: Promise<void>; readonly enteredResolve: () => void } {
  const response = deferred<T>()
  const entered = deferred<void>()
  return { ...response, entered: entered.promise, enteredResolve: () => entered.resolve() }
}

async function enqueue(item: Awaited<ReturnType<typeof fixture>>, operation: 'create' | 'reconcile' | 'inspect' | 'restore' | 'cleanup' | 'adopt', input: { readonly target?: string; readonly revision?: number; readonly key?: string } = {}): Promise<void> {
  await withClient(async (db) => {
    await db.query("UPDATE discord_event_sync_jobs SET state='obsolete',lease_token=NULL,lease_expires_at=NULL WHERE binding_id=$1", [item.bindingId])
    await db.query('INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id) VALUES ($1,$2,$3,$4,$5)', [item.bindingId, input.revision ?? 1, operation, input.key ?? `${operation}:${input.target ?? 'current'}`, input.target ?? null])
  })
}

async function jobState(bindingId: string, operation: string): Promise<{ readonly state: string; readonly next: Date; readonly attempts: number; readonly error: string | null }> {
  return withClient(async (db) => {
    const result = await db.query<{ readonly state: string; readonly next: Date; readonly attempts: number; readonly error: string | null }>(`SELECT j.state,j.next_attempt_at AS next,j.attempt_count AS attempts,b.error_code AS error
      FROM discord_event_sync_jobs j JOIN discord_event_bindings b ON b.id=j.binding_id
      WHERE j.binding_id=$1 AND j.operation=$2 ORDER BY j.created_at DESC LIMIT 1`, [bindingId, operation])
    return result.rows[0]!
  })
}

describe('Discord event worker', () => {
  beforeAll(async () => { await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => {
    process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://assemble.example'
    await reset()
    await withClient(client => client.query("UPDATE guild_workspaces SET guild_id='guild-1',channel_id='worker-channel' WHERE id=1"))
  })
  afterAll(() => { delete process.env.DISCORD_GUILD_ID; delete process.env.DISCORD_EVENTS_PUBLIC_ORIGIN })

  it.each(['두 번째 보스부터 시작합니다.\n@everyone <#123>', '🎮'.repeat(500), ''])('publishes the saved recruitment description and can inspect the same event', async note => {
    const item = await fixture()
    await withClient(async db => {
      await db.query('DELETE FROM discord_event_sync_jobs WHERE binding_id=$1', [item.bindingId])
      await db.query('DELETE FROM discord_event_bindings WHERE id=$1', [item.bindingId])
      await db.query('UPDATE events SET description=$1 WHERE id=$2', [note || null, item.eventId])
      await db.query("UPDATE members SET discord_subject='123456789012345678' WHERE id=$1", [item.memberId])
      const other = randomUUID()
      await db.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [other, 'guest', other+'@fixture.invalid'])
      const guest = (await db.query("INSERT INTO members(auth_user_id,discord_subject,display_name) VALUES ($1,'234567890123456789','guest') RETURNING id", [other])).rows[0]!.id
      await db.query("INSERT INTO event_participations(event_id,member_id,left_at) VALUES ($1,$2,now())", [item.eventId, guest])
      await db.query("INSERT INTO event_participations(event_id,member_id,joined_at) VALUES ($1,$2,now()-interval '1 hour')", [item.eventId, guest])
      for (const enrolled of [true, false]) {
        const user = randomUUID()
        await db.query('INSERT INTO "user"(id,name,email) VALUES ($1,$2,$3)', [user, 'nonparticipant', user+'@fixture.invalid'])
        const member = (await db.query('INSERT INTO members(auth_user_id,discord_subject,display_name) VALUES ($1,$2,$3) RETURNING id', [user, enrolled ? '345678901234567890' : '456789012345678901', 'nonparticipant'])).rows[0]!.id
        if (enrolled) await db.query('INSERT INTO event_participations(event_id,member_id,left_at) VALUES ($1,$2,now())', [item.eventId, member])
      }
      await recordFinalPublicationIntent(db, item)
      await db.query('UPDATE event_participations SET left_at=now() WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [item.eventId,guest])
      await db.query("UPDATE events SET description='변경된 설명' WHERE id=$1", [item.eventId])
    })
    const binding = await withClient(async db => (await db.query<{ id: string; marker: string }>(
      'SELECT id,marker FROM discord_event_bindings WHERE event_id=$1', [item.eventId])).rows[0]!)
    let published = remote()
    const discord = client({
      createExternal: async input => {
        published = { ...published, name: input.name, description: input.description, location: input.location }
        return { ok: true, event: published }
      },
      get: async () => ({ ok: true, event: published }),
      restoreExternal: async input => {
        expect(input.description).toBe(published.description)
        return { ok: true, event: published }
      },
    })
    await withClient(db => runDiscordEventSyncBatch({ client: db, discord }))
    const suffix = '\n\n확정 참가자 · <@123456789012345678> <@234567890123456789>\nhttps://assemble.example/parties/' + item.eventId + '\n\n[assemble:' + binding.marker + ']'
    const body = published.description!
    expect(body.endsWith(suffix)).toBe(true)
    expect(body.length).toBeLessThanOrEqual(1000)
    const prefix = body.slice(0, -suffix.length)
    if (note.startsWith('🎮')) {
      expect(prefix).toMatch(/^(?:🎮)+$/u)
      expect(body.length).toBeGreaterThanOrEqual(999)
    } else {
      expect(prefix).toBe(note ? '두 번째 보스부터 시작합니다.\n@\u200beveryone <\u200b#123\\>' : 'Fixture game')
    }
    await enqueue({ ...item, bindingId: binding.id }, 'inspect', { target: published.id })
    await withClient(db => runDiscordEventSyncBatch({ client: db, discord }))
    expect(await jobState(binding.id, 'inspect')).toMatchObject({ state: 'succeeded', error: null })
    await enqueue({ ...item, bindingId: binding.id }, 'restore', { target: published.id })
    await withClient(db => runDiscordEventSyncBatch({ client: db, discord }))
    expect(await jobState(binding.id, 'restore')).toMatchObject({ state: 'succeeded', error: null })
  })

  it('routes creates to their owning guild and blocks a misbound cleanup before contacting Discord', async () => {
    const secondGuild = randomUUID()
    const workspace = await withClient(db => db.query<{ id: number }>('INSERT INTO guild_workspaces (guild_id,channel_id,name) VALUES ($1,$2,$1) RETURNING id', [secondGuild, randomUUID()]))
    const a = await fixture()
    const b = await fixture({ id: workspace.rows[0]!.id, guildId: secondGuild })
    const posted = new Map<string, string>()
    await withClient(db => runDiscordEventSyncBatch({ client: db, discord: client({
      createExternal: async ({ guildId, location }) => {
        posted.set(guildId, location)
        return { ok: true, event: { ...remote(guildId === secondGuild ? b.remoteId : a.remoteId), guildId } }
      },
    }) }))
    expect(posted.get('guild-1')).toBe(`https://assemble.example/parties/${a.eventId}`)
    expect(posted.get(secondGuild)).toBe(`https://assemble.example/parties/${b.eventId}`)
    await withClient(db => db.query("UPDATE discord_event_bindings SET guild_id=$2,desired_state='absent' WHERE id=$1", [a.bindingId, secondGuild]))
    await enqueue(a, 'cleanup')
    let calls = 0
    await withClient(db => runDiscordEventSyncBatch({ client: db, discord: client({
      getCurrentBot: async () => { calls++; return { ok: true, userId: 'bot-1' } },
      get: async () => { calls++; return { ok: true, event: remote() } },
      updateStatus: async () => { calls++; return { ok: true, event: remote() } },
    }) }))
    expect(calls).toBe(0)
    await expect(jobState(a.bindingId, 'cleanup')).resolves.toMatchObject({ state: 'blocked', error: 'guild_scope_changed' })
  })

  it('commits an attempt before a single create and records the owned remote event', async () => {
    const item = await fixture()
    let creates = 0
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ createExternal: async () => { creates += 1; return { ok: true, event: remote(item.remoteId) } } }) }))
    expect(creates).toBe(1)
    const result = await withClient((db) => db.query<{ readonly provider: string; readonly state: string; readonly attempts: string }>('SELECT b.provider_event_id AS provider,j.state,count(a.id)::text AS attempts FROM discord_event_bindings b JOIN discord_event_sync_jobs j ON j.binding_id=b.id LEFT JOIN discord_event_sync_attempts a ON a.binding_id=b.id WHERE b.id=$1 GROUP BY b.provider_event_id,j.state', [item.bindingId]))
    expect(result.rows).toEqual([{ provider: item.remoteId, state: 'succeeded', attempts: '1' }])
  })

  it('does not lease a later job when an earlier job aborts the batch', async () => {
    const first = await fixture()
    const second = await fixture()
    await withClient(async (db) => {
      await db.query("UPDATE discord_event_sync_jobs SET next_attempt_at=now()-interval '2 seconds' WHERE id=$1", [first.jobId])
      await db.query("UPDATE discord_event_sync_jobs SET next_attempt_at=now()-interval '1 second' WHERE id=$1", [second.jobId])
    })

    await expect(withClient((db) => runDiscordEventSyncBatch({
      client: db,
      discord: client({ getCurrentBot: async () => { throw new Error('fixture identity failure') } }),
      limit: 2,
    }))).rejects.toThrow('fixture identity failure')

    const jobs = await withClient((db) => db.query<{ readonly id: string; readonly state: string; readonly attempts: number }>(
      'SELECT id,state,attempt_count AS attempts FROM discord_event_sync_jobs WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[first.jobId, second.jobId]],
    ))
    expect(jobs.rows).toContainEqual({ id: second.jobId, state: 'pending', attempts: 0 })
    expect(jobs.rows).toContainEqual({ id: first.jobId, state: 'leased', attempts: 0 })

    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({}) }))
    await expect(withClient((db) => db.query<{ readonly state: string; readonly attempts: number }>(
      'SELECT state,attempt_count AS attempts FROM discord_event_sync_jobs WHERE id=$1',
      [second.jobId],
    )).then((result) => result.rows[0])).resolves.toEqual({ state: 'succeeded', attempts: 1 })
  })

  it('never re-POSTs a response-loss create and requires reconciliation instead', async () => {
    const item = await fixture()
    let creates = 0
    const lost = client({ createExternal: async () => { creates += 1; return { ok: false, failure: { code: 'network' } } } })
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: lost }))
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: lost }))
    expect(creates).toBe(1)
    const rows = await withClient((db) => db.query<{ readonly operation: string; readonly state: string }>('SELECT operation,state FROM discord_event_sync_jobs WHERE binding_id=$1 ORDER BY created_at', [item.bindingId]))
    expect(rows.rows).toContainEqual({ operation: 'reconcile', state: 'blocked' })
  })

  it('keeps a local event 429 separate from the shared DM provider control', async () => {
    await fixture()
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ createExternal: async () => ({ ok: false, failure: { code: 'rate-limited', retryAfterSeconds: 2 } }) }) }))
    const result = await withClient((db) => db.query<{ readonly eventLimit: Date | null; readonly dmLimit: Date | null }>("SELECT s.rate_limited_until AS \"eventLimit\",p.global_rate_limited_until AS \"dmLimit\" FROM discord_event_publication_settings s LEFT JOIN notification_provider_controls p ON p.provider='discord'"))
    expect(result.rows[0]!.eventLimit).toBeInstanceOf(Date)
    expect(result.rows[0]!.dmLimit).toBeNull()
  })

  it('does not publish with a token whose bot identity differs from the stored bot', async () => {
    await fixture()
    let creates = 0
    await withClient((db) => db.query("UPDATE discord_event_publication_settings SET verified_bot_user_id='previous-bot' WHERE id=1"))
    await withClient((db) => runDiscordEventSyncBatch({
      client: db,
      discord: client({
        getCurrentBot: async () => ({ ok: true, userId: 'new-bot' }),
        createExternal: async () => { creates += 1; return { ok: true, event: remote() } },
      }),
    }))
    expect(creates).toBe(0)
    const state = await withClient((db) => db.query<{ readonly state: string; readonly code: string }>('SELECT j.state,b.error_code AS code FROM discord_event_sync_jobs j JOIN discord_event_bindings b ON b.id=j.binding_id'))
    expect(state.rows[0]).toEqual({ state: 'blocked', code: 'bot_identity_changed' })
  })

  it('completes an active, bot-owned remote event during cleanup and records its terminal state', async () => {
    const item = await fixture()
    await withClient(async (db) => {
      await db.query("UPDATE discord_event_bindings SET provider_event_id='active-remote',bot_user_id='bot-1',desired_state='absent',desired_revision=2 WHERE id=$1", [item.bindingId])
      await db.query("UPDATE discord_event_sync_jobs SET state='obsolete' WHERE id=$1", [item.jobId])
      await db.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id) VALUES ($1,2,'cleanup','cleanup:active-remote','active-remote')", [item.bindingId])
    })
    const statuses: string[] = []
    const active = { ...remote('active-remote'), status: 'ACTIVE' as const }
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ get: async () => ({ ok: true, event: active }), updateStatus: async ({ status }) => { statuses.push(status); return { ok: true, event: { ...active, status: 'COMPLETED' } } } }) }))
    expect(statuses).toEqual(['COMPLETED'])
    const binding = await withClient((db) => db.query<{ readonly observed: string; readonly state: string }>('SELECT b.observed_state AS observed,j.state FROM discord_event_bindings b JOIN discord_event_sync_jobs j ON j.binding_id=b.id WHERE b.id=$1 AND j.operation=\'cleanup\'', [item.bindingId]))
    expect(binding.rows[0]).toEqual({ observed: 'completed', state: 'succeeded' })
  })

  it('keeps the current reconciliation primary and cleans a delayed additional marker match', async () => {
    const item = await fixture()
    await enqueue(item, 'reconcile')
    const list = controlled<Awaited<ReturnType<DiscordScheduledEventClient['list']>>>()
    const batch = withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ list: async () => { list.enteredResolve(); return list.promise } }) }))
    await list.entered
    await withClient((db) => db.query("UPDATE discord_event_bindings SET provider_event_id='R1',bot_user_id='bot-1',observed_state='scheduled',sync_state='succeeded' WHERE id=$1", [item.bindingId]))
    list.resolve({ ok: true, events: [matchingRemote(item, 'R2')] })
    await batch
    const result = await withClient((db) => db.query<{ readonly primary: string; readonly candidate: string }>(`SELECT b.provider_event_id AS primary,a.candidate_provider_event_id AS candidate
      FROM discord_event_bindings b JOIN discord_event_sync_jobs j ON j.binding_id=b.id JOIN discord_event_sync_attempts a ON a.job_id=j.id
      WHERE b.id=$1 AND j.operation='reconcile'`, [item.bindingId]))
    expect(result.rows[0]).toEqual({ primary: 'R1', candidate: 'R2' })
    const cleanup = await withClient((db) => db.query<{ readonly target: string }>("SELECT remote_target_id AS target FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation='cleanup'", [item.bindingId]))
    expect(cleanup.rows).toContainEqual({ target: 'R2' })
  })

  it('does not PATCH a restore made stale by cancellation, rescheduling, or publication disable', async () => {
    for (const transition of ['cancel', 'reschedule', 'disable'] as const) {
      await reset()
      const item = await fixture()
      await withClient((db) => db.query("UPDATE discord_event_bindings SET provider_event_id='restore-target',bot_user_id='bot-1',observed_state='mismatch',sync_state='needs_attention' WHERE id=$1", [item.bindingId]))
      await enqueue(item, 'restore', { target: 'restore-target' })
      const get = controlled<Awaited<ReturnType<DiscordScheduledEventClient['get']>>>()
      let patches = 0
      const batch = withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ get: async () => { get.enteredResolve(); return get.promise }, restoreExternal: async () => { patches += 1; return { ok: true, event: remote('restore-target') } } }) }))
      await get.entered
      await withClient(async (db) => {
        if (transition === 'disable') await db.query("UPDATE discord_event_publication_settings SET enabled=false,revision=revision+1 WHERE id=1")
        else if (transition === 'reschedule') await db.query("UPDATE events SET current_proposal_id=NULL WHERE id=$1", [item.eventId])
        else await db.query("UPDATE discord_event_bindings SET desired_state='absent',desired_revision=desired_revision+1 WHERE id=$1", [item.bindingId])
      })
      get.resolve({ ok: true, event: remote('restore-target') })
      await batch
      expect(patches, transition).toBe(0)
    }
  })

  it('rejects direct restore on an absent or disabled binding before a worker can write', async () => {
    const item = await fixture()
    await withClient((db) => db.query("UPDATE discord_event_bindings SET provider_event_id='restore-target',desired_state='absent' WHERE id=$1", [item.bindingId]))
    await expect(withClient((db) => requestPublicationAction({ bindingId: item.bindingId, expectedRevision: 1, action: 'restore' }, { actorMemberId: item.memberId, client: db }))).rejects.toThrow('no longer a future final schedule')
    await withClient((db) => db.query("UPDATE discord_event_bindings SET desired_state='scheduled' WHERE id=$1", [item.bindingId]))
    await withClient((db) => db.query('UPDATE discord_event_publication_settings SET enabled=false WHERE id=1'))
    await expect(withClient((db) => requestPublicationAction({ bindingId: item.bindingId, expectedRevision: 1, action: 'restore' }, { actorMemberId: item.memberId, client: db }))).rejects.toThrow('no longer a future final schedule')
  })

  it('turns absent-binding adoption into target-specific cleanup instead of republishing it', async () => {
    for (const cause of ['cancelled', 'disabled'] as const) {
      await reset()
      const item = await fixture()
      await withClient(async (db) => {
        await db.query("UPDATE discord_event_bindings SET desired_state='absent',desired_revision=2 WHERE id=$1", [item.bindingId])
        if (cause === 'disabled') await db.query('UPDATE discord_event_publication_settings SET enabled=false,revision=2 WHERE id=1')
      })
      await enqueue(item, 'adopt', { target: 'adopt-target', revision: 2, key: `adopt:${cause}` })
      await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ get: async () => ({ ok: true, event: matchingRemote(item, 'adopt-target') }) }) }))
      const state = await withClient((db) => db.query<{ readonly desired: string; readonly provider: string | null; readonly observed: string }>('SELECT desired_state AS desired,provider_event_id AS provider,observed_state AS observed FROM discord_event_bindings WHERE id=$1', [item.bindingId]))
      expect(state.rows[0]).toEqual({ desired: 'absent', provider: null, observed: 'unknown' })
      const cleanup = await withClient((db) => db.query<{ readonly target: string }>("SELECT remote_target_id AS target FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation='cleanup'", [item.bindingId]))
      expect(cleanup.rows).toContainEqual({ target: 'adopt-target' })
    }
  })

  it('releases an unresolved create only after acknowledged recreate and cleans a late old receipt', async () => {
    const item = await fixture()
    const oldResponse = controlled<Awaited<ReturnType<DiscordScheduledEventClient['createExternal']>>>()
    let posts = 0
    const discord = client({ createExternal: async () => {
      posts += 1
      if (posts === 1) { oldResponse.enteredResolve(); return oldResponse.promise }
      return { ok: true, event: remote('new-primary') }
    }, list: async () => ({ ok: true, events: [] }) })
    const oldBatch = withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
    await oldResponse.entered
    await withClient((db) => db.query("UPDATE discord_event_sync_jobs SET lease_expires_at=now()-interval '1 second' WHERE id=$1", [item.jobId]))
    await withClient((db) => requestPublicationAction({ bindingId: item.bindingId, expectedRevision: 1, action: 'recreate', duplicateRiskAcknowledged: true }, { actorMemberId: item.memberId, client: db }))
    const audit = await withClient((db) => db.query<{ readonly released: Date | null; readonly actor: string | null }>('SELECT operator_released_at AS released,operator_released_by_member_id AS actor FROM discord_event_sync_attempts WHERE binding_id=$1 AND operation=\'create\'', [item.bindingId]))
    expect(audit.rows[0]!.released).toBeInstanceOf(Date)
    expect(audit.rows[0]!.actor).toBe(item.memberId)
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord, limit: 1 }))
    expect(posts).toBe(2)
    oldResponse.resolve({ ok: true, event: remote('late-old') })
    await oldBatch
    const result = await withClient((db) => db.query<{ readonly primary: string; readonly candidate: string }>(`SELECT b.provider_event_id AS primary,a.candidate_provider_event_id AS candidate
      FROM discord_event_bindings b JOIN discord_event_sync_attempts a ON a.binding_id=b.id
      WHERE b.id=$1 AND a.candidate_provider_event_id='late-old'`, [item.bindingId]))
    expect(result.rows[0]).toEqual({ primary: 'new-primary', candidate: 'late-old' })
    const cleanup = await withClient((db) => db.query<{ readonly target: string }>("SELECT remote_target_id AS target FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation='cleanup'", [item.bindingId]))
    expect(cleanup.rows).toContainEqual({ target: 'late-old' })
  })

  it.each(['create', 'reconcile', 'inspect', 'restore', 'adopt', 'cleanup'] as const)('keeps %s retryable behind the shared global 429 cooldown', async (operation) => {
    await reset()
    const item = await fixture()
    const target = `${operation}-target`
    await withClient(async (db) => {
      if (operation !== 'create' && operation !== 'reconcile') await db.query("UPDATE discord_event_bindings SET provider_event_id=$2,bot_user_id='bot-1',observed_state='mismatch' WHERE id=$1", [item.bindingId, target])
      if (operation === 'cleanup') await db.query("UPDATE discord_event_bindings SET desired_state='absent',desired_revision=2 WHERE id=$1", [item.bindingId])
    })
    await enqueue(item, operation, { target: operation === 'create' || operation === 'reconcile' ? undefined : target, revision: operation === 'cleanup' ? 2 : 1, key: `${operation}:global` })
    let calls = 0
    const limited = { ok: false as const, failure: { code: 'rate-limited' as const, global: true, retryAfterSeconds: 2 } }
    const discord = client({
      createExternal: async () => { calls += 1; return calls === 1 ? limited : { ok: true, event: remote(target) } },
      list: async () => { calls += 1; return calls === 1 ? limited : { ok: true, events: [matchingRemote(item, target)] } },
      get: async () => { calls += 1; return calls === 1 ? limited : { ok: true, event: matchingRemote(item, target) } },
      restoreExternal: async () => ({ ok: true, event: remote(target) }),
      updateStatus: async () => ({ ok: false, failure: { code: 'rate-limited', global: true, retryAfterSeconds: 2 } }),
    })
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
    const delayed = await jobState(item.bindingId, operation)
    expect(delayed.state).toBe('retry')
    expect(delayed.next.getTime()).toBeGreaterThan(Date.now())
    const control = await withClient((db) => db.query<{ readonly until: Date | null }>("SELECT global_rate_limited_until AS until FROM notification_provider_controls WHERE provider='discord'"))
    expect(control.rows[0]!.until).toBeInstanceOf(Date)
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
    expect(calls).toBe(1)
    await withClient(async (db) => {
      await db.query("UPDATE notification_provider_controls SET global_rate_limited_until=now()-interval '1 second' WHERE provider='discord'")
      await db.query("UPDATE discord_event_sync_jobs SET next_attempt_at=now()-interval '1 second' WHERE binding_id=$1 AND operation=$2", [item.bindingId, operation])
    })
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
    expect(calls).toBe(2)
  })

  it('does not let a stale inspect 404 mark a newly rebound primary as deleted', async () => {
    const item = await fixture()
    await withClient((db) => db.query("UPDATE discord_event_bindings SET provider_event_id='old-id',bot_user_id='bot-1',observed_state='scheduled',sync_state='succeeded' WHERE id=$1", [item.bindingId]))
    await enqueue(item, 'inspect', { target: 'old-id' })
    const response = controlled<Awaited<ReturnType<DiscordScheduledEventClient['get']>>>()
    const batch = withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ get: async () => { response.enteredResolve(); return response.promise } }) }))
    await response.entered
    await withClient(async (db) => {
      await db.query("UPDATE discord_event_sync_jobs SET lease_token=gen_random_uuid(),lease_expires_at=now()+interval '60 seconds' WHERE binding_id=$1 AND operation='inspect'", [item.bindingId])
      await db.query("UPDATE discord_event_bindings SET provider_event_id='new-id',observed_state='scheduled',sync_state='succeeded',error_code=NULL WHERE id=$1", [item.bindingId])
    })
    response.resolve({ ok: false, failure: { code: 'not-found' } })
    await batch
    const state = await withClient((db) => db.query<{ readonly provider: string; readonly observed: string; readonly error: string | null }>('SELECT provider_event_id AS provider,observed_state AS observed,error_code AS error FROM discord_event_bindings WHERE id=$1', [item.bindingId]))
    expect(state.rows[0]).toEqual({ provider: 'new-id', observed: 'scheduled', error: null })
    const receipt = await withClient((db) => db.query<{ readonly outcome: string }>("SELECT outcome FROM discord_event_sync_attempts WHERE binding_id=$1 AND operation='inspect'", [item.bindingId]))
    expect(receipt.rows).toContainEqual({ outcome: 'not-found' })
  })

  it.each(['inspect', 'restore', 'adopt'] as const)('persists the %s remote receipt after its lease is reclaimed without changing business state', async (operation) => {
    await reset()
    const item = await fixture()
    const target = `${operation}-old`
    await withClient((db) => db.query("UPDATE discord_event_bindings SET provider_event_id=$2,bot_user_id='bot-1',observed_state='mismatch',sync_state='needs_attention' WHERE id=$1", [item.bindingId, target]))
    await enqueue(item, operation, { target, key: `${operation}:stale` })
    const held = controlled<Awaited<ReturnType<DiscordScheduledEventClient['get']>>>()
    const patched = controlled<Awaited<ReturnType<DiscordScheduledEventClient['restoreExternal']>>>()
    const discord = client({ get: async () => { held.enteredResolve(); return held.promise }, restoreExternal: async () => { patched.enteredResolve(); return patched.promise } })
    const batch = withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
    await held.entered
    if (operation === 'restore') {
      held.resolve({ ok: true, event: remote(target) })
      await patched.entered
    }
    await withClient(async (db) => {
      await db.query("UPDATE discord_event_sync_jobs SET lease_token=gen_random_uuid(),lease_expires_at=now()+interval '60 seconds' WHERE binding_id=$1 AND operation=$2", [item.bindingId, operation])
      await db.query("UPDATE discord_event_bindings SET provider_event_id='new-primary',observed_state='scheduled',sync_state='succeeded',error_code=NULL WHERE id=$1", [item.bindingId])
    })
    if (operation === 'restore') patched.resolve({ ok: true, event: remote(target) })
    else held.resolve({ ok: true, event: matchingRemote(item, target) })
    await batch
    const result = await withClient((db) => db.query<{ readonly provider: string; readonly observed: string; readonly candidate: string | null; readonly outcome: string | null }>(`SELECT b.provider_event_id AS provider,b.observed_state AS observed,a.candidate_provider_event_id AS candidate,a.outcome
      FROM discord_event_bindings b JOIN discord_event_sync_attempts a ON a.binding_id=b.id WHERE b.id=$1 AND a.operation=$2`, [item.bindingId, operation]))
    expect(result.rows[0]!.provider).toBe('new-primary')
    expect(result.rows[0]!.observed).toBe('scheduled')
    expect(result.rows[0]!.outcome).not.toBeNull()
    if (operation !== 'inspect') expect(result.rows[0]!.candidate).toBe(target)
  })

  it('bounds repeated bot-identity 5xx failures at six attempts', async () => {
    const item = await fixture()
    let identityCalls = 0
    const discord = client({ getCurrentBot: async () => { identityCalls += 1; return { ok: false, failure: { code: 'server' } } } })
    for (let run = 0; run < 6; run += 1) {
      await withClient((db) => runDiscordEventSyncBatch({ client: db, discord }))
      if (run < 5) await withClient((db) => db.query("UPDATE discord_event_sync_jobs SET next_attempt_at=now()-interval '1 second' WHERE binding_id=$1", [item.bindingId]))
    }
    const result = await jobState(item.bindingId, 'create')
    expect(identityCalls).toBe(6)
    expect(result).toMatchObject({ state: 'blocked', error: 'retry_limit', attempts: 6 })
  })

  it('does not let terminal orphan cleanup overwrite a different live primary', async () => {
    const item = await fixture()
    await withClient(async (db) => {
      await db.query("UPDATE discord_event_bindings SET provider_event_id='live-primary',bot_user_id='bot-1',desired_state='scheduled',observed_state='scheduled',sync_state='succeeded' WHERE id=$1", [item.bindingId])
      await db.query("UPDATE discord_event_sync_jobs SET state='obsolete' WHERE id=$1", [item.jobId])
      await db.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id) VALUES ($1,1,'cleanup','cleanup:orphan','orphan')", [item.bindingId])
    })
    await withClient((db) => runDiscordEventSyncBatch({ client: db, discord: client({ get: async () => ({ ok: true, event: { ...remote('orphan'), status: 'CANCELED' } }) }) }))
    const binding = await withClient((db) => db.query<{ readonly provider: string; readonly observed: string }>('SELECT provider_event_id AS provider,observed_state AS observed FROM discord_event_bindings WHERE id=$1', [item.bindingId]))
    expect(binding.rows[0]).toEqual({ provider: 'live-primary', observed: 'scheduled' })
  })
})
