import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule, rescheduleEvent } from '../src/modules/events/proposals.js'
import { createEvent, joinEvent, leaveEvent, reopenRecruitment } from '../src/modules/events/service.js'
import { requestHostTransfer, respondHostTransfer } from '../src/modules/events/transfers.js'
import { handleDiscordInteraction, runDiscordInteractionBatch } from '../src/modules/discord/interactions.server.js'
import { productionComponentPurposes, productionInteractionCommands, productionInteractionRegistry } from '../src/modules/discord/commands/production.server.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const configuration: GuildFixtureConfiguration = { applicationId: 'edge-app', publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), guildId: 'edge-guild', commandChannelId: 'edge-channel', encryptionKey: randomBytes(32).toString('base64') }
const epoch = 1_420_070_400_000
const issuedAt = Date.now()
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }]

function interactionId(label: string): string { let hash = 0; for (const character of label) hash = (hash * 31 + character.charCodeAt(0)) & 0x3fffff; return ((BigInt(issuedAt - epoch) << 22n) | BigInt(hash)).toString() }
async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db((client) => client.query('TRUNCATE discord_interaction_inbox, discord_interaction_action_bindings, event_commands, events, steam_games, members, account, session, verification, "user" CASCADE')) }
async function member(subject: string): Promise<string> { return db(async (client) => { const user = randomUUID(); await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, subject, `${subject}@fixture.invalid`]); const inserted = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, subject, subject]); const id = inserted.rows[0]!.id; await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [id]); return id }) }
function signed(body: object): Request { const raw = JSON.stringify(body); const timestamp = String(Math.floor(Date.now() / 1000)); return new Request('http://fixture.invalid', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex') } }) }
function slash(label: string, subject: string, option: object): object { return { id: interactionId(label), application_id: configuration.applicationId, token: `token-${label}`, type: 2, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, data: { name: '약속', options: [option] } } }
function component(label: string, subject: string, actionKey: string, messageId: string): object { return { id: interactionId(label), application_id: configuration.applicationId, token: `token-${label}`, type: 3, guild_id: configuration.guildId, channel_id: configuration.commandChannelId, member: { user: { id: subject } }, message: { id: messageId }, data: { custom_id: actionKey } } }
async function receive(body: object): Promise<void> { expect((await handleDiscordInteraction({ request: signed(body), configuration, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes })).status).toBe(200) }
async function work(): Promise<void> { await db((client) => runDiscordInteractionBatch({ client, configuration, registry: productionInteractionRegistry, webhook: { editOriginal: async () => ({ ok: true, messageId: '123456789012345678' }) } })) }
async function binding(memberId: string, purpose: string): Promise<{ readonly key: string; readonly message: string }> { return db(async (client) => (await client.query<{ readonly key: string; readonly message: string }>('SELECT action_key AS key,message_id AS message FROM discord_interaction_action_bindings WHERE member_id=$1 AND purpose=$2 AND activated_at IS NOT NULL AND consumed_at IS NULL ORDER BY activated_at DESC LIMIT 1', [memberId, purpose])).rows[0]!) }

type FinalVacancy = { readonly eventId: string; readonly proposalId: string; readonly host: string; readonly departed: string }
async function finalVacancy(): Promise<FinalVacancy> {
  const host = await member('host'); const departed = await member('departed')
  await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (822,'Final vacancy')"))
  const made = await createEvent({ commandId: 'edge-create', gameAppId: 822, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 2, durationMinutes: 60 }, { actorMemberId: host })
  await joinEvent({ commandId: 'edge-join', eventId: made.eventId }, { actorMemberId: departed })
  const ids = await db(async (client) => ({ roundId: (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [made.eventId])).rows[0]!.id, host: (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [made.eventId, host])).rows[0]!.id, departed: (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [made.eventId, departed])).rows[0]!.id }))
  await submitAvailability({ commandId: 'edge-host-time', eventId: made.eventId, roundId: ids.roundId, participationId: ids.host, ranges: range }, { actorMemberId: host })
  await submitAvailability({ commandId: 'edge-departed-time', eventId: made.eventId, roundId: ids.roundId, participationId: ids.departed, ranges: range }, { actorMemberId: departed })
  const proposed = await proposeSchedule({ commandId: 'edge-propose', eventId: made.eventId, roundId: ids.roundId, startAt: range[0]!.startAt }, { actorMemberId: host })
  if (!('proposalId' in proposed)) throw new Error('Expected proposal.')
  if (proposed.phase === 'proposed') await answerProposal({ commandId: 'edge-agree', eventId: made.eventId, proposalId: proposed.proposalId, participationId: ids.departed, answer: 'agree' }, { actorMemberId: departed })
  await leaveEvent({ commandId: 'edge-leave', eventId: made.eventId }, { actorMemberId: departed })
  await reopenRecruitment({ commandId: 'edge-reopen', eventId: made.eventId }, { actorMemberId: host })
  return { eventId: made.eventId, proposalId: proposed.proposalId, host, departed }
}

beforeAll(async () => { process.env.DATABASE_URL = connectionString; await migrateDatabase({ purpose: 'test' }); return bindTestDiscordWorkspace(configuration) })
beforeEach(reset)
afterAll(reset)

describe('Discord recruitment domain edges', () => {
  it('admits only one of two signed final-vacancy cards and keeps the current final proposal atomic', async () => {
    const value = await finalVacancy(); const first = await member('first'); const second = await member('second')
    await receive(slash('final-list-first', 'first', { name: '목록', options: [] })); await work()
    await receive(slash('final-list-second', 'second', { name: '목록', options: [] })); await work()
    const one = await binding(first, 'event.accept-final.v1'); const two = await binding(second, 'event.accept-final.v1')
    await receive(component('final-click-first', 'first', one.key, one.message)); await receive(component('final-click-second', 'second', two.key, two.message))
    await Promise.all([work(), work()])
    await db(async (client) => {
      const current = await client.query<{ readonly proposal: string; readonly count: string }>('SELECT current_proposal_id AS proposal,(SELECT count(*)::text FROM event_participations WHERE event_id=e.id AND left_at IS NULL) AS count FROM events e WHERE id=$1', [value.eventId])
      expect(current.rows[0]).toEqual({ proposal: value.proposalId, count: '2' })
      const admitted = await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM event_participations WHERE event_id=$1 AND member_id=ANY($2::uuid[]) AND left_at IS NULL', [value.eventId, [first, second]])
      expect(admitted.rows).toEqual([{ count: '1' }])
      expect((await client.query("SELECT 1 FROM proposal_responses r JOIN event_participations p ON p.id=r.participation_id AND p.left_at IS NULL WHERE r.proposal_id=$1", [value.proposalId])).rowCount).toBe(2)
    })
  })

  it('rejects an old final-vacancy card after rescheduling without changing the replacement proposal', async () => {
    const value = await finalVacancy(); const candidate = await member('candidate')
    await receive(slash('stale-final-list', 'candidate', { name: '목록', options: [] })); await work(); const old = await binding(candidate, 'event.accept-final.v1')
    const replacement = await rescheduleEvent({ commandId: 'edge-reschedule', eventId: value.eventId, proposalId: value.proposalId, startAt: '2099-01-06T02:00:00+00:00' }, { actorMemberId: value.host })
    if (!('proposalId' in replacement)) throw new Error('Expected replacement proposal.')
    await receive(component('stale-final-click', 'candidate', old.key, old.message)); await work()
    await db(async (client) => {
      const event = await client.query<{ readonly proposal: string; readonly phase: string }>('SELECT current_proposal_id AS proposal,phase FROM events WHERE id=$1', [value.eventId])
      // The departed participant leaves a one-person roster, so a valid replacement
      // finalizes immediately. The stale card must still not add the candidate.
      expect(event.rows[0]).toEqual({ proposal: replacement.proposalId, phase: 'final' })
      expect((await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [value.eventId, candidate])).rowCount).toBe(0)
    })
  })

  it('rejects an old close card after the host transfer is accepted', async () => {
    const oldHost = await member('old-host'); const newHost = await member('new-host')
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (823,'Transfer close')"))
    const made = await createEvent({ commandId: 'transfer-create', gameAppId: 823, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: 3, durationMinutes: 60 }, { actorMemberId: oldHost })
    await joinEvent({ commandId: 'transfer-join', eventId: made.eventId }, { actorMemberId: newHost })
    await receive(slash('old-close-list', 'old-host', { name: '마감', options: [] })); await work(); const old = await binding(oldHost, 'event.close.v1')
    const participation = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [made.eventId, newHost])).rows[0]!.id)
    const transfer = await requestHostTransfer({ commandId: 'transfer-request', eventId: made.eventId, targetParticipationId: participation }, { actorMemberId: oldHost })
    await respondHostTransfer({ commandId: 'transfer-accept', eventId: made.eventId, transferId: transfer.transferId, answer: 'accept' }, { actorMemberId: newHost })
    await receive(component('old-close-click', 'old-host', old.key, old.message)); await work()
    await db(async (client) => {
      const event = await client.query<{ readonly host: string; readonly phase: string }>('SELECT host_member_id AS host,phase FROM events WHERE id=$1', [made.eventId])
      expect(event.rows[0]).toEqual({ host: newHost, phase: 'uncoordinated' })
    })
  })

  it('rolls back a component claim, command receipt, and domain write when a product command hits unexpected SQL', async () => {
    await member('host'); const candidate = await member('candidate')
    await db((client) => client.query("INSERT INTO steam_games (app_id,name) VALUES (824,'Rollback join')"))
    await receive(slash('rollback-create', 'host', { name: '만들기', options: [{ name: '게임', value: '824' }, { name: '기간', value: 'week' }, { name: '기준일', value: '2099-01-05' }, { name: '최소인원', value: 1 }, { name: '최대인원', value: 2 }, { name: '플레이시간', value: 60 }] })); await work()
    const eventId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT id FROM events')).rows[0]!.id)
    await receive(slash('rollback-list', 'candidate', { name: '목록', options: [] })); await work(); const card = await binding(candidate, 'event.join.v1')
    await db(async (client) => { await client.query("CREATE FUNCTION fail_discord_join() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced discord join failure'; END $$"); await client.query('CREATE TRIGGER fail_discord_join BEFORE INSERT ON event_participations FOR EACH ROW EXECUTE FUNCTION fail_discord_join()') })
    try { await receive(component('rollback-component', 'candidate', card.key, card.message)); await expect(work()).rejects.toThrow('forced discord join failure') } finally { await db(async (client) => { await client.query('DROP TRIGGER IF EXISTS fail_discord_join ON event_participations'); await client.query('DROP FUNCTION IF EXISTS fail_discord_join()') }) }
    await db(async (client) => {
      expect((await client.query('SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, candidate])).rowCount).toBe(0)
      expect((await client.query('SELECT 1 FROM event_commands WHERE command_id=$1', [`discord:${configuration.applicationId}:${interactionId('rollback-component')}`])).rowCount).toBe(0)
      const state = await client.query<{ readonly consumed: Date | null; readonly receipt: string | null }>('SELECT b.consumed_at AS consumed,i.receipt FROM discord_interaction_action_bindings b JOIN discord_interaction_inbox i ON i.action_binding_id=b.id WHERE b.action_key=$1', [card.key])
      expect(state.rows[0]).toEqual({ consumed: null, receipt: null })
    })
  })
})
