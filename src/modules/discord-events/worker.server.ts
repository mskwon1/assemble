import { escapedDescription, takeText } from '../discord/text.js'
import { participantMentions } from '../discord/participant-mentions.js'
import { discordOutcome, transaction } from '../../observability/discord.server.js'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { discordProviderBlocked, recordDiscordProviderFailure } from '../notifications/service.js'
import { createDiscordScheduledEventClient, type DiscordScheduledEventClient, type DiscordScheduledEventFailure } from './client.server.js'
import { publicationConfiguration } from './config.server.js'

type ClaimedJob = {
  readonly workspaceId: number
  readonly workspaceGuildId: string | null
  readonly id: string
  readonly bindingId: string
  readonly revision: number
  readonly operation: 'create' | 'reconcile' | 'inspect' | 'restore' | 'cleanup' | 'adopt'
  readonly leaseToken: string
  readonly eventId: string
  readonly proposalId: string
  readonly guildId: string
  readonly marker: string
  readonly providerEventId: string | null
  readonly desiredState: 'scheduled' | 'absent'
  readonly desiredRevision: number
  readonly settingsRevision: number
  readonly remoteTargetId: string | null
  readonly attemptCount: number
  readonly requestedByMemberId: string | null
  readonly remoteOwnershipAcknowledgedAt: Date | null
  readonly duplicateRiskAcknowledgedAt: Date | null
  readonly desiredPayload: string
}

type DesiredPayload = { readonly gameName: string; readonly recruitmentDescription?: string; readonly participantSubjects?: readonly string[]; readonly startsAt: string; readonly endsAt: string; readonly location: string; readonly marker: string }
type CanonicalPayload = { readonly name: string; readonly description: string; readonly location: string }

const leaseSeconds = 60
const retryMilliseconds = 15_000

async function recordEventRateLimit(client: PoolClient, workspaceId: number, failure: DiscordScheduledEventFailure): Promise<Date | undefined> {
  const providerFailure = asProviderFailure(failure)
  if (providerFailure) await recordDiscordProviderFailure(client, providerFailure)
  if (failure.code !== 'rate-limited') return undefined
  if (failure.global) return new Date(Date.now() + Math.ceil((failure.retryAfterSeconds ?? 1) * 1000))
  const until = new Date(Date.now() + Math.ceil((failure.retryAfterSeconds ?? 1) * 1000))
  await client.query('UPDATE discord_event_publication_settings SET rate_limited_until=GREATEST(COALESCE(rate_limited_until,$1),$1),updated_at=now() WHERE id=$2', [until, workspaceId])
  return until
}

function isUnknownFailure(failure: DiscordScheduledEventFailure): boolean {
  return failure.code === 'timeout' || failure.code === 'network' || failure.code === 'server' || failure.code === 'malformed-response'
}

function asProviderFailure(failure: DiscordScheduledEventFailure): { readonly code: 'unauthorized' | 'rate-limited'; readonly global?: boolean; readonly retryAfterSeconds?: number } | undefined {
  if (failure.code === 'unauthorized') return { code: 'unauthorized' }
  if (failure.code === 'rate-limited' && failure.global) return { code: 'rate-limited', global: true, ...(failure.retryAfterSeconds ? { retryAfterSeconds: failure.retryAfterSeconds } : {}) }
  return undefined
}

function parsePayload(value: string): DesiredPayload | undefined {
  try {
    const payload = JSON.parse(value) as Partial<DesiredPayload>
    if (typeof payload.gameName !== 'string' || typeof payload.startsAt !== 'string' || typeof payload.endsAt !== 'string' || typeof payload.location !== 'string' || typeof payload.marker !== 'string') return undefined
    if (payload.recruitmentDescription !== undefined && typeof payload.recruitmentDescription !== 'string') return undefined
    if (payload.participantSubjects !== undefined && (!Array.isArray(payload.participantSubjects) || !payload.participantSubjects.every(id => typeof id === 'string'))) return undefined
    return payload as DesiredPayload
  } catch { return undefined }
}

function safeText(value: string): string {
  return value.replaceAll('@', '@\u200b').replace(/[\r\n]+/g, ' ').trim()
}

function canonicalPayload(payload: DesiredPayload): CanonicalPayload | undefined {
  const marker = `[assemble:${payload.marker}]`
  const fullLocation = payload.location.trim()
  if (!fullLocation || marker.length > 1000) return undefined
  const location = fullLocation.length <= 100 ? fullLocation : '약속 링크는 설명을 확인하십시오.'
  const name = safeText(payload.gameName).slice(0, 100) || 'Steam 게임'
  const linkAndMarker = `\n${fullLocation}\n\n${marker}`
  const rosterLabel = '\n\n확정 참가자 · '
  const mentions = participantMentions(payload.participantSubjects ?? [], 1000 - linkAndMarker.length - rosterLabel.length)
  const suffix = (mentions ? rosterLabel + mentions : '') + linkAndMarker
  if (suffix.length > 1000) return undefined
  const note = payload.recruitmentDescription?.trim()
  const budget = 1000 - suffix.length
  const body = note
    ? takeText(escapedDescription(note.replaceAll('@', '@\u200b').replaceAll('<#', '<\u200b#')), budget)
    : safeText(payload.gameName).slice(0, budget)
  const description = body + suffix
  return { name, description, location }
}

function observedStatus(status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELED'): string {
  return status === 'CANCELED' ? 'cancelled' : status.toLowerCase()
}

function statusForCleanup(status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELED'): 'COMPLETED' | 'CANCELED' | undefined {
  if (status === 'SCHEDULED') return 'CANCELED'
  if (status === 'ACTIVE') return 'COMPLETED'
  return undefined
}

function matchesDesiredEvent(event: { readonly name: string; readonly description: string | undefined; readonly scheduledStartAt: string; readonly scheduledEndAt: string; readonly location: string }, canonical: CanonicalPayload, payload: DesiredPayload): boolean {
  return event.name === canonical.name
    && event.description === canonical.description
    && Date.parse(event.scheduledStartAt) === Date.parse(payload.startsAt)
    && Date.parse(event.scheduledEndAt) === Date.parse(payload.endsAt)
    && event.location === canonical.location
}

// A real create receipt can arrive after cancellation. Keep the placeholder until every
// identified remote has finished cleanup and no create still has an unknown outcome.
const unknownCreateAttempt = `a.operation='create' AND (a.outcome IS NULL
  OR a.outcome IN ('network','timeout','server','malformed-response')
  OR (a.outcome='created' AND a.candidate_provider_event_id IS NULL))`

const readyBlockedCleanup = `j.state='blocked' AND j.operation='cleanup' AND j.operation_key='cleanup:unknown' AND j.attempt_count < 6
  AND EXISTS (SELECT 1 FROM discord_event_bindings b WHERE b.id=j.binding_id AND b.desired_state='absent')
  AND NOT EXISTS (SELECT 1 FROM discord_event_sync_attempts a WHERE a.binding_id=j.binding_id AND ${unknownCreateAttempt})
  AND NOT EXISTS (SELECT 1 FROM discord_event_sync_jobs target WHERE target.binding_id=j.binding_id
    AND target.operation='cleanup' AND target.remote_target_id IS NOT NULL AND target.state IN ('pending','retry','leased','blocked'))`

async function candidates(client: PoolClient, limit: number): Promise<readonly string[]> {
  // Follow-up jobs created by a handler belong to the next poll.
  const result = await client.query<{ readonly id: string }>(`SELECT j.id FROM discord_event_sync_jobs j
    WHERE (state IN ('pending','retry') AND next_attempt_at <= now())
      OR (state='leased' AND lease_expires_at <= now())
      OR (${readyBlockedCleanup})
      OR (j.state='blocked' AND j.operation='create' AND EXISTS (
        SELECT 1 FROM discord_event_bindings current WHERE current.id=j.binding_id
          AND current.desired_state='scheduled' AND current.desired_revision=j.revision AND current.error_code='predecessor_cleanup_pending' AND j.attempt_count < 6
          AND NOT EXISTS (SELECT 1 FROM discord_event_bindings previous JOIN discord_event_sync_jobs cleanup ON cleanup.binding_id=previous.id
            WHERE previous.event_id=current.event_id AND previous.id<>current.id AND previous.desired_state='absent'
              AND cleanup.operation='cleanup' AND cleanup.state IN ('pending','leased','retry','blocked'))))
    ORDER BY next_attempt_at FOR UPDATE OF j SKIP LOCKED LIMIT $1`, [limit])
  return result.rows.map((row) => row.id)
}

async function claim(client: PoolClient, id: string): Promise<ClaimedJob | undefined> {
  return transaction(client, async () => {
    const rows = await client.query<ClaimedJob>(`WITH candidates AS (
      SELECT j.id FROM discord_event_sync_jobs j
      WHERE j.id=$1 AND ((j.state IN ('pending','retry') AND j.next_attempt_at <= now())
        OR (j.state='leased' AND j.lease_expires_at <= now()) OR (${readyBlockedCleanup}) OR (j.state='blocked' AND j.operation='create' AND EXISTS (SELECT 1 FROM discord_event_bindings b WHERE b.id=j.binding_id AND b.desired_state='scheduled' AND b.desired_revision=j.revision AND b.error_code='predecessor_cleanup_pending')))
      FOR UPDATE SKIP LOCKED
    ) UPDATE discord_event_sync_jobs j SET state='leased',lease_token=gen_random_uuid(),lease_expires_at=now()+make_interval(secs => $2),updated_at=now()
      FROM candidates c, discord_event_bindings b JOIN events e ON e.id=b.event_id JOIN guild_workspaces w ON w.id=e.workspace_id
      WHERE j.id=c.id AND b.id=j.binding_id
      RETURNING w.guild_id AS "workspaceGuildId",w.id AS "workspaceId",j.id,j.binding_id AS "bindingId",j.revision,j.operation,j.lease_token AS "leaseToken",j.remote_target_id AS "remoteTargetId",j.attempt_count AS "attemptCount",j.requested_by_member_id AS "requestedByMemberId",j.remote_ownership_acknowledged_at AS "remoteOwnershipAcknowledgedAt",j.duplicate_risk_acknowledged_at AS "duplicateRiskAcknowledgedAt",b.event_id AS "eventId",b.proposal_id AS "proposalId",b.guild_id AS "guildId",b.settings_revision AS "settingsRevision",b.marker,b.provider_event_id AS "providerEventId",b.desired_state AS "desiredState",b.desired_revision AS "desiredRevision",b.desired_payload AS "desiredPayload"`, [id, leaseSeconds])
    return rows.rows[0]
  })
}

async function finish(client: PoolClient, job: ClaimedJob, input: { readonly state: 'retry' | 'blocked' | 'succeeded' | 'obsolete'; readonly errorCode?: string; readonly nextAttemptAt?: Date }): Promise<void> {
  const completed = await client.query(`UPDATE discord_event_sync_jobs SET state=$3,lease_token=NULL,lease_expires_at=NULL,next_attempt_at=COALESCE($4,next_attempt_at),updated_at=now()
    WHERE id=$1 AND lease_token=$2 AND state='leased'`, [job.id, job.leaseToken, input.state, input.nextAttemptAt ?? null])
  if (completed.rowCount === 1 && input.errorCode) await client.query('UPDATE discord_event_bindings SET sync_state=$2,error_code=$3,updated_at=now() WHERE id=$1', [job.bindingId, input.state === 'blocked' ? 'needs_attention' : 'failed', input.errorCode])
  if (completed.rowCount === 1 && (input.state === 'blocked' || input.state === 'retry')) {
    discordOutcome(client, 'scheduled_event', input.state === 'blocked' ? 'attention' : 'retry', input.errorCode)
  }
}

async function attempt(client: PoolClient, job: ClaimedJob): Promise<string> {
  const lease = await client.query(`UPDATE discord_event_sync_jobs SET attempt_count=attempt_count+1,updated_at=now()
    WHERE id=$1 AND lease_token=$2 AND state='leased' AND lease_expires_at > now()`, [job.id, job.leaseToken])
  if (lease.rowCount !== 1) throw new Error('Discord event job lease is no longer current.')
  const acknowledgement = job.operation === 'adopt' ? job.remoteOwnershipAcknowledgedAt : job.operation === 'create' ? job.duplicateRiskAcknowledgedAt : null
  const result = await client.query<{ readonly attemptId: string }>(`INSERT INTO discord_event_sync_attempts (job_id,binding_id,revision,operation,request_target_id,request_marker,operator_action,operator_acknowledgement)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING attempt_id AS "attemptId"`, [job.id, job.bindingId, job.revision, job.operation, job.remoteTargetId ?? job.providerEventId, job.marker, job.requestedByMemberId ? job.operation : null, acknowledgement ? 'acknowledged' : null])
  return result.rows[0]!.attemptId
}

async function recordAttempt(client: PoolClient, attemptId: string, input: { readonly outcome: string; readonly candidateProviderEventId?: string }): Promise<void> {
  await client.query('UPDATE discord_event_sync_attempts SET outcome=$2,observed_at=now(),candidate_provider_event_id=$3 WHERE attempt_id=$1', [attemptId, input.outcome, input.candidateProviderEventId ?? null])
}

async function lockCurrentBindingForReceipt(client: PoolClient, job: ClaimedJob): Promise<boolean> {
  await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [job.eventId])
  await client.query('SELECT id FROM discord_event_publication_settings WHERE id=$1 FOR SHARE', [job.workspaceId])
  await client.query('SELECT id FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
  const current = await client.query('SELECT id FROM discord_event_sync_jobs WHERE id=$1 AND lease_token=$2 AND state=\'leased\' FOR UPDATE', [job.id, job.leaseToken])
  if (!current.rowCount) return false
  return true
}

async function queueReconcile(client: PoolClient, job: ClaimedJob, attemptId: string): Promise<void> {
  await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key)
    VALUES ($1,$2,'reconcile',$3) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, job.desiredRevision, `reconcile:${attemptId}`])
  await finish(client, job, { state: 'obsolete' })
}

async function applyCreateResult(client: PoolClient, job: ClaimedJob, attemptId: string, result: Awaited<ReturnType<DiscordScheduledEventClient['createExternal']>>): Promise<void> {
  await transaction(client, () => recordAttempt(client, attemptId, result.ok
    ? { outcome: 'created', candidateProviderEventId: result.event.id }
    : { outcome: result.failure.code }))
  await transaction(client, async () => {
    if (!result.ok && isUnknownFailure(result.failure)) { await queueReconcile(client, job, attemptId); return }
    if (!result.ok) {
      const localRateLimit = await recordEventRateLimit(client, job.workspaceId, result.failure)
      if (localRateLimit) {
        const until = localRateLimit
        await finish(client, job, { state: 'retry', errorCode: result.failure.code, nextAttemptAt: until })
      } else await finish(client, job, { state: result.failure.code === 'invalid-request' ? 'blocked' : 'retry', errorCode: result.failure.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds) })
      return
    }
    await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [job.eventId])
    await client.query('SELECT id FROM discord_event_publication_settings WHERE id=$1 FOR SHARE', [job.workspaceId])
    const current = await client.query<{ readonly desiredState: 'scheduled' | 'absent'; readonly desiredRevision: number }>('SELECT desired_state AS "desiredState",desired_revision AS "desiredRevision" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    const binding = current.rows[0]
    if (!binding || binding.desiredState !== 'scheduled' || binding.desiredRevision !== job.desiredRevision) {
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
        VALUES ($1,$2,'cleanup',$3,$4) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, binding?.desiredRevision ?? job.desiredRevision, `cleanup:${result.event.id}`, result.event.id])
      await finish(client, job, { state: 'obsolete' })
      return
    }
    const existingId = await client.query<{ readonly providerEventId: string | null }>('SELECT provider_event_id AS "providerEventId" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    if (existingId.rows[0]?.providerEventId === result.event.id) { await finish(client, job, { state: 'succeeded' }); return }
    const updated = await client.query(`UPDATE discord_event_bindings SET provider_event_id=$2,bot_user_id=$3,observed_state='scheduled',sync_state='succeeded',error_code=NULL,updated_at=now()
      WHERE id=$1 AND provider_event_id IS NULL`, [job.bindingId, result.event.id, result.event.creatorId])
    if (updated.rowCount !== 1) {
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
        VALUES ($1,$2,'cleanup',$3,$4) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, binding?.desiredRevision ?? job.desiredRevision, `cleanup:${result.event.id}`, result.event.id])
      await finish(client, job, { state: 'obsolete' })
      return
    }
    await finish(client, job, { state: 'succeeded' })
  })
}

async function runCreate(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, signal?: AbortSignal): Promise<void> {
  const payload = parsePayload(job.desiredPayload)
  const canonical = payload && canonicalPayload(payload)
  if (!payload || !canonical || payload.marker !== job.marker || new Date(payload.startsAt) <= new Date()) { await finish(client, job, { state: 'blocked', errorCode: 'invalid_or_past_payload' }); return }
  const attemptId = await transaction(client, async () => {
    const event = await client.query<{ readonly proposalId: string | null; readonly phase: string }>('SELECT current_proposal_id AS "proposalId",phase FROM events WHERE id=$1 FOR UPDATE', [job.eventId])
    const setting = await client.query<{ readonly enabled: boolean; readonly revision: number; readonly guildId: string | null }>('SELECT enabled,revision,guild_id AS "guildId" FROM discord_event_publication_settings WHERE id=$1 FOR SHARE', [job.workspaceId])
    const binding = await client.query<{ readonly desiredState: string; readonly desiredRevision: number }>('SELECT desired_state AS "desiredState",desired_revision AS "desiredRevision" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    const lease = await client.query('SELECT id FROM discord_event_sync_jobs WHERE id=$1 AND lease_token=$2 AND state=\'leased\' AND lease_expires_at > now() FOR UPDATE', [job.id, job.leaseToken])
    const unresolved = await client.query("SELECT 1 FROM discord_event_sync_attempts WHERE binding_id=$1 AND operation='create' AND operator_released_at IS NULL AND (outcome IS NULL OR outcome IN ('network','timeout','server','malformed-response')) LIMIT 1 FOR UPDATE", [job.bindingId])
    const predecessor = await client.query(`SELECT 1 FROM discord_event_bindings b JOIN discord_event_sync_jobs j ON j.binding_id=b.id
      WHERE b.event_id=$1 AND b.id<>$2 AND b.desired_state='absent' AND j.operation='cleanup' AND j.state IN ('pending','leased','retry','blocked') LIMIT 1 FOR UPDATE`, [job.eventId, job.bindingId])
    if (!event.rowCount || event.rows[0]!.phase !== 'final' || event.rows[0]!.proposalId !== job.proposalId || !setting.rows[0]?.enabled || setting.rows[0]!.revision !== job.settingsRevision || setting.rows[0]!.guildId !== job.guildId || !binding.rows[0] || binding.rows[0]!.desiredState !== 'scheduled' || binding.rows[0]!.desiredRevision !== job.desiredRevision || !lease.rowCount) { await finish(client, job, { state: 'obsolete', errorCode: 'configuration_changed' }); return undefined }
    if (unresolved.rowCount || predecessor.rowCount) {
      if (unresolved.rowCount) await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key)
        VALUES ($1,$2,'reconcile',$3) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, job.desiredRevision, `reconcile:unresolved:${job.desiredRevision}`])
      await finish(client, job, { state: 'blocked', errorCode: unresolved.rowCount ? 'unresolved_create' : 'predecessor_cleanup_pending' })
      return undefined
    }
    return attempt(client, job)
  })
  if (!attemptId) return
  const result = await discord.createExternal({ guildId: job.guildId, name: canonical.name, description: canonical.description, scheduledStartAt: payload.startsAt, scheduledEndAt: payload.endsAt, location: canonical.location, signal })
  await applyCreateResult(client, job, attemptId, result)
}

async function runCleanup(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, signal?: AbortSignal): Promise<void> {
  const eventId = job.remoteTargetId ?? job.providerEventId
  if (!eventId) {
    await transaction(client, async () => {
      if (!await lockCurrentBindingForReceipt(client, job)) return
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
        SELECT DISTINCT a.binding_id,$2::integer,'cleanup','cleanup:' || a.candidate_provider_event_id,a.candidate_provider_event_id
        FROM discord_event_sync_attempts a WHERE a.binding_id=$1 AND a.operation='create' AND a.outcome='created'
          AND a.candidate_provider_event_id IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM discord_event_sync_jobs target WHERE target.binding_id=a.binding_id AND target.operation='cleanup'
              AND target.remote_target_id=a.candidate_provider_event_id AND target.state<>'obsolete')
        ON CONFLICT (binding_id,revision,operation_key) DO UPDATE SET state='pending',next_attempt_at=now(),updated_at=now()
          WHERE discord_event_sync_jobs.state='obsolete'`, [job.bindingId, job.desiredRevision])
      const possible = await client.query(`SELECT 1 FROM discord_event_sync_attempts a WHERE a.binding_id=$1 AND ${unknownCreateAttempt}
        UNION ALL SELECT 1 FROM discord_event_sync_jobs target WHERE target.binding_id=$1 AND target.operation='cleanup'
          AND target.remote_target_id IS NOT NULL AND target.state IN ('pending','retry','leased','blocked') LIMIT 1`, [job.bindingId])
      if (possible.rowCount) { await finish(client, job, { state: 'blocked', errorCode: 'unknown_remote_event' }); return }
      await client.query("UPDATE discord_event_bindings SET observed_state='deleted',sync_state='succeeded',error_code=NULL,updated_at=now() WHERE id=$1 AND desired_state='absent' AND provider_event_id IS NULL", [job.bindingId])
      await finish(client, job, { state: 'succeeded' })
    })
    return
  }
  const attemptId = await transaction(client, () => attempt(client, job))
  const remote = await discord.get({ guildId: job.guildId, eventId, signal })
  if (!remote.ok && remote.failure.code === 'not-found') {
    await transaction(client, async () => { await recordAttempt(client, attemptId, { outcome: 'deleted' }); if (!await lockCurrentBindingForReceipt(client, job)) return; await client.query("UPDATE discord_event_bindings SET observed_state='deleted',sync_state='succeeded',error_code=NULL,updated_at=now() WHERE id=$1 AND provider_event_id=$2", [job.bindingId, eventId]); await finish(client, job, { state: 'succeeded' }) })
    return
  }
  if (!remote.ok) {
    await transaction(client, async () => {
      await recordAttempt(client, attemptId, { outcome: remote.failure.code })
      const localRateLimit = await recordEventRateLimit(client, job.workspaceId, remote.failure)
      if (localRateLimit) {
        const until = localRateLimit
        await finish(client, job, { state: 'retry', errorCode: remote.failure.code, nextAttemptAt: until })
      } else await finish(client, job, { state: 'retry', errorCode: remote.failure.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds) })
    })
    return
  }
  const settings = await client.query<{ readonly botUserId: string | null }>('SELECT verified_bot_user_id AS "botUserId" FROM discord_event_publication_settings WHERE id=$1', [job.workspaceId])
  if (!settings.rows[0]?.botUserId || remote.event.creatorId !== settings.rows[0].botUserId) { await transaction(client, async () => { await recordAttempt(client, attemptId, { outcome: 'ownership_mismatch' }); await finish(client, job, { state: 'blocked', errorCode: 'ownership_mismatch' }) }); return }
  const status = statusForCleanup(remote.event.status)
  if (!status) { await transaction(client, async () => { await recordAttempt(client, attemptId, { outcome: 'already_terminal' }); if (!await lockCurrentBindingForReceipt(client, job)) return; await client.query('UPDATE discord_event_bindings SET observed_state=$2,sync_state=\'succeeded\',error_code=NULL,updated_at=now() WHERE id=$1 AND provider_event_id=$3', [job.bindingId, observedStatus(remote.event.status), eventId]); await finish(client, job, { state: 'succeeded' }) }); return }
  const rate = await client.query<{ readonly until: Date | null }>('SELECT rate_limited_until AS "until" FROM discord_event_publication_settings WHERE id=$1', [job.workspaceId])
  if (rate.rows[0]?.until && rate.rows[0]!.until > new Date()) { await transaction(client, async () => { await recordAttempt(client, attemptId, { outcome: 'rate_limited' }); await finish(client, job, { state: 'retry', errorCode: 'rate_limited', nextAttemptAt: rate.rows[0]!.until! }) }); return }
  const result = await discord.updateStatus({ guildId: job.guildId, eventId, status, signal })
  await transaction(client, async () => {
    await recordAttempt(client, attemptId, { outcome: result.ok ? 'cleaned' : result.failure.code, ...(result.ok ? { candidateProviderEventId: result.event.id } : {}) })
    if (result.ok || (!result.ok && result.failure.code === 'not-found')) { if (!await lockCurrentBindingForReceipt(client, job)) return; await client.query('UPDATE discord_event_bindings SET observed_state=$2,sync_state=\'succeeded\',error_code=NULL,updated_at=now() WHERE id=$1 AND provider_event_id=$3', [job.bindingId, result.ok ? observedStatus(result.event.status) : 'deleted', eventId]); await finish(client, job, { state: 'succeeded' }) }
    else { const localRateLimit = await recordEventRateLimit(client, job.workspaceId, result.failure); await finish(client, job, { state: 'retry', errorCode: result.failure.code, nextAttemptAt: localRateLimit ?? new Date(Date.now() + retryMilliseconds) }) }
  })
}

async function runReconcile(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, botUserId: string, signal?: AbortSignal): Promise<void> {
  const payload = parsePayload(job.desiredPayload)
  const canonical = payload && canonicalPayload(payload)
  if (!payload || !canonical) { await finish(client, job, { state: 'blocked', errorCode: 'invalid_payload' }); return }
  const attemptId = await transaction(client, () => attempt(client, job))
  const listed = await discord.list({ guildId: job.guildId, signal })
  await transaction(client, async () => {
    if (!listed.ok) {
      await recordAttempt(client, attemptId, { outcome: listed.failure.code })
      if (isUnknownFailure(listed.failure)) await finish(client, job, { state: 'retry', errorCode: listed.failure.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds) })
      else { const localRateLimit = await recordEventRateLimit(client, job.workspaceId, listed.failure); await finish(client, job, { state: localRateLimit ? 'retry' : 'blocked', errorCode: listed.failure.code, nextAttemptAt: localRateLimit }) }
      return
    }
    const matches = listed.events.filter((event) => event.creatorId === botUserId && matchesDesiredEvent(event, canonical, payload))
    if (matches.length !== 1) {
      await recordAttempt(client, attemptId, { outcome: matches.length === 0 ? 'marker_not_found' : 'multiple_marker_matches' })
      await finish(client, job, { state: 'blocked', errorCode: matches.length === 0 ? 'marker_not_found' : 'multiple_marker_matches' })
      return
    }
    const remote = matches[0]!
    await recordAttempt(client, attemptId, { outcome: 'reconciled', candidateProviderEventId: remote.id })
    if (!await lockCurrentBindingForReceipt(client, job)) return
    const binding = await client.query<{ readonly desiredState: 'scheduled' | 'absent'; readonly desiredRevision: number }>('SELECT desired_state AS "desiredState",desired_revision AS "desiredRevision" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    const current = binding.rows[0]
    if (!current) { await finish(client, job, { state: 'obsolete' }); return }
    const existing = await client.query<{ readonly providerEventId: string | null }>('SELECT provider_event_id AS "providerEventId" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    const primary = existing.rows[0]?.providerEventId
    if (current.desiredState === 'absent' || (primary && primary !== remote.id)) {
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
      VALUES ($1,$2,'cleanup',$3,$4) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, current.desiredRevision, `cleanup:${remote.id}`, remote.id])
      await finish(client, job, { state: 'succeeded' })
      return
    }
    await client.query("UPDATE discord_event_bindings SET provider_event_id=$2,bot_user_id=$3,observed_state=$4,sync_state='succeeded',error_code=NULL,updated_at=now() WHERE id=$1 AND (provider_event_id IS NULL OR provider_event_id=$2)", [job.bindingId, remote.id, botUserId, observedStatus(remote.status)])
    await finish(client, job, { state: 'succeeded' })
  })
}

async function runInspect(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, botUserId: string, signal?: AbortSignal): Promise<void> {
  const eventId = job.remoteTargetId ?? job.providerEventId
  if (!eventId) { await finish(client, job, { state: 'blocked', errorCode: 'unknown_remote_event' }); return }
  const payload = parsePayload(job.desiredPayload)
  const canonical = payload && canonicalPayload(payload)
  if (!payload || !canonical) { await finish(client, job, { state: 'blocked', errorCode: 'invalid_payload' }); return }
  const attemptId = await transaction(client, () => attempt(client, job))
  const result = await discord.get({ guildId: job.guildId, eventId, signal })
  const ownership = result.ok && result.event.creatorId === botUserId
  const matching = result.ok && ownership && matchesDesiredEvent(result.event, canonical, payload)
  await transaction(client, () => recordAttempt(client, attemptId, !result.ok
    ? { outcome: result.failure.code }
    : { outcome: matching ? 'inspected' : ownership ? 'mismatch' : 'ownership_mismatch', candidateProviderEventId: result.event.id }))
  await transaction(client, async () => {
    if (!result.ok) {
      if (result.failure.code === 'not-found') {
        if (!await lockCurrentBindingForReceipt(client, job)) return
        const receipt = await client.query("UPDATE discord_event_bindings SET observed_state='deleted',sync_state='needs_attention',error_code='remote_deleted',updated_at=now() WHERE id=$1", [job.bindingId])
        if (receipt.rowCount === 1) discordOutcome(client, 'scheduled_event', 'attention', 'remote_deleted')
        await finish(client, job, { state: 'succeeded' })
      } else if (isUnknownFailure(result.failure)) await finish(client, job, { state: 'retry', errorCode: result.failure.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds) })
      else { const localRateLimit = await recordEventRateLimit(client, job.workspaceId, result.failure); await finish(client, job, { state: localRateLimit ? 'retry' : 'blocked', errorCode: result.failure.code, nextAttemptAt: localRateLimit }) }
      return
    }
    if (!await lockCurrentBindingForReceipt(client, job)) return
    const mismatch = ownership ? 'remote_mismatch' : 'ownership_mismatch'
    const receipt = await client.query("UPDATE discord_event_bindings SET observed_state=$2,sync_state=$3,error_code=$4,updated_at=now() WHERE id=$1", [job.bindingId, matching ? observedStatus(result.event.status) : 'mismatch', matching ? 'succeeded' : 'needs_attention', matching ? null : mismatch])
    if (!matching && receipt.rowCount === 1) discordOutcome(client, 'scheduled_event', 'attention', mismatch)
    await finish(client, job, { state: 'succeeded' })
  })
}

async function runRestore(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, botUserId: string, signal?: AbortSignal): Promise<void> {
  const eventId = job.remoteTargetId ?? job.providerEventId
  const payload = parsePayload(job.desiredPayload)
  const canonical = payload && canonicalPayload(payload)
  if (!eventId || !payload || !canonical || new Date(payload.startsAt) <= new Date()) { await finish(client, job, { state: 'blocked', errorCode: 'restore_not_available' }); return }
  const prepareRestore = async (createAttempt: boolean): Promise<string | true | undefined> => transaction(client, async () => {
    const event = await client.query<{ readonly proposalId: string | null; readonly phase: string }>('SELECT current_proposal_id AS "proposalId",phase FROM events WHERE id=$1 FOR UPDATE', [job.eventId])
    const settings = await client.query<{ readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly publicOrigin: string | null }>('SELECT enabled,revision,guild_id AS "guildId",public_origin AS "publicOrigin" FROM discord_event_publication_settings WHERE id=$1 FOR SHARE', [job.workspaceId])
    const binding = await client.query<{ readonly desiredState: string; readonly desiredRevision: number; readonly providerEventId: string | null }>('SELECT desired_state AS "desiredState",desired_revision AS "desiredRevision",provider_event_id AS "providerEventId" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    const live = await client.query('SELECT id FROM discord_event_sync_jobs WHERE id=$1 AND lease_token=$2 AND state=\'leased\' AND lease_expires_at > now() FOR UPDATE', [job.id, job.leaseToken])
    let configuration: ReturnType<typeof publicationConfiguration>
    try { configuration = publicationConfiguration(job.workspaceGuildId) } catch { configuration = undefined }
    const current = event.rows[0]
    const setting = settings.rows[0]
    const currentBinding = binding.rows[0]
    if (!current || current.phase !== 'final' || current.proposalId !== job.proposalId || !setting?.enabled || setting.revision !== job.settingsRevision || setting.guildId !== job.guildId || !configuration || configuration.guildId !== setting.guildId || configuration.publicOrigin !== setting.publicOrigin || !currentBinding || currentBinding.desiredState !== 'scheduled' || currentBinding.desiredRevision !== job.desiredRevision || currentBinding.providerEventId !== eventId || !live.rowCount) return undefined
    return createAttempt ? attempt(client, job) : true
  })
  const prepared = await prepareRestore(true)
  if (!prepared || prepared === true) { await finish(client, job, { state: 'obsolete', errorCode: 'restore_stale' }); return }
  const attemptId = prepared
  const current = await discord.get({ guildId: job.guildId, eventId, signal })
  if (!current.ok || current.event.creatorId !== botUserId || current.event.status !== 'SCHEDULED') {
    await transaction(client, async () => { await recordAttempt(client, attemptId, { outcome: !current.ok ? current.failure.code : 'restore_not_available' }); const localRateLimit = !current.ok ? await recordEventRateLimit(client, job.workspaceId, current.failure) : undefined; await finish(client, job, { state: localRateLimit || (!current.ok && isUnknownFailure(current.failure)) ? 'retry' : 'blocked', errorCode: !current.ok ? current.failure.code : 'restore_not_available', nextAttemptAt: localRateLimit ?? (!current.ok && isUnknownFailure(current.failure) ? new Date(Date.now() + retryMilliseconds) : undefined) }) })
    return
  }
  if (!await prepareRestore(false)) return
  const restored = await discord.restoreExternal({ guildId: job.guildId, eventId, name: canonical.name, description: canonical.description, scheduledStartAt: payload.startsAt, scheduledEndAt: payload.endsAt, location: canonical.location, signal })
  await transaction(client, () => recordAttempt(client, attemptId, { outcome: restored.ok ? 'restored' : restored.failure.code, ...(restored.ok ? { candidateProviderEventId: restored.event.id } : {}) }))
  await transaction(client, async () => {
    if (!await lockCurrentBindingForReceipt(client, job)) return
    if (restored.ok) { await client.query("UPDATE discord_event_bindings SET observed_state='scheduled',sync_state='succeeded',error_code=NULL,updated_at=now() WHERE id=$1", [job.bindingId]); await finish(client, job, { state: 'succeeded' }) }
    else if (isUnknownFailure(restored.failure)) await queueReconcile(client, job, attemptId)
    else { const localRateLimit = await recordEventRateLimit(client, job.workspaceId, restored.failure); await finish(client, job, { state: localRateLimit ? 'retry' : 'blocked', errorCode: restored.failure.code, nextAttemptAt: localRateLimit }) }
  })
}

async function runAdopt(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, botUserId: string, signal?: AbortSignal): Promise<void> {
  const eventId = job.remoteTargetId
  const payload = parsePayload(job.desiredPayload)
  const canonical = payload && canonicalPayload(payload)
  if (!eventId || !payload || !canonical) { await finish(client, job, { state: 'blocked', errorCode: 'adopt_target_required' }); return }
  const attemptId = await transaction(client, () => attempt(client, job))
  const found = await discord.get({ guildId: job.guildId, eventId, signal })
  await transaction(client, () => recordAttempt(client, attemptId, !found.ok ? { outcome: found.failure.code } : { outcome: 'observed', candidateProviderEventId: found.event.id }))
  await transaction(client, async () => {
    if (!await lockCurrentBindingForReceipt(client, job)) return
    if (!found.ok || found.event.creatorId !== botUserId || !matchesDesiredEvent(found.event, canonical, payload)) {
      if (found.ok) await recordAttempt(client, attemptId, { outcome: 'adopt_validation_failed', candidateProviderEventId: found.event.id })
      const localRateLimit = !found.ok ? await recordEventRateLimit(client, job.workspaceId, found.failure) : undefined
      await finish(client, job, { state: localRateLimit || (!found.ok && isUnknownFailure(found.failure)) ? 'retry' : 'blocked', errorCode: !found.ok ? found.failure.code : 'adopt_validation_failed', nextAttemptAt: localRateLimit ?? (!found.ok && isUnknownFailure(found.failure) ? new Date(Date.now() + retryMilliseconds) : undefined) })
      return
    }
    const used = await client.query('SELECT id FROM discord_event_bindings WHERE provider_event_id=$1 AND id<>$2 FOR UPDATE', [eventId, job.bindingId])
    if (used.rowCount) { await recordAttempt(client, attemptId, { outcome: 'already_mapped' }); await finish(client, job, { state: 'blocked', errorCode: 'already_mapped' }); return }
    const desired = await client.query<{ readonly desiredState: 'scheduled' | 'absent'; readonly desiredRevision: number }>('SELECT desired_state AS "desiredState",desired_revision AS "desiredRevision" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [job.bindingId])
    if (desired.rows[0]?.desiredState !== 'scheduled') {
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
        VALUES ($1,$2,'cleanup',$3,$4) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [job.bindingId, desired.rows[0]?.desiredRevision ?? job.desiredRevision, `cleanup:${eventId}`, eventId])
      await finish(client, job, { state: 'succeeded' })
      return
    }
    await recordAttempt(client, attemptId, { outcome: 'adopted', candidateProviderEventId: eventId })
    await client.query("UPDATE discord_event_bindings SET provider_event_id=$2,bot_user_id=$3,observed_state='scheduled',sync_state='succeeded',error_code=NULL,updated_at=now() WHERE id=$1", [job.bindingId, eventId, botUserId])
    await finish(client, job, { state: 'succeeded' })
  })
}

async function consumeIdentityFailureBudget(client: PoolClient, job: ClaimedJob): Promise<number | undefined> {
  const result = await client.query<{ readonly attempts: number }>('UPDATE discord_event_sync_jobs SET attempt_count=attempt_count+1,updated_at=now() WHERE id=$1 AND lease_token=$2 AND state=\'leased\' RETURNING attempt_count AS attempts', [job.id, job.leaseToken])
  return result.rows[0]?.attempts
}

async function runJob(client: PoolClient, job: ClaimedJob, discord: DiscordScheduledEventClient, signal?: AbortSignal): Promise<void> {
  if (job.guildId !== job.workspaceGuildId) { await finish(client, job, { state: 'blocked', errorCode: 'guild_scope_changed' }); return }
  if (job.attemptCount >= 6) { await finish(client, job, { state: 'blocked', errorCode: 'retry_limit' }); return }
  const settings = await client.query<{ readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly publicOrigin: string | null; readonly rateLimitedUntil: Date | null }>('SELECT enabled,revision,guild_id AS "guildId",public_origin AS "publicOrigin",rate_limited_until AS "rateLimitedUntil" FROM discord_event_publication_settings WHERE id=$1', [job.workspaceId])
  const setting = settings.rows[0]
  if (!setting) { await finish(client, job, { state: 'blocked', errorCode: 'not_configured' }); return }
  if (setting.rateLimitedUntil && setting.rateLimitedUntil > new Date()) { await finish(client, job, { state: 'retry', errorCode: 'rate_limited', nextAttemptAt: setting.rateLimitedUntil }); return }
  if (job.operation === 'create') {
    let currentConfiguration: ReturnType<typeof publicationConfiguration>
    try { currentConfiguration = publicationConfiguration(job.workspaceGuildId) } catch { currentConfiguration = undefined }
    if (!setting.enabled || setting.revision !== job.settingsRevision || setting.guildId !== job.guildId || !currentConfiguration || currentConfiguration.guildId !== setting.guildId || currentConfiguration.publicOrigin !== setting.publicOrigin) { await finish(client, job, { state: 'obsolete', errorCode: 'configuration_changed' }); return }
  }
  const blocked = await discordProviderBlocked(client)
  if (blocked) { await finish(client, job, { state: 'retry', errorCode: blocked.code, nextAttemptAt: new Date(Date.now() + Math.ceil((blocked.retryAfterSeconds ?? 1) * 1000)) }); return }
  const identity = await discord.getCurrentBot({ signal })
  if (!identity.ok) {
    const attempts = await consumeIdentityFailureBudget(client, job)
    if (attempts === undefined) return
    if (attempts >= 6) { await finish(client, job, { state: 'blocked', errorCode: 'retry_limit' }); return }
    const providerFailure = asProviderFailure(identity.failure)
    if (providerFailure) await recordDiscordProviderFailure(client, providerFailure)
    if (identity.failure.code === 'rate-limited' && !identity.failure.global) {
      const until = new Date(Date.now() + Math.ceil((identity.failure.retryAfterSeconds ?? 1) * 1000))
      await client.query('UPDATE discord_event_publication_settings SET rate_limited_until=GREATEST(COALESCE(rate_limited_until,$1),$1),updated_at=now() WHERE id=$2', [until, job.workspaceId])
      await finish(client, job, { state: 'retry', errorCode: identity.failure.code, nextAttemptAt: until })
    } else await finish(client, job, { state: identity.failure.code === 'unauthorized' ? 'blocked' : 'retry', errorCode: identity.failure.code, nextAttemptAt: new Date(Date.now() + retryMilliseconds) })
    return
  }
  const verified = await client.query<{ readonly botUserId: string | null }>('SELECT verified_bot_user_id AS "botUserId" FROM discord_event_publication_settings WHERE id=$1 FOR SHARE', [job.workspaceId])
  if (verified.rows[0]?.botUserId && verified.rows[0]!.botUserId !== identity.userId) { await finish(client, job, { state: 'blocked', errorCode: 'bot_identity_changed' }); return }
  await client.query('UPDATE discord_event_publication_settings SET verified_bot_user_id=COALESCE(verified_bot_user_id,$1),updated_at=now() WHERE id=$2', [identity.userId, job.workspaceId])
  if (job.operation === 'create') return runCreate(client, job, discord, signal)
  if (job.operation === 'cleanup') return runCleanup(client, job, discord, signal)
  if (job.operation === 'reconcile') return runReconcile(client, job, discord, identity.userId, signal)
  if (job.operation === 'inspect') return runInspect(client, job, discord, identity.userId, signal)
  if (job.operation === 'restore') return runRestore(client, job, discord, identity.userId, signal)
  if (job.operation === 'adopt') return runAdopt(client, job, discord, identity.userId, signal)
  await finish(client, job, { state: 'blocked', errorCode: 'manual_recovery_required' })
}

export async function runDiscordEventSyncBatch(input: { readonly client?: PoolClient; readonly discord?: DiscordScheduledEventClient; readonly limit?: number; readonly signal?: AbortSignal } = {}): Promise<number> {
  if (input.client) {
    const ids = await candidates(input.client, input.limit ?? 5)
    const discord = input.discord ?? createDiscordScheduledEventClient()
    let claimed = 0
    for (const id of ids) {
      if (input.signal?.aborted) break
      const job = await claim(input.client, id)
      if (!job) continue
      claimed += 1
      await runJob(input.client, job, discord, input.signal)
    }
    return claimed
  }
  const pool = new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
  const client = await pool.connect()
  try { return await runDiscordEventSyncBatch({ ...input, client }) } finally { client.release(); await pool.end() }
}
