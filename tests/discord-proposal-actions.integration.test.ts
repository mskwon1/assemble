import { bindTestDiscordWorkspace, type GuildFixtureConfiguration } from './helpers/discord-workspace.js'
import { generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url.js'
import { migrateDatabase } from '../src/db/migrate.js'
import { productionComponentPurposes, productionInteractionCommands, productionInteractionRegistry, productionInteractionStatusRegistry, productionStatusComponentPurposes } from '../src/modules/discord/commands/production.server.js'
import { handleDiscordInteraction, runDiscordInteractionBatch } from '../src/modules/discord/interactions.server.js'
import { submitAvailability } from '../src/modules/events/availability.js'
import { answerProposal, proposeSchedule } from '../src/modules/events/proposals.js'
import { cancelEvent, createEvent, joinEvent, leaveEvent } from '../src/modules/events/service.js'
import { productionNotificationRegistry, runNotificationBatch } from '../src/modules/notifications/service.js'

const connectionString = databaseUrlFromEnvironment({ purpose: 'test' })
const keys = generateKeyPairSync('ed25519')
const config: GuildFixtureConfiguration = { applicationId: 'proposal-actions-app', publicKey: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'), guildId: 'proposal-actions-guild', commandChannelId: 'proposal-actions-channel', encryptionKey: randomBytes(32).toString('base64') }
const epoch = 1_420_070_400_000; const issuedAt = Date.now()
const range = [{ startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' }]
function id(label: string): string { let hash = 0; for (const character of label) hash = (hash * 31 + character.charCodeAt(0)) & 0x3fffff; return ((BigInt(issuedAt - epoch) << 22n) | BigInt(hash)).toString() }
async function db<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = new Pool({ connectionString }); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function reset(): Promise<void> { await db(async (client) => { await client.query('TRUNCATE events, steam_games, members, account, session, verification, "user", notification_provider_controls CASCADE'); await client.query("INSERT INTO notification_provider_controls (provider) VALUES ('discord')"); await client.query("INSERT INTO steam_games (app_id,name) VALUES (987,'DM proposal fixture')") }) }
async function member(subject: string) { return db(async (client) => { const user = `user-${subject}-${randomUUID()}`; await client.query('INSERT INTO "user" (id,name,email) VALUES ($1,$2,$3)', [user, subject, `${user}@fixture.invalid`]); const result = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ($1,$2,$3,'active') RETURNING id", [user, subject, subject]); await client.query('INSERT INTO discord_delivery_preferences (member_id,generation,consent_at,confirmed_at) VALUES ($1,1,now(),now())', [result.rows[0]!.id]); return { id: result.rows[0]!.id, subject } }) }
async function fixture(people = 2) {
  const host = await member('proposal-host'); const guests = await Promise.all(Array.from({ length: people - 1 }, (_, index) => member(`proposal-guest-${index}`)))
  const event = await createEvent({ commandId: `create:${randomUUID()}`, gameAppId: 987, period: { kind: 'week', monday: '2099-01-05' }, minimum: 1, capacity: people, durationMinutes: 60 }, { actorMemberId: host.id })
  for (const guest of guests) await joinEvent({ commandId: `join:${randomUUID()}`, eventId: event.eventId }, { actorMemberId: guest.id })
  const participants = await db(async (client) => (await client.query<{ readonly memberId: string; readonly id: string }>('SELECT member_id AS "memberId",id FROM event_participations WHERE event_id=$1 AND left_at IS NULL ORDER BY joined_at', [event.eventId])).rows)
  const roundId = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [event.eventId])).rows[0]!.id)
  await Promise.all(participants.map((entry) => submitAvailability({ commandId: `availability:${entry.memberId}`, eventId: event.eventId, roundId, participationId: entry.id, ranges: range }, { actorMemberId: entry.memberId })))
  const proposal = await proposeSchedule({ commandId: `proposal:${randomUUID()}`, eventId: event.eventId, roundId, startAt: range[0]!.startAt }, { actorMemberId: host.id })
  if (!('proposalId' in proposal) || proposal.phase !== 'proposed') throw new Error('proposal fixture did not become pending')
  return { eventId: event.eventId, proposalId: proposal.proposalId, host, guests, participants }
}
function request(body: object): Request { const raw = JSON.stringify(body); const timestamp = String(Math.floor(Date.now() / 1000)); return new Request('http://fixture.invalid/api/discord/interactions', { method: 'POST', body: raw, headers: { 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex') } }) }
function dm(label: string, subject: string, customId: string, messageId: string, channelId: string): object { return { id: id(label), application_id: config.applicationId, token: `token-${label}`, type: 3, channel_id: channelId, user: { id: subject }, message: { id: messageId }, data: { custom_id: customId } } }
async function receive(body: object): Promise<Response> { return handleDiscordInteraction({ request: request(body), configuration: config, allowedCommands: productionInteractionCommands, componentPurposes: productionComponentPurposes, statusComponentPurposes: productionStatusComponentPurposes }) }
async function work(): Promise<void> { await db((client) => runDiscordInteractionBatch({ client, configuration: config, registry: productionInteractionRegistry, statusRegistry: productionInteractionStatusRegistry, webhook: { editOriginal: async () => ({ ok: true, messageId: '700000000000000001' }) } })) }
type Binding = { readonly purpose: string; readonly actionKey: string; readonly memberId: string; readonly channelId: string; readonly messageId: string; readonly active: boolean; readonly outboxId: string | null }
async function deliver(expectedSends = 1): Promise<readonly Binding[]> {
  const sent: Array<{ readonly content: string; readonly components?: unknown }> = []
  await db((client) => runNotificationBatch({ client, registry: productionNotificationRegistry, discord: { sendTestMessage: async () => ({ ok: true }), sendMessage: async (input) => { sent.push({ content: input.content, components: (input as { readonly components?: unknown }).components }); return { ok: true as const, channelId: '800000000000000001', messageId: '900000000000000001' } } } }))
  expect(sent).toHaveLength(expectedSends); expect(sent[0]!.content).toContain('DM proposal fixture'); expect(sent[0]!.content).toContain('2099년 1월 6일 화요일'); expect(sent[0]!.content).toContain('오전 10:00'); expect(sent[0]!.content).toContain('오전 11:00'); expect(sent[0]!.content).toContain('(1시간)'); expect(sent[0]!.content).toContain('일정(한국 시간):'); expect(sent[0]!.content).toContain('응답 기한(한국 시간):'); expect(sent[0]!.content).toContain('https://proposal-actions.example.test/parties/'); expect(sent[0]!.components).toEqual([expect.objectContaining({ type: 1, components: expect.arrayContaining([expect.objectContaining({ label: '동의', style: 1 }), expect.objectContaining({ label: '거절', style: 4 })]) })])
  const bindings = await db(async (client) => (await client.query<Binding>(`SELECT purpose,action_key AS "actionKey",member_id AS "memberId",channel_id AS "channelId",message_id AS "messageId",activated_at IS NOT NULL AS active,source_outbox_id AS "outboxId" FROM discord_interaction_action_bindings WHERE source_kind='dm_component' ORDER BY purpose`, [])).rows)
  expect(bindings).toHaveLength(expectedSends * 2); expect(bindings).toEqual(expect.arrayContaining([expect.objectContaining({ purpose: 'proposal.agree.v1', active: true, channelId: '800000000000000001', messageId: '900000000000000001' }), expect.objectContaining({ purpose: 'proposal.reject.v1', active: true, channelId: '800000000000000001', messageId: '900000000000000001' })])); expect(bindings.every((binding) => binding.outboxId !== null)).toBe(true)
  return bindings
}
function action(bindings: readonly Binding[], purpose: string, memberId?: string): Binding { const value = bindings.find((binding) => binding.purpose === purpose && (memberId === undefined || binding.memberId === memberId)); if (!value) throw new Error(`missing ${purpose}`); return value }
async function domainSnapshot() { return db(async (client) => (await client.query<{ readonly commands: string; readonly responses: string; readonly rounds: string; readonly outbox: string; readonly event: string }>(`SELECT (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.id), '[]'::jsonb)::text FROM event_commands c) AS commands,(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.id), '[]'::jsonb)::text FROM proposal_responses r) AS responses,(SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.id), '[]'::jsonb)::text FROM availability_rounds a) AS rounds,(SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.id), '[]'::jsonb)::text FROM notification_outbox n) AS outbox,(SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id), '[]'::jsonb)::text FROM events e) AS event`)).rows[0]!) }

beforeAll(async () => { process.env.DATABASE_URL = connectionString; process.env.DISCORD_BOT_TOKEN = 'proposal-actions-fixture-token'; process.env.BETTER_AUTH_URL = 'https://proposal-actions.example.test'; await migrateDatabase({ purpose: 'test' }); return bindTestDiscordWorkspace(config) })
beforeEach(reset)
afterAll(async () => { await reset(); delete process.env.DISCORD_BOT_TOKEN; delete process.env.BETTER_AUTH_URL })

describe('Discord proposal DM actions (real PostgreSQL)', () => {
  it('delivers immutable DM actions and lets the recipient finalize through a signed agree click', async () => {
    const value = await fixture(); const bindings = await deliver(); const agree = action(bindings, 'proposal.agree.v1')
    await expect(receive(dm('agree', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    await db(async (client) => { expect((await client.query<{ readonly phase: string }>('SELECT phase FROM events WHERE id=$1', [value.eventId])).rows).toEqual([{ phase: 'final' }]); const participation = value.participants.find((entry) => entry.memberId === value.guests[0]!.id)!; expect((await client.query<{ readonly answer: string }>('SELECT answer FROM proposal_responses WHERE proposal_id=$1 AND participation_id=$2', [value.proposalId, participation.id])).rows).toEqual([{ answer: 'agree' }]); expect((await client.query<{ readonly count: string }>("SELECT count(*)::text AS count FROM discord_interaction_action_bindings WHERE source_kind='dm_component' AND consumed_at IS NOT NULL")).rows).toEqual([{ count: '2' }]) })
  })

  it('accepts a consumed proposal action only as a no-mutation status lookup', async () => {
    const value = await fixture(); const agree = action(await deliver(), 'proposal.agree.v1'); await receive(dm('first-agree', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId)); await work(); const before = await domainSnapshot()
    await expect(receive(dm('consumed-status', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    await db(async (client) => { expect(await domainSnapshot()).toEqual(before); const inbox = await client.query<{ readonly mode: string; readonly receipt: string }>('SELECT component_mode AS mode,receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('consumed-status')]); expect(inbox.rows[0]).toMatchObject({ mode: 'status' }); expect(inbox.rows[0]!.receipt).toContain('https://proposal-actions.example.test/parties/') })
  })

  it('rejects a DM action copied to another member or source message before an inbox write', async () => {
    const value = await fixture(); const outsider = await member('proposal-outsider'); const reject = action(await deliver(), 'proposal.reject.v1')
    await expect(receive(dm('wrong-actor', outsider.subject, reject.actionKey, reject.messageId, reject.channelId))).resolves.toMatchObject({ status: 403 }); await expect(receive(dm('wrong-message', value.guests[0]!.subject, reject.actionKey, '900000000000000009', reject.channelId))).resolves.toMatchObject({ status: 403 })
    await db(async (client) => { expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM discord_interaction_inbox')).rows).toEqual([{ count: '0' }]); expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM proposal_responses WHERE proposal_id=$1', [value.proposalId])).rows).toEqual([{ count: '1' }]) })
  })

  it('rejects a DM action copied to a different channel before an inbox write', async () => {
    const value = await fixture(); const agree = action(await deliver(), 'proposal.agree.v1')
    await expect(receive(dm('wrong-channel', value.guests[0]!.subject, agree.actionKey, agree.messageId, '800000000000000009'))).resolves.toMatchObject({ status: 403 })
    await db(async (client) => expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM discord_interaction_inbox')).rows).toEqual([{ count: '0' }]))
  })

  it('does not apply a delivered DM answer after its delivery-consent generation changes', async () => {
    const value = await fixture(); const agree = action(await deliver(), 'proposal.agree.v1')
    await db((client) => client.query('UPDATE discord_delivery_preferences SET generation=generation+1 WHERE member_id=$1', [value.guests[0]!.id]))
    await expect(receive(dm('generation-changed', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    await db(async (client) => { expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM proposal_responses WHERE proposal_id=$1', [value.proposalId])).rows).toEqual([{ count: '1' }]); const receipt = await client.query<{ readonly receipt: string }>('SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id('generation-changed')]); expect(receipt.rows[0]!.receipt).toContain('요청을 처리할 수 없습니다.') })
  })

  it('does not apply a delivered DM answer after its participation leaves', async () => {
    const value = await fixture(); const agree = action(await deliver(), 'proposal.agree.v1')
    await leaveEvent({ commandId: 'leave-before-dm', eventId: value.eventId }, { actorMemberId: value.guests[0]!.id })
    await expect(receive(dm('left-participation', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    await db(async (client) => expect((await client.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM proposal_responses WHERE proposal_id=$1', [value.proposalId])).rows).toEqual([{ count: '1' }]))
  })

  it('reopens coordination through a signed reject click', async () => {
    const value = await fixture(); const reject = action(await deliver(), 'proposal.reject.v1')
    await expect(receive(dm('reject', value.guests[0]!.subject, reject.actionKey, reject.messageId, reject.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    await db(async (client) => { expect((await client.query<{ readonly phase: string }>('SELECT phase FROM events WHERE id=$1', [value.eventId])).rows).toEqual([{ phase: 'availability' }]); expect((await client.query<{ readonly status: string }>('SELECT status FROM event_schedule_proposals WHERE id=$1', [value.proposalId])).rows).toEqual([{ status: 'rejected' }]) })
  })

  it('does not apply an old DM button to a replacement proposal', async () => {
    const value = await fixture(); const oldAgree = action(await deliver(), 'proposal.agree.v1')
    const guestParticipation = value.participants.find((entry) => entry.memberId === value.guests[0]!.id)!
    await answerProposal({ commandId: 'web-reject-for-replacement', eventId: value.eventId, proposalId: value.proposalId, participationId: guestParticipation.id, answer: 'reject' }, { actorMemberId: value.guests[0]!.id })
    const replacementRound = await db(async (client) => (await client.query<{ readonly id: string }>('SELECT current_round_id AS id FROM events WHERE id=$1', [value.eventId])).rows[0]!.id)
    await Promise.all(value.participants.map((entry) => submitAvailability({ commandId: `replacement-availability:${entry.memberId}`, eventId: value.eventId, roundId: replacementRound, participationId: entry.id, ranges: range }, { actorMemberId: entry.memberId })))
    const replacement = await proposeSchedule({ commandId: 'replacement-proposal', eventId: value.eventId, roundId: replacementRound, startAt: range[0]!.startAt }, { actorMemberId: value.host.id })
    if (!('proposalId' in replacement) || replacement.proposalId === value.proposalId) throw new Error('replacement proposal was not created')
    const before = await domainSnapshot()
    await expect(receive(dm('old-after-replacement', value.guests[0]!.subject, oldAgree.actionKey, oldAgree.messageId, oldAgree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    expect(await domainSnapshot()).toEqual(before)
  })

  it('does not mutate a cancelled proposal after a delayed DM click', async () => {
    const value = await fixture(); const agree = action(await deliver(), 'proposal.agree.v1')
    await cancelEvent({ commandId: 'cancel-before-dm', eventId: value.eventId }, { actorMemberId: value.host.id }); const before = await domainSnapshot()
    await expect(receive(dm('cancelled-old-dm', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    expect(await domainSnapshot()).toEqual(before)
  })

  it('finalizes once when a DM agree and a web agree race for the final two responses', async () => {
    const value = await fixture(3); const agree = action(await deliver(2), 'proposal.agree.v1', value.guests[0]!.id); const webParticipation = value.participants.find((entry) => entry.memberId === value.guests[1]!.id)!
    await receive(dm('web-dm-race', value.guests[0]!.subject, agree.actionKey, agree.messageId, agree.channelId))
    await Promise.allSettled([work(), answerProposal({ commandId: 'web-race-agree', eventId: value.eventId, proposalId: value.proposalId, participationId: webParticipation.id, answer: 'agree' }, { actorMemberId: value.guests[1]!.id })])
    await db(async (client) => { expect((await client.query<{ readonly phase: string; readonly finalCount: string }>(`SELECT e.phase,(SELECT count(*)::text FROM event_schedule_proposals WHERE event_id=e.id AND status='final') AS "finalCount" FROM events e WHERE e.id=$1`, [value.eventId])).rows).toEqual([{ phase: 'final', finalCount: '1' }]) })
  })

  it('treats an expired DM as status-only while a web reject remains available after the proposal deadline', async () => {
    const value = await fixture(); const reject = action(await deliver(), 'proposal.reject.v1')
    await db(async (client) => { await client.query("UPDATE discord_interaction_action_bindings SET expires_at=now()-interval '1 second' WHERE id=$1", [(await client.query<{ readonly id: string }>('SELECT id FROM discord_interaction_action_bindings WHERE action_key=$1', [reject.actionKey])).rows[0]!.id]); await client.query("UPDATE event_schedule_proposals SET deadline_at=now()-interval '1 second' WHERE id=$1", [value.proposalId]) })
    await expect(receive(dm('expired-status', value.guests[0]!.subject, reject.actionKey, reject.messageId, reject.channelId))).resolves.toMatchObject({ status: 200 }); await work()
    const participation = value.participants.find((entry) => entry.memberId === value.guests[0]!.id)!
    await expect(answerProposal({ commandId: 'late-web-reject', eventId: value.eventId, proposalId: value.proposalId, participationId: participation.id, answer: 'reject' }, { actorMemberId: value.guests[0]!.id })).resolves.toMatchObject({ phase: 'availability' })
  })

  it.each(['agree', 'reject'] as const)('uses the shortened deadline for a delivered DM %s button', async (answer) => {
    const value = await fixture()
    const button = action(await deliver(), `proposal.${answer}.v1`)
    // Advance only the proposal deadline. The original Discord card is still active.
    await db(client => client.query("UPDATE event_schedule_proposals SET deadline_at=now() - interval '1 second' WHERE id=$1", [value.proposalId]))
    const before = await domainSnapshot()
    const click = `shortened-${answer}`
    await receive(dm(click, value.guests[0]!.subject, button.actionKey, button.messageId, button.channelId))
    await work()
    expect(await domainSnapshot()).toEqual(before)
    const receipt = await db(async client => (await client.query<{ receipt: string }>(
      'SELECT receipt FROM discord_interaction_inbox WHERE interaction_id=$1', [id(click)],
    )).rows[0]!.receipt)
    expect(receipt).toContain('응답 기한이 지났습니다')
    expect(receipt).toContain(`/parties/${value.eventId}/proposals/${value.proposalId}`)
  })

  it('keeps sibling clicks coherent when agree and reject race before source retirement', async () => {
    const value = await fixture(3); const bindings = await deliver(2); const first = action(bindings, 'proposal.agree.v1', value.guests[0]!.id); const second = action(bindings, 'proposal.reject.v1', value.guests[0]!.id)
    await Promise.all([receive(dm('race-agree', value.guests[0]!.subject, first.actionKey, first.messageId, first.channelId)), receive(dm('race-reject', value.guests[0]!.subject, second.actionKey, second.messageId, second.channelId))]); await work()
    await db(async (client) => { const state = (await client.query<{ readonly phase: string; readonly finalCount: string; readonly oldResponses: string }>(`SELECT e.phase,(SELECT count(*)::text FROM event_schedule_proposals WHERE event_id=e.id AND status='final') AS "finalCount",(SELECT count(*)::text FROM proposal_responses WHERE proposal_id=$2) AS "oldResponses" FROM events e WHERE e.id=$1`, [value.eventId, value.proposalId])).rows[0]!; expect(state.phase).not.toBe('final'); expect(state.finalCount).toBe('0'); expect(Number(state.oldResponses)).toBeLessThanOrEqual(2) })
  })
})
