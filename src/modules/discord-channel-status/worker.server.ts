import { discordOutcome, transaction } from '../../observability/discord.server.js'
import { createHash, randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { freshSteamPrice, type SteamPrice } from '../games/store-price.js'
import { discordProviderBlocked, recordDiscordProviderFailure } from '../notifications/service.js'
import { createDiscordChannelStatusClient } from './client.server.js'
import { renderChannelStatus } from './render.js'
import type { DiscordChannelStatusClient, DiscordChannelStatusFailure, StatusSnapshot } from './types.js'

const leaseSeconds = 30
const retryMilliseconds = 15_000
const scanMilliseconds = 5_000
type Binding = { readonly id: string; readonly eventId: string; readonly guildId: string; readonly channelId: string; readonly publicOrigin: string; readonly settingsRevision: number; readonly messageId: string | null; readonly appliedFingerprint: string | null; readonly syncState: string; readonly leaseToken: string; readonly createStartedAt: Date | null; readonly createUnknownAt: Date | null; readonly attemptCount: number }
type Setting = { readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly channelId: string | null; readonly publicOrigin: string | null; readonly enabledAt: Date | null; readonly rateLimitedUntil: Date | null }

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
function fingerprint(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('hex') }
function nonce(): string { return createHash('sha256').update(randomUUID()).digest('base64url').slice(0, 25) }
function unknownFailure(value: DiscordChannelStatusFailure): boolean { return value.code === 'timeout' || value.code === 'network' || value.code === 'server' || value.code === 'malformed-response' }
async function setting(client: PoolClient, binding: Binding, lock = false): Promise<Setting | undefined> {
  const row = await client.query<Setting>(`SELECT s.enabled,s.revision,s.guild_id AS "guildId",s.channel_id AS "channelId",
    s.public_origin AS "publicOrigin",s.enabled_at AS "enabledAt",s.rate_limited_until AS "rateLimitedUntil"
    FROM events e JOIN guild_workspaces w ON w.id=e.workspace_id JOIN discord_channel_status_settings s ON s.id=w.id
    WHERE e.id=$1 AND w.guild_id=$2 AND w.channel_id=$3 ${lock ? 'FOR SHARE OF w,s' : ''}`, [binding.eventId, binding.guildId, binding.channelId])
  return row.rows[0]
}
async function discover(client: PoolClient): Promise<void> {
  await client.query(`INSERT INTO discord_channel_status_bindings AS b (event_id,guild_id,channel_id,public_origin,settings_revision)
    SELECT e.id,s.guild_id,s.channel_id,s.public_origin,s.revision FROM discord_channel_status_settings s
    JOIN guild_workspaces w ON w.id=s.id AND w.guild_id=s.guild_id AND w.channel_id=s.channel_id
    JOIN events e ON e.workspace_id=s.id JOIN availability_rounds r ON r.id=e.current_round_id
    WHERE s.enabled AND s.public_origin IS NOT NULL AND r.created_at >= s.enabled_at
    ORDER BY s.id,e.id FOR SHARE OF s
    ON CONFLICT (event_id) DO UPDATE SET settings_revision=EXCLUDED.settings_revision,channel_id=EXCLUDED.channel_id,
      public_origin=EXCLUDED.public_origin,sync_state='pending',error_code=NULL,next_attempt_at=now(),updated_at=now(),
      message_id=CASE WHEN b.channel_id=EXCLUDED.channel_id THEN b.message_id END,
      applied_fingerprint=CASE WHEN b.channel_id=EXCLUDED.channel_id THEN b.applied_fingerprint END,
      create_nonce=NULL,create_started_at=NULL,create_unknown_at=NULL,attempt_count=0
    WHERE b.sync_state='disabled' AND b.guild_id=EXCLUDED.guild_id`)
}
async function claim(client: PoolClient, limit: number): Promise<Binding[]> {
  return transaction(client, async () => {
    await discover(client)
    const result = await client.query<Binding>(`WITH candidates AS (
      SELECT id FROM discord_channel_status_bindings
      WHERE (sync_state IN ('pending','retry','succeeded') AND next_attempt_at <= now()) OR (sync_state='syncing' AND lease_expires_at <= now())
      ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT $1
    ) UPDATE discord_channel_status_bindings b SET sync_state='syncing',lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs => $2),updated_at=now()
      FROM candidates WHERE b.id=candidates.id
      RETURNING b.id,b.event_id AS "eventId",b.guild_id AS "guildId",b.channel_id AS "channelId",b.public_origin AS "publicOrigin",b.settings_revision AS "settingsRevision",b.message_id AS "messageId",b.applied_fingerprint AS "appliedFingerprint",b.sync_state AS "syncState",b.lease_token AS "leaseToken",b.create_started_at AS "createStartedAt",b.create_unknown_at AS "createUnknownAt",b.attempt_count AS "attemptCount"`, [limit, leaseSeconds])
    return result.rows
  })
}
async function snapshot(client: PoolClient, eventId: string, enabled: boolean): Promise<StatusSnapshot | undefined> {
  const event = await client.query<{ readonly eventId: string; readonly gameAppId: number; readonly gameName: string; readonly officialUrl: string | null; readonly price: SteamPrice | null; readonly priceCheckedAt: Date | null; readonly phase: StatusSnapshot['phase']; readonly recruitmentStatus: 'open' | 'closed'; readonly deadlineAt: Date | null; readonly roundId: string | null }>(`SELECT e.id AS "eventId",g.app_id AS "gameAppId",g.name AS "gameName",g.official_url AS "officialUrl",g.kr_price AS price,g.kr_price_checked_at AS "priceCheckedAt",e.phase,e.recruitment_status AS "recruitmentStatus",r.deadline_at AS "deadlineAt",e.current_round_id AS "roundId"
    FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id LEFT JOIN availability_rounds r ON r.id=e.current_round_id WHERE e.id=$1`, [eventId])
  const row = event.rows[0]; if (!row) return undefined
  const participants = await client.query<{ readonly discordId: string; readonly submitted: boolean }>(`SELECT m.discord_subject AS "discordId",(ar.submitted_at IS NOT NULL) AS submitted
    FROM event_participations p JOIN members m ON m.id=p.member_id LEFT JOIN availability_responses ar ON ar.participation_id=p.id AND ar.round_id=$2
    WHERE p.event_id=$1 AND p.left_at IS NULL ORDER BY p.joined_at,p.id`, [eventId, row.roundId])
  return { eventId: row.eventId, gameAppId: row.gameAppId, gameName: row.gameName, ...(row.officialUrl ? { officialUrl: row.officialUrl } : {}), price: freshSteamPrice(row.price, row.priceCheckedAt), phase: row.phase, recruitmentStatus: row.recruitmentStatus, deadlineAt: row.deadlineAt?.toISOString() ?? null, participants: participants.rows, enabled }
}
async function finish(client: PoolClient, binding: Binding, input: { readonly state: 'pending' | 'retry' | 'succeeded' | 'needs_attention' | 'disabled'; readonly errorCode?: string; readonly nextAttemptAt?: Date; readonly appliedFingerprint?: string; readonly messageId?: string | null; readonly clearMessageId?: boolean; readonly incrementAttempt?: boolean; readonly resetAttempts?: boolean }): Promise<void> {
  const completed = await client.query(`UPDATE discord_channel_status_bindings SET sync_state=$3,error_code=$4,next_attempt_at=COALESCE($5,next_attempt_at),applied_fingerprint=COALESCE($6,applied_fingerprint),message_id=CASE WHEN $7 THEN NULL ELSE COALESCE($8,message_id) END,attempt_count=CASE WHEN $9 THEN 0 WHEN $10 THEN attempt_count+1 ELSE attempt_count END,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
    WHERE id=$1 AND lease_token=$2 AND sync_state='syncing'`, [binding.id, binding.leaseToken, input.state, input.errorCode ?? null, input.nextAttemptAt ?? new Date(Date.now() + scanMilliseconds), input.appliedFingerprint ?? null, input.clearMessageId ?? false, input.messageId ?? null, input.resetAttempts ?? false, input.incrementAttempt ?? false])
  if (completed.rowCount === 1 && (input.state === 'needs_attention' || input.state === 'retry')) {
    discordOutcome(client, 'channel_card', input.state === 'needs_attention' ? 'attention' : 'retry', input.errorCode)
  }
}
async function failure(client: PoolClient, binding: Binding, value: DiscordChannelStatusFailure): Promise<void> {
  if (binding.messageId && unknownFailure(value)) {
    await client.query('UPDATE discord_channel_status_bindings SET applied_fingerprint=NULL WHERE id=$1 AND lease_token=$2', [binding.id, binding.leaseToken])
  }
  if (value.code === 'unauthorized' || (value.code === 'rate-limited' && value.global)) await recordDiscordProviderFailure(client, { code: value.code === 'unauthorized' ? 'unauthorized' : 'rate-limited', ...(value.global ? { global: true } : {}), ...(value.retryAfterSeconds ? { retryAfterSeconds: value.retryAfterSeconds } : {}) })
  // Rejected requests cannot have created a message, so their preflight marker is
  // safe to clear. Unknown outcomes take the separate non-retry path below.
  if (!binding.messageId) await client.query('UPDATE discord_channel_status_bindings SET create_started_at=NULL,create_nonce=NULL WHERE id=$1 AND lease_token=$2', [binding.id, binding.leaseToken])
  if (value.code === 'rate-limited') {
    const until = new Date(Date.now() + Math.max(1, value.retryAfterSeconds ?? 1) * 1000)
    if (!value.global) await client.query('UPDATE discord_channel_status_settings SET rate_limited_until=GREATEST(COALESCE(rate_limited_until,$1),$1),updated_at=now() WHERE id=(SELECT workspace_id FROM events WHERE id=$2)', [until, binding.eventId])
    await finish(client, binding, { state: binding.attemptCount >= 5 ? 'needs_attention' : 'retry', errorCode: binding.attemptCount >= 5 ? 'retry_limit' : value.code, nextAttemptAt: until, incrementAttempt: true }); return
  }
  if (value.code === 'not-found' && binding.messageId) { await finish(client, binding, { state: 'needs_attention', errorCode: 'remote_deleted', incrementAttempt: true }); return }
  if (value.code === 'unauthorized' || value.code === 'forbidden') { await finish(client, binding, { state: 'needs_attention', errorCode: value.code, incrementAttempt: true }); return }
  await finish(client, binding, { state: binding.attemptCount >= 5 ? 'needs_attention' : 'retry', errorCode: binding.attemptCount >= 5 ? 'retry_limit' : value.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds), incrementAttempt: true })
}
async function preflight(client: PoolClient, binding: Binding): Promise<Setting | undefined> {
  return transaction(client, async () => {
    const value = await setting(client, binding, true)
    const lease = await client.query('SELECT 1 FROM discord_channel_status_bindings WHERE id=$1 AND lease_token=$2 AND sync_state=\'syncing\' AND lease_expires_at > now() FOR UPDATE', [binding.id, binding.leaseToken])
    if (!lease.rowCount) return undefined
    // Transport requests have a bounded 5s timeout. Renew immediately before the
    // request so a second worker cannot apply an older snapshot while it is in flight.
    await client.query('UPDATE discord_channel_status_bindings SET lease_expires_at=now()+make_interval(secs => $3),updated_at=now() WHERE id=$1 AND lease_token=$2 AND sync_state=\'syncing\'', [binding.id, binding.leaseToken, leaseSeconds])
    if (!value || (value.enabled && (value.revision !== binding.settingsRevision || value.guildId !== binding.guildId || value.channelId !== binding.channelId || value.publicOrigin !== binding.publicOrigin))) return undefined
    return value
  })
}
async function currentSettingForBinding(client: PoolClient, binding: Binding): Promise<Setting | undefined> {
  const current = await setting(client, binding)
  if (!current) return undefined
  if (current.enabled && (current.revision !== binding.settingsRevision || current.guildId !== binding.guildId || current.channelId !== binding.channelId || current.publicOrigin !== binding.publicOrigin)) return undefined
  return current
}
async function runBinding(client: PoolClient, binding: Binding, discord: DiscordChannelStatusClient, signal?: AbortSignal): Promise<void> {
  const current = await currentSettingForBinding(client, binding)
  if (!current) { await finish(client, binding, { state: 'disabled', errorCode: 'configuration_changed' }); return }
  if (current.rateLimitedUntil && current.rateLimitedUntil > new Date()) { await finish(client, binding, { state: 'retry', errorCode: 'rate_limited', nextAttemptAt: current.rateLimitedUntil }); return }
  const blocked = await discordProviderBlocked(client)
  if (blocked) { await finish(client, binding, { state: 'retry', errorCode: blocked.code, nextAttemptAt: new Date(Date.now() + Math.max(1, blocked.retryAfterSeconds ?? 1) * 1000) }); return }
  const view = await snapshot(client, binding.eventId, current.enabled)
  if (!view) { await finish(client, binding, { state: 'disabled', errorCode: 'event_unavailable' }); return }
  const rendered = renderChannelStatus(view, { publicOrigin: binding.publicOrigin, notify: binding.messageId === null && current.enabled })
  if (!rendered.ok) { await finish(client, binding, { state: 'needs_attention', errorCode: rendered.code }); return }
  const desired = fingerprint({ ...rendered.message, allowed_mentions: { parse: [] } })
  if (binding.messageId && binding.appliedFingerprint === desired) { await finish(client, binding, { state: current.enabled ? 'succeeded' : 'disabled', appliedFingerprint: desired, resetAttempts: true }); return }
  if (!binding.messageId && !current.enabled) {
    if (binding.createUnknownAt || binding.createStartedAt) { await finish(client, binding, { state: 'needs_attention', errorCode: 'create_outcome_unknown' }); return }
    await finish(client, binding, { state: 'disabled', appliedFingerprint: desired }); return
  }
  // A committed preflight marker is the durable boundary. A crash/timeout afterwards
  // must never cause a blind duplicate POST.
  if (!binding.messageId && (binding.createUnknownAt || binding.createStartedAt)) { await finish(client, binding, { state: 'needs_attention', errorCode: 'create_outcome_unknown' }); return }
  if (!binding.messageId) {
    const createdNonce = nonce()
    const marked = await transaction(client, async () => {
      const locked = await client.query(`UPDATE discord_channel_status_bindings SET create_nonce=$3,create_started_at=now(),updated_at=now()
        WHERE id=$1 AND lease_token=$2 AND sync_state='syncing' AND create_started_at IS NULL RETURNING id`, [binding.id, binding.leaseToken, createdNonce])
      return locked.rowCount === 1
    })
    if (!marked) return
    const latest = await preflight(client, binding)
    if (!latest?.enabled) { await finish(client, binding, { state: 'disabled', errorCode: 'configuration_changed' }); return }
    const channel = await discord.getChannel({ channelId: binding.channelId, signal })
    if (!channel.ok) { await failure(client, binding, channel.failure); return }
    if (channel.channel.guildId !== binding.guildId || channel.channel.type !== 0) { await finish(client, binding, { state: 'needs_attention', errorCode: 'channel_scope_invalid' }); return }
    const afterChannel = await preflight(client, binding)
    if (!afterChannel?.enabled) { await finish(client, binding, { state: 'disabled', errorCode: 'configuration_changed' }); return }
    const created = await discord.create({ channelId: binding.channelId, message: rendered.message, nonce: createdNonce, signal })
    if (!created.ok) {
      if (unknownFailure(created.failure)) {
        const blocked = await client.query("UPDATE discord_channel_status_bindings SET create_unknown_at=now(),sync_state='needs_attention',error_code='create_outcome_unknown',attempt_count=attempt_count+1,lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2", [binding.id, binding.leaseToken])
        if (blocked.rowCount === 1) discordOutcome(client, 'channel_card', 'attention', 'create_outcome_unknown')
      } else await failure(client, binding, created.failure)
      return
    }
    await finish(client, binding, { state: 'succeeded', appliedFingerprint: desired, messageId: created.messageId, resetAttempts: true }); return
  }
  if (!await preflight(client, binding)) return
  const updated = await discord.edit({ channelId: binding.channelId, messageId: binding.messageId, message: rendered.message, signal })
  if (!updated.ok) {
    if (!current.enabled && updated.failure.code === 'not-found') { await finish(client, binding, { state: 'disabled', clearMessageId: true, resetAttempts: true }); return }
    await failure(client, binding, updated.failure); return
  }
  await finish(client, binding, { state: current.enabled ? 'succeeded' : 'disabled', appliedFingerprint: desired, messageId: updated.messageId, resetAttempts: true })
}
export async function runDiscordChannelStatusBatch(input: { readonly client?: PoolClient; readonly discord?: DiscordChannelStatusClient; readonly limit?: number; readonly signal?: AbortSignal } = {}): Promise<number> {
  if (input.client) {
    const discord = input.discord ?? createDiscordChannelStatusClient(); let total = 0
    for (let index = 0; index < (input.limit ?? 10) && !input.signal?.aborted; index += 1) {
      const binding = (await claim(input.client, 1))[0]
      if (!binding) break
      total += 1; await runBinding(input.client, binding, discord, input.signal)
    }
    return total
  }
  const instance = pool(); const client = await instance.connect()
  try { return await runDiscordChannelStatusBatch({ ...input, client }) } finally { client.release(); await instance.end() }
}
