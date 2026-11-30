import { Pool, type PoolClient } from 'pg'
import { commitWorkerChanges } from '../../db/worker-commit.js'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { EventError, activeMember } from '../events/internal/command.server.js'
import { publicationConfiguration } from './config.server.js'
import { ensurePublicationSettings } from './storage.server.js'
import type { DiscordEventAction, EventPublication, PublicationBinding, PublicationSettings } from './types.js'

type Context = { readonly actorMemberId: string; readonly client?: PoolClient }

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withClient<T>(context: Context, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  if (context.client) return operation(context.client)
  const connection = pool(); const client = await connection.connect()
  try { return await operation(client) } finally { client.release(); await connection.end() }
}
async function transaction<T>(context: Context, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  if (context.client) return operation(context.client)
  return withClient(context, async (client) => { await client.query('BEGIN'); try { const value = await operation(client); await commitWorkerChanges(client); return value } catch (error) { await client.query('ROLLBACK'); throw error } })
}
async function requireAdmin(client: PoolClient, memberId: string): Promise<void> {
  const row = await client.query("SELECT 1 FROM members WHERE id=$1 AND status='active' AND role='admin' FOR KEY SHARE", [memberId])
  if (row.rowCount !== 1) throw new EventError('An active administrator is required.')
}
function remoteEventId(url: string | undefined, guildId: string): string | undefined {
  if (!url) return undefined
  let parsed: URL
  try { parsed = new URL(url) } catch { throw new EventError('Discord event link is invalid.') }
  const parts = parsed.pathname.split('/').filter(Boolean)
  if (parsed.origin !== 'https://discord.com' || parts.length !== 3 || parts[0] !== 'events' || parts[1] !== guildId || !/^[0-9]+$/.test(parts[2]!)) throw new EventError('Discord event link is unavailable.')
  return parts[2]
}
function settingsDto(row: { readonly revision: number; readonly enabled: boolean; readonly guildId: string | null; readonly publicOrigin: string | null; readonly verifiedBotUserId: string | null; readonly exposureAcknowledgedAt: Date | null; readonly rateLimitedUntil: Date | null }, bindings: readonly PublicationBinding[] = []): PublicationSettings {
  let configuration: PublicationSettings['configuration']
  try { const current = publicationConfiguration(); configuration = current ? { ...current, errorCode: null } : { guildId: null, publicOrigin: null, errorCode: 'configuration_missing' } } catch { configuration = { guildId: null, publicOrigin: null, errorCode: 'configuration_invalid' } }
  return { revision: row.revision, enabled: row.enabled, guildId: row.guildId, publicOrigin: row.publicOrigin, verifiedBotUserId: row.verifiedBotUserId, exposureAcknowledgedAt: row.exposureAcknowledgedAt?.toISOString() ?? null, rateLimitedUntil: row.rateLimitedUntil?.toISOString() ?? null, configuration, bindings }
}

export async function getPublicationSettings(context: Context): Promise<PublicationSettings> {
  return withClient(context, async (client) => {
    await requireAdmin(client, context.actorMemberId); await ensurePublicationSettings(client)
    const row = await client.query<{ readonly revision: number; readonly enabled: boolean; readonly guildId: string | null; readonly publicOrigin: string | null; readonly verifiedBotUserId: string | null; readonly exposureAcknowledgedAt: Date | null; readonly rateLimitedUntil: Date | null }>('SELECT revision,enabled,guild_id AS "guildId",public_origin AS "publicOrigin",verified_bot_user_id AS "verifiedBotUserId",exposure_acknowledged_at AS "exposureAcknowledgedAt",rate_limited_until AS "rateLimitedUntil" FROM discord_event_publication_settings WHERE id=1')
    const bindings = await client.query<PublicationBinding & { readonly startsAt: Date; readonly endsAt: Date }>(`SELECT b.id,b.event_id AS "eventId",b.proposal_id AS "proposalId",b.guild_id AS "guildId",b.settings_revision AS "settingsRevision",b.provider_event_id AS "providerEventId",b.desired_state AS "desiredState",b.observed_state AS "observedState",b.sync_state AS "syncState",b.desired_revision AS "desiredRevision",b.error_code AS "errorCode",g.name AS "gameName",p.starts_at AS "startsAt",p.ends_at AS "endsAt" FROM discord_event_bindings b JOIN events e ON e.id=b.event_id JOIN steam_games g ON g.app_id=e.game_app_id JOIN event_schedule_proposals p ON p.id=b.proposal_id ORDER BY b.updated_at DESC`)
    return settingsDto(row.rows[0]!, bindings.rows.map((binding) => ({ ...binding, startsAt: binding.startsAt.toISOString(), endsAt: binding.endsAt.toISOString(), allowedActions: binding.desiredState === 'absent' ? ['inspect', 'retry', 'cleanup', 'adopt'] : binding.observedState === 'mismatch' && binding.startsAt > new Date() ? ['inspect', 'restore', 'cleanup', 'adopt'] : (binding.observedState === 'deleted' || binding.observedState === 'completed' || binding.observedState === 'cancelled') && binding.startsAt > new Date() ? ['inspect', 'cleanup', 'recreate'] : binding.syncState === 'needs_attention' ? ['inspect', 'cleanup', 'adopt', 'recreate'] : ['inspect', 'retry', 'cleanup'] })))
  })
}

export async function setPublicationEnabled(input: { readonly expectedRevision: number; readonly enabled: boolean; readonly exposureAcknowledged: boolean }, context: Context): Promise<PublicationSettings> {
  return transaction(context, async (client) => {
    await requireAdmin(client, context.actorMemberId); await ensurePublicationSettings(client)
    const current = await client.query<{ readonly revision: number; readonly enabled: boolean; readonly guildId: string | null; readonly publicOrigin: string | null }>('SELECT revision,enabled,guild_id AS "guildId",public_origin AS "publicOrigin" FROM discord_event_publication_settings WHERE id=1 FOR UPDATE')
    if (current.rows[0]!.revision !== input.expectedRevision) throw new EventError('Discord publication settings changed. Refresh and try again.')
    const configuration = input.enabled ? publicationConfiguration() : undefined
    if (input.enabled && (!input.exposureAcknowledged || !configuration)) throw new EventError('Discord publication configuration or exposure acknowledgement is required.')
    if (!input.enabled) {
      const pending = await client.query<{ readonly id: string }>("SELECT id FROM discord_event_bindings WHERE desired_state='scheduled' FOR UPDATE")
      await client.query(`UPDATE discord_event_publication_settings SET enabled=false,revision=revision+1,disabled_at=now(),updated_at=now() WHERE id=1`)
      if (pending.rowCount) await client.query(`UPDATE discord_event_bindings SET desired_state='absent',desired_revision=desired_revision+1,sync_state='pending',error_code='publication_disabled',updated_at=now() WHERE desired_state='scheduled'`)
      await client.query("UPDATE discord_event_sync_jobs SET state='obsolete',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE state IN ('pending','retry','leased','blocked') AND operation <> 'cleanup'")
      await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id)
        SELECT id,desired_revision,'cleanup','cleanup:' || COALESCE(provider_event_id,'unknown'),provider_event_id FROM discord_event_bindings WHERE desired_state='absent'
        ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`)
    } else {
      const unresolved = await client.query<{ readonly id: string }>("SELECT b.id FROM discord_event_bindings b WHERE b.desired_state='absent' AND (EXISTS (SELECT 1 FROM discord_event_sync_jobs j WHERE j.binding_id=b.id AND j.operation='cleanup' AND j.state NOT IN ('succeeded','obsolete')) OR EXISTS (SELECT 1 FROM discord_event_sync_attempts a WHERE a.binding_id=b.id AND a.operation='create' AND a.operator_released_at IS NULL AND (a.outcome IS NULL OR a.outcome IN ('network','timeout','server','malformed-response')))) FOR UPDATE")
      if (unresolved.rowCount) throw new EventError('Existing Discord event cleanup must finish before publishing again.')
      if (current.rows[0]!.enabled && current.rows[0]!.guildId === configuration!.guildId && current.rows[0]!.publicOrigin === configuration!.publicOrigin) return getPublicationSettings({ actorMemberId: context.actorMemberId, client })
      const changedScope = await client.query<{ readonly id: string }>('SELECT id FROM discord_event_bindings WHERE (guild_id <> $1 OR desired_payload NOT LIKE $2) AND desired_state <> \'absent\' FOR UPDATE', [configuration!.guildId, `%${configuration!.publicOrigin}%`])
      if (changedScope.rowCount) throw new EventError('Existing Discord event cleanup must finish before changing the server.')
      await client.query(`UPDATE discord_event_publication_settings SET enabled=true,revision=revision+1,guild_id=$1,public_origin=$2,exposure_acknowledged_by_member_id=$3,exposure_acknowledged_at=now(),enabled_at=now(),updated_at=now() WHERE id=1`, [configuration!.guildId, configuration!.publicOrigin, context.actorMemberId])
    }
    return getPublicationSettings({ actorMemberId: context.actorMemberId, client })
  })
}

export async function getEventPublication(actorMemberId: string, eventId: string, context: { readonly client?: PoolClient } = {}): Promise<EventPublication> {
  return withClient({ actorMemberId, ...context }, async (client) => {
    await activeMember(client, actorMemberId)
    const event = await client.query<{ readonly proposalId: string | null }>('SELECT current_proposal_id AS "proposalId" FROM events WHERE id=$1', [eventId])
    if (!event.rowCount) throw new EventError('Event is unavailable.')
    const settings = await client.query<{ readonly enabled: boolean }>('SELECT enabled FROM discord_event_publication_settings WHERE id=1')
    const binding = await client.query<{ readonly proposalId: string; readonly guildId: string; readonly providerEventId: string | null; readonly desiredState: string; readonly observedState: string; readonly syncState: string; readonly errorCode: string | null }>(`SELECT proposal_id AS "proposalId",guild_id AS "guildId",provider_event_id AS "providerEventId",desired_state AS "desiredState",observed_state AS "observedState",sync_state AS "syncState",error_code AS "errorCode"
      FROM discord_event_bindings WHERE event_id=$1 AND proposal_id=(SELECT current_proposal_id FROM events WHERE id=$1) ORDER BY created_at DESC LIMIT 1`, [eventId])
    const row = binding.rows[0]
    if (!settings.rowCount) return { eventId, proposalId: event.rows[0]!.proposalId, state: 'not_configured', discordEventUrl: null, errorCode: null }
    if (!settings.rows[0]!.enabled && !row) return { eventId, proposalId: event.rows[0]!.proposalId, state: 'disabled', discordEventUrl: null, errorCode: null }
    if (!row) return { eventId, proposalId: event.rows[0]!.proposalId, state: 'not_published', discordEventUrl: null, errorCode: null }
    const state = row.observedState === 'active' || row.observedState === 'completed' || row.observedState === 'cancelled' ? 'ended' : row.observedState === 'deleted' ? 'missing' : row.observedState === 'mismatch' ? 'mismatch' : row.syncState === 'needs_attention' ? 'needs_attention' : row.syncState === 'failed' ? 'failed' : row.desiredState === 'absent' ? 'cleaning_up' : row.providerEventId && row.observedState === 'scheduled' ? 'published' : 'pending'
    return { eventId, proposalId: row.proposalId, state, discordEventUrl: state === 'published' && row.providerEventId ? `https://discord.com/events/${row.guildId}/${row.providerEventId}` : null, errorCode: row.errorCode }
  })
}

export async function requestPublicationAction(input: { readonly bindingId: string; readonly expectedRevision: number; readonly action: DiscordEventAction; readonly remoteEventUrl?: string; readonly duplicateRiskAcknowledged?: boolean; readonly remoteOwnershipAcknowledged?: boolean }, context: Context): Promise<void> {
  await transaction(context, async (client) => {
    await requireAdmin(client, context.actorMemberId)
    const target = await client.query<{ readonly eventId: string }>('SELECT event_id AS "eventId" FROM discord_event_bindings WHERE id=$1', [input.bindingId])
    if (!target.rowCount) throw new EventError('Discord publication changed. Refresh and try again.')
    await client.query('SELECT id FROM events WHERE id=$1 FOR UPDATE', [target.rows[0]!.eventId])
    const settings = await client.query<{ readonly enabled: boolean; readonly revision: number; readonly guildId: string | null; readonly publicOrigin: string | null }>('SELECT enabled,revision,guild_id AS "guildId",public_origin AS "publicOrigin" FROM discord_event_publication_settings WHERE id=1 FOR SHARE')
    const binding = await client.query<Pick<PublicationBinding, 'id' | 'eventId' | 'proposalId' | 'guildId' | 'settingsRevision' | 'providerEventId' | 'desiredState' | 'observedState' | 'syncState' | 'desiredRevision' | 'errorCode'>>('SELECT id,event_id AS "eventId",proposal_id AS "proposalId",guild_id AS "guildId",settings_revision AS "settingsRevision",provider_event_id AS "providerEventId",desired_state AS "desiredState",observed_state AS "observedState",sync_state AS "syncState",desired_revision AS "desiredRevision",error_code AS "errorCode" FROM discord_event_bindings WHERE id=$1 FOR UPDATE', [input.bindingId])
    const row = binding.rows[0]
    if (!row || row.desiredRevision !== input.expectedRevision) throw new EventError('Discord publication changed. Refresh and try again.')
    if (input.action === 'recreate' || input.action === 'restore') {
      const currentFinal = await client.query<{ readonly startsAt: Date }>(`SELECT p.starts_at AS "startsAt" FROM events e JOIN event_schedule_proposals p ON p.id=e.current_proposal_id WHERE e.id=$1 AND e.phase='final' AND p.id=$2 AND p.status='final'`, [row.eventId, row.proposalId])
      const configuration = publicationConfiguration()
      const setting = settings.rows[0]
      if (!currentFinal.rowCount || currentFinal.rows[0]!.startsAt <= new Date() || !configuration || !setting?.enabled || row.desiredState !== 'scheduled' || row.settingsRevision !== setting.revision || row.guildId !== configuration.guildId || setting.guildId !== configuration.guildId || setting.publicOrigin !== configuration.publicOrigin) throw new EventError('Discord publication is no longer a future final schedule.')
    }
    const activeLease = await client.query<{ readonly id: string }>("SELECT id FROM discord_event_sync_jobs WHERE binding_id=$1 AND state='leased' AND lease_expires_at > now() FOR UPDATE", [row.id])
    if (activeLease.rowCount) throw new EventError('Discord publication is currently being synchronized.')
    if (input.action === 'recreate' && !input.duplicateRiskAcknowledged) throw new EventError('Duplicate risk acknowledgement is required.')
    if (input.action === 'adopt' && !input.remoteOwnershipAcknowledged) throw new EventError('Remote ownership acknowledgement is required.')
    const requestedRemoteId = input.action === 'adopt' || input.action === 'cleanup' ? remoteEventId(input.remoteEventUrl, row.guildId) ?? row.providerEventId : row.providerEventId
    if (input.action === 'adopt' && !requestedRemoteId) throw new EventError('Discord event link is required.')
    if (input.action === 'cleanup') {
      await client.query("UPDATE discord_event_bindings SET desired_state='absent',desired_revision=desired_revision+1,sync_state='pending',updated_at=now() WHERE id=$1", [row.id])
      await client.query("UPDATE discord_event_sync_jobs SET state='obsolete',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE binding_id=$1 AND state IN ('pending','retry','leased') AND operation <> 'cleanup'", [row.id])
    }
    if (input.action === 'recreate') {
      await client.query(`UPDATE discord_event_sync_attempts SET operator_released_at=now(),operator_released_by_member_id=$2,operator_action='recreate',operator_acknowledgement='duplicate_risk_acknowledged'
        WHERE binding_id=$1 AND operation='create' AND operator_released_at IS NULL AND (outcome IS NULL OR outcome IN ('network','timeout','server','malformed-response'))`, [row.id, context.actorMemberId])
      if (row.providerEventId) await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id,requested_by_member_id,duplicate_risk_acknowledged_at)
        VALUES ($1,$2,'cleanup',$3,$4,$5,now()) ON CONFLICT (binding_id,revision,operation_key) DO NOTHING`, [row.id, row.desiredRevision + 1, `cleanup:${row.providerEventId}`, row.providerEventId, context.actorMemberId])
      await client.query("UPDATE discord_event_sync_jobs SET state='obsolete',lease_token=NULL,lease_expires_at=NULL,updated_at=now() WHERE binding_id=$1 AND state IN ('pending','retry','leased') AND operation <> 'cleanup'", [row.id])
      await client.query("UPDATE discord_event_bindings SET provider_event_id=NULL,desired_revision=desired_revision+1,sync_state='pending',error_code=NULL,updated_at=now() WHERE id=$1", [row.id])
    }
    if (input.action === 'retry' && row.desiredState === 'absent') {
      const resumed = await client.query(`UPDATE discord_event_sync_jobs SET state='pending',attempt_count=0,next_attempt_at=now(),updated_at=now()
        WHERE binding_id=$1 AND operation='cleanup' AND state IN ('blocked','retry')`, [row.id])
      if (resumed.rowCount) return
    }
    const revision = input.action === 'recreate' || input.action === 'cleanup' ? row.desiredRevision + 1 : row.desiredRevision
    const key = input.action === 'cleanup' || input.action === 'adopt' ? `${input.action}:${requestedRemoteId}` : input.action
    const operation = input.action === 'retry' ? row.desiredState === 'absent' ? 'cleanup' : 'reconcile' : input.action === 'cleanup' && !requestedRemoteId ? 'reconcile' : input.action === 'recreate' ? 'create' : input.action
    await client.query(`INSERT INTO discord_event_sync_jobs (binding_id,revision,operation,operation_key,remote_target_id,requested_by_member_id,remote_ownership_acknowledged_at,duplicate_risk_acknowledged_at)
      VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7 THEN now() END,CASE WHEN $8 THEN now() END)
      ON CONFLICT (binding_id,revision,operation_key) DO UPDATE SET state=CASE WHEN discord_event_sync_jobs.state='leased' THEN discord_event_sync_jobs.state ELSE 'pending' END,next_attempt_at=CASE WHEN discord_event_sync_jobs.state='leased' THEN discord_event_sync_jobs.next_attempt_at ELSE now() END,updated_at=now()`, [row.id, revision, operation, key, requestedRemoteId, context.actorMemberId, input.remoteOwnershipAcknowledged === true, input.duplicateRiskAcknowledged === true])
  })
}
