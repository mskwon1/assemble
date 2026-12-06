import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { recordFinalPublicationIntent, recordPublicationCleanupIntent } from '../src/modules/discord-events/transitions.server.js'
import { discordEventsPublicOrigin } from '../src/modules/discord-events/config.server.js'
import { getEventPublication, getPublicationSettings, requestPublicationAction, setPublicationEnabled } from '../src/modules/discord-events/service.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule } from '../src/modules/events/proposals.js'
import { acceptFinalTime, closeEvent, createEvent, joinEvent, leaveEvent, reopenRecruitment } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const pool = new Pool({ connectionString })
process.env.DATABASE_URL = connectionString

async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const client = await pool.connect(); try { return await operation(client) } finally { client.release() } }
async function reset(): Promise<void> { await db((client) => client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE').then(() => undefined)) }

async function fixture(workspaceId = 1): Promise<{ readonly eventId: string; readonly proposalId: string; readonly memberId: string }> {
  return db(async (client) => {
    const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, 'event publisher', `${user}@fixture.invalid`])
    const member = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status,workspace_id) VALUES ($1,$2,$3,'active',$4) RETURNING id", [user, `subject-${user}`, 'publisher', workspaceId])
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (700,'Published game') ON CONFLICT (app_id) DO NOTHING")
    const event = await client.query<{ readonly id: string }>("INSERT INTO events (game_app_id,host_member_id,phase,recruitment_status,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes) VALUES (700,$1,'final','closed','week','2099-01-05T00:00:00Z','2099-01-12T00:00:00Z',1,1,60) RETURNING id", [member.rows[0]!.id])
    await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [event.rows[0]!.id, member.rows[0]!.id])
    await client.query('INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES (gen_random_uuid(),$1,\'2099-01-06T00:00:00Z\')', [event.rows[0]!.id])
    const proposal = await client.query<{ readonly id: string }>("INSERT INTO event_schedule_proposals (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status) SELECT $1,r.id,(SELECT id FROM event_participations WHERE event_id=$1 LIMIT 1),'2099-01-06T01:00:00Z','2099-01-06T02:00:00Z','2099-01-06T00:30:00Z','final' FROM availability_rounds r WHERE r.event_id=$1 RETURNING id", [event.rows[0]!.id])
    await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [event.rows[0]!.id, proposal.rows[0]!.id])
    return { eventId: event.rows[0]!.id, proposalId: proposal.rows[0]!.id, memberId: member.rows[0]!.id }
  })
}

async function enableSettings(memberId: string): Promise<void> {
  await db(async (client) => {
    await client.query("UPDATE members SET role='admin' WHERE id=$1", [memberId])
    await client.query("INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin) VALUES (1,true,3,'fixture-guild','https://assemble.example') ON CONFLICT (id) DO UPDATE SET enabled=true,revision=3,guild_id='fixture-guild',public_origin='https://assemble.example'")
  })
}

async function publishedBinding(value: { readonly eventId: string; readonly proposalId: string }, input: { readonly providerId?: string; readonly observedState?: string } = {}): Promise<string> {
  return db(async (client) => {
    const binding = await client.query<{ readonly id: string }>(`INSERT INTO discord_event_bindings (event_id,proposal_id,guild_id,settings_revision,marker,provider_event_id,desired_payload,observed_state,sync_state)
      VALUES ($1,$2,'fixture-guild',3,$3,$4,$5,$6,'succeeded') RETURNING id`, [
      value.eventId,
      value.proposalId,
      randomUUID(),
      input.providerId ?? '123456789012345678',
      JSON.stringify({ gameName: 'Published game', startsAt: '2099-01-06T01:00:00.000Z', endsAt: '2099-01-06T02:00:00.000Z', location: `https://assemble.example/parties/${value.eventId}`, marker: 'fixture' }),
      input.observedState ?? 'scheduled',
    ])
    return binding.rows[0]!.id
  })
}

type ReadyPerson = { readonly id: string }
type ActualFinalFixture = { readonly eventId: string; readonly proposalId: string; readonly host: ReadyPerson; readonly departing: ReadyPerson; readonly successor: ReadyPerson }
const actualRange = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T04:00:00+00:00' }]

async function readyPerson(name: string): Promise<ReadyPerson> {
  return db(async (client) => {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [userId, name, `${userId}@fixture.invalid`])
    const member = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [userId, `subject-${userId}`, name])
    await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [member.rows[0]!.id])
    return member.rows[0]!
  })
}

async function activeParticipation(eventId: string, memberId: string): Promise<string> {
  return db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).rows[0]!.id)
}

type PublicationSnapshot = {
  readonly bindings: readonly { readonly id: string; readonly providerId: string | null; readonly desired: string; readonly payload: string }[]
  readonly current: { readonly proposalId: string | null; readonly startsAt: string | null; readonly endsAt: string | null }
  readonly jobs: { readonly creates: string; readonly cleanups: string }
}

async function publicationSnapshot(eventId: string): Promise<PublicationSnapshot> {
  return db(async (client) => {
    const bindings = await client.query<{ readonly id: string; readonly providerId: string | null; readonly desired: string; readonly payload: string }>('SELECT id,provider_event_id AS "providerId",desired_state AS desired,desired_payload::text AS payload FROM discord_event_bindings WHERE event_id=$1 ORDER BY id', [eventId])
    const current = (await client.query<{ readonly proposalId: string | null; readonly startsAt: Date | null; readonly endsAt: Date | null }>(`SELECT e.current_proposal_id AS "proposalId",p.starts_at AS "startsAt",p.ends_at AS "endsAt"
      FROM events e LEFT JOIN event_schedule_proposals p ON p.id=e.current_proposal_id WHERE e.id=$1`, [eventId])).rows[0]!
    const jobs = (await client.query<{ readonly creates: string; readonly cleanups: string }>(`SELECT count(*) FILTER (WHERE j.operation='create')::text AS creates,count(*) FILTER (WHERE j.operation='cleanup')::text AS cleanups
      FROM discord_event_sync_jobs j JOIN discord_event_bindings b ON b.id=j.binding_id WHERE b.event_id=$1`, [eventId])).rows[0]!
    return { bindings: bindings.rows, current: { proposalId: current.proposalId, startsAt: current.startsAt?.toISOString() ?? null, endsAt: current.endsAt?.toISOString() ?? null }, jobs }
  })
}

async function eventHostAndActiveCount(eventId: string): Promise<{ readonly hostId: string; readonly active: string }> {
  return db(async (client) => (await client.query<{ readonly hostId: string; readonly active: string }>(`SELECT e.host_member_id AS "hostId",(SELECT count(*)::text FROM event_participations p WHERE p.event_id=e.id AND p.left_at IS NULL) AS active
    FROM events e WHERE e.id=$1`, [eventId])).rows[0]!)
}

async function actualFinalFixture(): Promise<ActualFinalFixture> {
  await db(async (client) => {
    await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')")
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (701,'Command-preserved published game')")
  })
  const host = await readyPerson('command-host')
  const departing = await readyPerson('command-departing')
  const successor = await readyPerson('command-successor')
  const created = await createEvent({ commandId: `actual-create:${randomUUID()}`, gameAppId: 701, period: { kind: 'week', monday: '2099-01-05' }, minimum: 2, capacity: 4, durationMinutes: 60 }, { actorMemberId: host.id })
  await joinEvent({ commandId: `actual-join-departing:${randomUUID()}`, eventId: created.eventId }, { actorMemberId: departing.id })
  await joinEvent({ commandId: `actual-join-successor:${randomUUID()}`, eventId: created.eventId }, { actorMemberId: successor.id })
  await closeEvent({ commandId: `actual-close:${randomUUID()}`, eventId: created.eventId }, { actorMemberId: host.id })
  const roundId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [created.eventId])).rows[0]!.id)
  const [hostParticipation, departingParticipation, successorParticipation] = await Promise.all([host, departing, successor].map((person) => activeParticipation(created.eventId, person.id)))
  await Promise.all([
    submitAvailability({ commandId: `actual-availability-host:${randomUUID()}`, eventId: created.eventId, roundId, participationId: hostParticipation!, ranges: actualRange }, { actorMemberId: host.id }),
    submitAvailability({ commandId: `actual-availability-departing:${randomUUID()}`, eventId: created.eventId, roundId, participationId: departingParticipation!, ranges: actualRange }, { actorMemberId: departing.id }),
    submitAvailability({ commandId: `actual-availability-successor:${randomUUID()}`, eventId: created.eventId, roundId, participationId: successorParticipation!, ranges: actualRange }, { actorMemberId: successor.id }),
  ])
  const proposal = await proposeSchedule({ commandId: `actual-propose:${randomUUID()}`, eventId: created.eventId, roundId, startAt: actualRange[0]!.startAt }, { actorMemberId: host.id })
  if (!('proposalId' in proposal) || !proposal.proposalId) throw new Error('actual final fixture proposal missing')
  const proposalId = proposal.proposalId
  await answerProposal({ commandId: `actual-agree-departing:${randomUUID()}`, eventId: created.eventId, proposalId, participationId: departingParticipation!, answer: 'agree' }, { actorMemberId: departing.id })
  await answerProposal({ commandId: `actual-agree-successor:${randomUUID()}`, eventId: created.eventId, proposalId, participationId: successorParticipation!, answer: 'agree' }, { actorMemberId: successor.id })
  return { eventId: created.eventId, proposalId, host, departing, successor }
}

describe('Discord event publication state (real PostgreSQL)', () => {
  beforeAll(async () => { process.env.DISCORD_GUILD_ID = 'fixture-guild'; process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://assemble.example'; await migrateDatabase({ purpose: 'test' }) })
  beforeEach(async () => {
    await reset()
    await db(client => client.query("UPDATE guild_workspaces SET guild_id='fixture-guild',channel_id='fixture-channel' WHERE id=1"))
  })
  afterAll(async () => { await reset(); await pool.end() })

  it('writes exactly one create intent and fences it with cleanup in the same transaction boundary', async () => {
    const value = await fixture()
    await db(async (client) => { await client.query('BEGIN'); try { await client.query("INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin) VALUES (1,true,3,'fixture-guild','https://assemble.example')"); await recordFinalPublicationIntent(client, value); await recordFinalPublicationIntent(client, value); await recordPublicationCleanupIntent(client, { eventId: value.eventId, reason: 'event_cancelled' }); await client.query('COMMIT') } catch (error) { await client.query('ROLLBACK'); throw error } })
    const row = await db(async (client) => (await client.query<{ readonly desired: string; readonly jobs: string }>("SELECT (SELECT desired_state FROM discord_event_bindings WHERE event_id=$1) AS desired,(SELECT count(*)::text FROM discord_event_sync_jobs j JOIN discord_event_bindings b ON b.id=j.binding_id WHERE b.event_id=$1) AS jobs", [value.eventId])).rows[0]!)
    expect(row).toEqual({ desired: 'absent', jobs: '2' })
  })

  it('isolates guild publications, participant links, recovery and disable operations', async () => {
    const secondGuild = randomUUID()
    const { rows: [workspace] } = await pool.query<{ id: number }>('INSERT INTO guild_workspaces (guild_id,channel_id,name) VALUES ($1,$2,$1) RETURNING id', [secondGuild, randomUUID()])
    const a = await fixture()
    const b = await fixture(workspace!.id)
    for (const value of [a, b]) {
      await pool.query("UPDATE members SET role='admin' WHERE id=$1", [value.memberId])
      await setPublicationEnabled({ enabled: true, expectedRevision: 0, exposureAcknowledged: true }, { actorMemberId: value.memberId })
      await db(client => recordFinalPublicationIntent(client, value))
    }
    const settings = await getPublicationSettings({ actorMemberId: a.memberId })
    expect(settings.bindings.map(binding => binding.eventId)).toEqual([a.eventId])
    const settingsB = await getPublicationSettings({ actorMemberId: b.memberId })
    expect(settingsB.bindings.map(binding => binding.eventId)).toEqual([b.eventId])
    const target = settingsB.bindings[0]!
    expect(target.guildId).toBe(secondGuild)
    await expect(getEventPublication(a.memberId, b.eventId)).rejects.toThrow('unavailable')
    await expect(requestPublicationAction({ bindingId: target.id, expectedRevision: target.desiredRevision, action: 'cleanup' }, { actorMemberId: a.memberId })).rejects.toThrow('changed')
    await setPublicationEnabled({ enabled: false, expectedRevision: settings.revision, exposureAcknowledged: false }, { actorMemberId: a.memberId })
    const unchanged = await getPublicationSettings({ actorMemberId: b.memberId })
    expect(unchanged.enabled).toBe(true)
    expect(unchanged.bindings).toEqual(settingsB.bindings)
    await pool.query('DELETE FROM discord_event_publication_settings WHERE id=$1', [workspace!.id])
  })

  it('uses the published event link to check the configured origin even when the description contains another URL', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const earlierOrigin = process.env.DISCORD_EVENTS_PUBLIC_ORIGIN
    try {
      const newOrigin = 'https://new.assemble.example'
      await pool.query('UPDATE events SET description=$1 WHERE id=$2', [newOrigin, value.eventId])
      await db(client => recordFinalPublicationIntent(client, value))
      process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = newOrigin
      await expect(setPublicationEnabled({ enabled: true, expectedRevision: 3, exposureAcknowledged: true }, { actorMemberId: value.memberId })).rejects.toThrow('cleanup must finish')
    } finally {
      process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = earlierOrigin
    }
  })

  it('rolls back binding and jobs with the caller transaction', async () => {
    const value = await fixture()
    await db(async (client) => { await client.query("INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin) VALUES (1,true,1,'fixture-guild','https://assemble.example')"); await client.query('BEGIN'); await recordFinalPublicationIntent(client, value); await client.query('ROLLBACK') })
    await expect(db(async (client) => Number((await client.query('SELECT count(*) FROM discord_event_bindings WHERE event_id=$1', [value.eventId])).rows[0]!.count))).resolves.toBe(0)
  })

  it('rejects loopback and credentialed public origins before an event can be published', () => {
    const saved = process.env.DISCORD_EVENTS_PUBLIC_ORIGIN
    try {
      for (const value of ['https://localhost', 'https://preview.localhost', 'https://[::1]', 'https://user:secret@example.test']) {
        process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = value
        expect(() => discordEventsPublicOrigin()).toThrow()
      }
    } finally { process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = saved }
  })

  it('requires an active administrator and rejects a stale publication-settings revision', async () => {
    const value = await fixture()
    await expect(getPublicationSettings({ actorMemberId: value.memberId })).rejects.toThrow('administrator')
    await db((client) => client.query("UPDATE members SET role='admin' WHERE id=$1", [value.memberId]))
    const initial = await getPublicationSettings({ actorMemberId: value.memberId })
    expect(initial).toMatchObject({ enabled: false, revision: 0, configuration: { guildId: 'fixture-guild' } })
    await expect(setPublicationEnabled({ expectedRevision: initial.revision, enabled: true, exposureAcknowledged: true }, { actorMemberId: value.memberId })).resolves.toMatchObject({ enabled: true, revision: 1 })
    await expect(setPublicationEnabled({ expectedRevision: initial.revision, enabled: false, exposureAcknowledged: false }, { actorMemberId: value.memberId })).rejects.toThrow('changed')
  })

  it('shows a link only for the current scheduled proposal and hides terminal events', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    await publishedBinding(value)

    await expect(getEventPublication(value.memberId, value.eventId)).resolves.toMatchObject({
      state: 'published',
      discordEventUrl: 'https://discord.com/events/fixture-guild/123456789012345678',
    })

    await db((client) => client.query("UPDATE discord_event_bindings SET observed_state='completed' WHERE event_id=$1", [value.eventId]))
    await expect(getEventPublication(value.memberId, value.eventId)).resolves.toMatchObject({ state: 'ended', discordEventUrl: null })

    await db(async (client) => {
      const next = await client.query<{ readonly id: string }>(`INSERT INTO event_schedule_proposals (event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status)
        SELECT event_id,source_round_id,proposer_participation_id,'2099-01-07T01:00:00Z','2099-01-07T02:00:00Z','2099-01-06T00:30:00Z','final'
        FROM event_schedule_proposals WHERE id=$1 RETURNING id`, [value.proposalId])
      await client.query("UPDATE events SET current_proposal_id=$2 WHERE id=$1", [value.eventId, next.rows[0]!.id])
    })
    await expect(getEventPublication(value.memberId, value.eventId)).resolves.toMatchObject({ state: 'not_published', discordEventUrl: null })
  })

  it('records an administrator-confirmed fixed-guild adoption request without accepting a cross-guild URL', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const bindingId = await publishedBinding(value, { providerId: undefined, observedState: 'unknown' })
    await db((client) => client.query("UPDATE discord_event_bindings SET provider_event_id=NULL,sync_state='needs_attention' WHERE id=$1", [bindingId]))

    await expect(requestPublicationAction({
      action: 'adopt', bindingId, expectedRevision: 1,
      remoteEventUrl: 'https://discord.com/events/other-guild/123456789012345678', remoteOwnershipAcknowledged: true,
    }, { actorMemberId: value.memberId })).rejects.toThrow('unavailable')

    await expect(requestPublicationAction({
      action: 'adopt', bindingId, expectedRevision: 1,
      remoteEventUrl: 'https://discord.com/events/fixture-guild/123456789012345678', remoteOwnershipAcknowledged: true,
    }, { actorMemberId: value.memberId })).resolves.toBeUndefined()

    const adoption = await db(async (client) => (await client.query<{ readonly action: string; readonly actor: string; readonly target: string; readonly acknowledgement: Date | null }>(`SELECT operation AS action,requested_by_member_id AS actor,remote_target_id AS target,remote_ownership_acknowledged_at AS acknowledgement
      FROM discord_event_sync_jobs WHERE binding_id=$1 ORDER BY created_at DESC LIMIT 1`, [bindingId])).rows[0]!)
    expect(adoption).toMatchObject({
      action: 'adopt', actor: value.memberId, target: '123456789012345678', acknowledgement: expect.any(Date),
    })
  })

  it('refuses a recreate while a current lease exists and only permits a future current final proposal', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const bindingId = await publishedBinding(value, { providerId: undefined, observedState: 'unknown' })
    await db((client) => client.query("UPDATE discord_event_bindings SET provider_event_id=NULL,sync_state='needs_attention' WHERE id=$1", [bindingId]))
    await db((client) => client.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,state,lease_token,lease_expires_at) VALUES ($1,1,'reconcile','active-lease','leased',gen_random_uuid(),now()+interval '1 minute')", [bindingId]))

    await expect(requestPublicationAction({ action: 'recreate', bindingId, expectedRevision: 1, duplicateRiskAcknowledged: true }, { actorMemberId: value.memberId })).rejects.toThrow(/lease|current|pending/i)

    await db(async (client) => {
      await client.query("UPDATE discord_event_sync_jobs SET state='obsolete',lease_token=NULL,lease_expires_at=NULL WHERE binding_id=$1", [bindingId])
      await client.query("UPDATE event_schedule_proposals SET starts_at=now()-interval '1 hour',ends_at=now()-interval '30 minutes' WHERE id=$1", [value.proposalId])
    })
    await expect(requestPublicationAction({ action: 'recreate', bindingId, expectedRevision: 1, duplicateRiskAcknowledged: true }, { actorMemberId: value.memberId })).rejects.toThrow(/future|current|available/i)
  })

  it('records an acknowledged recreate as a new revision while retaining and releasing the earlier unknown receipt', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const bindingId = await publishedBinding(value, { providerId: undefined, observedState: 'unknown' })
    const old = await db(async (client) => {
      await client.query("UPDATE discord_event_bindings SET provider_event_id=NULL,sync_state='needs_attention' WHERE id=$1", [bindingId])
      const job = await client.query<{ readonly id: string }>("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,state) VALUES ($1,1,'create','uncertain-create','blocked') RETURNING id", [bindingId])
      return (await client.query<{ readonly attemptId: string }>(`INSERT INTO discord_event_sync_attempts (job_id,binding_id,revision,operation,request_marker)
        VALUES ($1,$2,1,'create','uncertain-marker') RETURNING attempt_id AS "attemptId"`, [job.rows[0]!.id, bindingId])).rows[0]!
    })

    await expect(requestPublicationAction({ action: 'recreate', bindingId, expectedRevision: 1, duplicateRiskAcknowledged: true }, { actorMemberId: value.memberId })).resolves.toBeUndefined()
    const rows = await db(async (client) => {
      const binding = (await client.query<{ readonly revision: number }>('SELECT desired_revision AS revision FROM discord_event_bindings WHERE id=$1', [bindingId])).rows[0]!
      const job = (await client.query<{ readonly revision: number; readonly actor: string; readonly acknowledgement: Date | null }>(`SELECT revision,requested_by_member_id AS actor,duplicate_risk_acknowledged_at AS acknowledgement
        FROM discord_event_sync_jobs WHERE binding_id=$1 AND operation='create' AND revision=2`, [bindingId])).rows[0]!
      const receipt = (await client.query<{ readonly releasedAt: Date | null; readonly releasedBy: string | null; readonly attemptId: string }>(`SELECT operator_released_at AS "releasedAt",operator_released_by_member_id AS "releasedBy",attempt_id AS "attemptId"
        FROM discord_event_sync_attempts WHERE attempt_id=$1`, [old.attemptId])).rows[0]!
      return { binding, job, receipt }
    })
    expect(rows.binding).toEqual({ revision: 2 })
    expect(rows.job).toMatchObject({ revision: 2, actor: value.memberId, acknowledgement: expect.any(Date) })
    expect(rows.receipt).toMatchObject({ attemptId: old.attemptId, releasedAt: expect.any(Date), releasedBy: value.memberId })
  })

  it('allows an administrator to stop publication despite an invalid replacement environment and fences the create work', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const bindingId = await publishedBinding(value)
    await db((client) => client.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,state) VALUES ($1,1,'create','create','pending')", [bindingId]))
    const saved = process.env.DISCORD_EVENTS_PUBLIC_ORIGIN
    process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = 'https://localhost'
    try {
      await expect(setPublicationEnabled({ expectedRevision: 3, enabled: false, exposureAcknowledged: false }, { actorMemberId: value.memberId })).resolves.toMatchObject({ enabled: false, revision: 4 })
    } finally {
      process.env.DISCORD_EVENTS_PUBLIC_ORIGIN = saved
    }
    const disabled = await db(async (client) => (await client.query<{ readonly desired: string; readonly state: string }>(`SELECT b.desired_state AS desired,j.state
      FROM discord_event_bindings b JOIN discord_event_sync_jobs j ON j.binding_id=b.id
      WHERE b.id=$1 AND j.operation='create'`, [bindingId])).rows[0]!)
    expect(disabled).toEqual({ desired: 'absent', state: 'obsolete' })
  })

  it('preserves a published final binding through real refill, leave, and host-transfer commands without scheduling replacement Discord work', async () => {
    const value = await actualFinalFixture()
    await enableSettings(value.host.id)
    await publishedBinding(value)
    const baseline = await publicationSnapshot(value.eventId)
    const newcomer = await readyPerson('command-refill')

    await expect(reopenRecruitment({ commandId: `actual-reopen:${randomUUID()}`, eventId: value.eventId }, { actorMemberId: value.host.id })).resolves.toMatchObject({ phase: 'final', recruitmentStatus: 'open' })
    await expect(acceptFinalTime({ commandId: `actual-refill:${randomUUID()}`, eventId: value.eventId, proposalId: value.proposalId }, { actorMemberId: newcomer.id })).resolves.toMatchObject({ phase: 'final', recruitmentStatus: 'closed' })
    expect(await publicationSnapshot(value.eventId)).toEqual(baseline)
    expect(await eventHostAndActiveCount(value.eventId)).toEqual({ hostId: value.host.id, active: '4' })

    await expect(leaveEvent({ commandId: `actual-departing-leave:${randomUUID()}`, eventId: value.eventId }, { actorMemberId: value.departing.id })).resolves.toMatchObject({ eventId: value.eventId, phase: 'final' })
    expect(await publicationSnapshot(value.eventId)).toEqual(baseline)
    expect(await eventHostAndActiveCount(value.eventId)).toEqual({ hostId: value.host.id, active: '3' })

    const successorParticipation = await activeParticipation(value.eventId, value.successor.id)
    const transfer = await requestHostTransfer({ commandId: `actual-transfer-request:${randomUUID()}`, eventId: value.eventId, targetParticipationId: successorParticipation }, { actorMemberId: value.host.id })
    await expect(respondHostTransfer({ commandId: `actual-transfer-accept:${randomUUID()}`, eventId: value.eventId, transferId: transfer.transferId, answer: 'accept' }, { actorMemberId: value.successor.id })).resolves.toMatchObject({ status: 'accepted' })
    expect(await publicationSnapshot(value.eventId)).toEqual(baseline)
    expect(await eventHostAndActiveCount(value.eventId)).toEqual({ hostId: value.successor.id, active: '3' })

    await expect(leaveEvent({ commandId: `actual-former-host-leave:${randomUUID()}`, eventId: value.eventId }, { actorMemberId: value.host.id })).resolves.toMatchObject({ eventId: value.eventId, phase: 'final' })
    expect(await publicationSnapshot(value.eventId)).toEqual(baseline)
    expect(await eventHostAndActiveCount(value.eventId)).toEqual({ hostId: value.successor.id, active: '2' })
  })

  it('keeps deleted events out of restore, offers explicit recreate, and only restores a future scheduled mismatch', async () => {
    const value = await fixture()
    await enableSettings(value.memberId)
    const bindingId = await publishedBinding(value, { observedState: 'deleted' })
    await db((client) => client.query("INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,state) VALUES ($1,1,'create','create','pending')", [bindingId]))

    const settings = await getPublicationSettings({ actorMemberId: value.memberId })
    const deleted = settings.bindings.find((binding) => binding.id === bindingId)?.allowedActions
    expect(deleted).not.toContain('restore')
    expect(deleted).toContain('recreate')

    await db((client) => client.query("UPDATE discord_event_bindings SET observed_state='mismatch',provider_event_id='123456789012345678' WHERE id=$1", [bindingId]))
    const mismatch = await getPublicationSettings({ actorMemberId: value.memberId })
    expect(mismatch.bindings.find((binding) => binding.id === bindingId)?.allowedActions).toContain('restore')

    await expect(requestPublicationAction({ action: 'cleanup', bindingId, expectedRevision: 1, remoteEventUrl: 'https://discord.com/events/fixture-guild/123456789012345678' }, { actorMemberId: value.memberId })).resolves.toBeUndefined()
    const cleanup = await db(async (client) => (await client.query<{ readonly desired: string; readonly createState: string }>(`SELECT b.desired_state AS desired,
      (SELECT state FROM discord_event_sync_jobs WHERE binding_id=b.id AND operation='create' ORDER BY created_at LIMIT 1) AS "createState"
      FROM discord_event_bindings b WHERE b.id=$1`, [bindingId])).rows[0]!)
    expect(cleanup).toEqual({ desired: 'absent', createState: 'obsolete' })
  })
})
