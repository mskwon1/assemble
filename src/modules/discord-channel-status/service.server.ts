import { Pool, type PoolClient } from 'pg'
import { commitWorkerChanges } from '../../db/worker-commit.js'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { adminWorkspace, type PublicationWorkspace } from '../discord-events/workspace.server.js'
import { EventError, withEventRead } from '../events/internal/command.server.js'
import { channelStatusConfiguration } from './config.server.js'
import { createDiscordChannelStatusClient } from './client.server.js'
import type { DiscordChannelStatusClient } from './types.js'

export type ChannelStatusBinding = {
  readonly id: string
  readonly eventId: string
  readonly gameName: string
  readonly messageId: string | null
  readonly syncState: 'pending' | 'syncing' | 'succeeded' | 'retry' | 'needs_attention' | 'disabled'
  readonly errorCode: string | null
  readonly guildId: string
  readonly channelId: string
  readonly allowedActions: readonly ('retry' | 'recreate')[]
}
export type ChannelStatusSettings = {
  readonly revision: number
  readonly enabled: boolean
  readonly enabledAt: string | null
  readonly configuration: { readonly guildId: string | null; readonly channelId: string | null; readonly publicOrigin: string | null; readonly errorCode: string | null }
  readonly bindings: readonly ChannelStatusBinding[]
}
export type ChannelStatusAction = 'retry' | 'recreate'
type Context = { readonly actorMemberId: string; readonly client?: PoolClient }
type SettingsRow = { readonly revision: number; readonly enabled: boolean; readonly enabledAt: Date | null; readonly guildId: string | null; readonly channelId: string | null; readonly publicOrigin: string | null }

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withClient<T>(context: Context, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  if (context.client) return operation(context.client)
  const instance = pool(); const client = await instance.connect()
  try { return await operation(client) } finally { client.release(); await instance.end() }
}
async function transaction<T>(context: Context, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  if (context.client) return operation(context.client)
  return withClient(context, async (client) => { await client.query('BEGIN'); try { const value = await operation(client); await commitWorkerChanges(client); return value } catch (error) { await client.query('ROLLBACK'); throw error } })
}
export async function ensureChannelStatusSettings(client: PoolClient, workspaceId: number): Promise<void> { await client.query('INSERT INTO discord_channel_status_settings (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [workspaceId]) }

function configuration(workspace: PublicationWorkspace): ChannelStatusSettings['configuration'] {
  try {
    const value = channelStatusConfiguration(workspace)
    return value ? { ...value, errorCode: null } : { guildId: null, channelId: null, publicOrigin: null, errorCode: 'configuration_missing' }
  } catch { return { guildId: null, channelId: null, publicOrigin: null, errorCode: 'configuration_invalid' } }
}
async function bindings(client: PoolClient, settings: SettingsRow, workspaceId: number): Promise<readonly ChannelStatusBinding[]> {
  const result = await client.query<ChannelStatusBinding & { readonly publicOrigin: string }>(`SELECT b.id,b.event_id AS "eventId",g.name AS "gameName",b.message_id AS "messageId",b.sync_state AS "syncState",b.error_code AS "errorCode",b.guild_id AS "guildId",b.channel_id AS "channelId",b.public_origin AS "publicOrigin"
    FROM discord_channel_status_bindings b JOIN events e ON e.id=b.event_id JOIN game_catalog g ON g.app_id=e.game_app_id WHERE e.workspace_id=$1 AND b.guild_id=(SELECT guild_id FROM guild_workspaces WHERE id=$1) ORDER BY b.updated_at DESC`, [workspaceId])
  return result.rows.map(({ publicOrigin, ...row }) => {
    const sameTarget = row.guildId === settings.guildId && row.channelId === settings.channelId && publicOrigin === settings.publicOrigin
    return { ...row, allowedActions: settings.enabled && !sameTarget ? [] : allowedActions(row.syncState, row.errorCode, row.messageId, settings.enabled) }
  })
}
function allowedActions(syncState: string, errorCode: string | null, messageId: string | null, enabled: boolean): readonly ChannelStatusAction[] {
  if (syncState === 'syncing' || syncState === 'disabled') return []
  if ((errorCode === 'create_outcome_unknown' && messageId === null) || errorCode === 'remote_deleted') return enabled ? ['recreate'] : []
  if (syncState === 'pending' || syncState === 'retry' || syncState === 'needs_attention') return ['retry']
  return []
}
function dto(workspace: PublicationWorkspace, row: SettingsRow, value: readonly ChannelStatusBinding[]): ChannelStatusSettings {
  return { revision: row.revision, enabled: row.enabled, enabledAt: row.enabledAt?.toISOString() ?? null, configuration: configuration(workspace), bindings: value }
}
export async function getChannelStatusSettings(context: Context): Promise<ChannelStatusSettings> {
  return withEventRead(context, async (client) => {
    const workspace = await adminWorkspace(client, context.actorMemberId)
    await ensureChannelStatusSettings(client, workspace.id)
    const row = await client.query<SettingsRow>('SELECT revision,enabled,enabled_at AS "enabledAt",guild_id AS "guildId",channel_id AS "channelId",public_origin AS "publicOrigin" FROM discord_channel_status_settings WHERE id=$1', [workspace.id])
    return dto(workspace, row.rows[0]!, await bindings(client, row.rows[0]!, workspace.id))
  })
}
export async function setChannelStatusEnabled(input: { readonly expectedRevision: number; readonly enabled: boolean; readonly exposureAcknowledged: boolean; readonly discord?: DiscordChannelStatusClient }, context: Context): Promise<ChannelStatusSettings> {
  // Validate the remote target before taking database locks; no external request runs
  // inside the state transition transaction.
  const requestedConfiguration = input.enabled ? await withClient(context, async client => channelStatusConfiguration(await adminWorkspace(client, context.actorMemberId))) : undefined
  if (input.enabled && (!input.exposureAcknowledged || !requestedConfiguration)) throw new EventError('Discord channel status configuration or exposure acknowledgement is required.')
  if (requestedConfiguration) {
    const remote = await (input.discord ?? createDiscordChannelStatusClient()).getChannel({ channelId: requestedConfiguration.channelId })
    if (!remote.ok || remote.channel.guildId !== requestedConfiguration.guildId || remote.channel.type !== 0) throw new EventError('Discord channel status channel configuration is invalid.')
  }
  return transaction(context, async (client) => {
    const workspace = await adminWorkspace(client, context.actorMemberId)
    await ensureChannelStatusSettings(client, workspace.id)
    const current = await client.query<SettingsRow>('SELECT revision,enabled,enabled_at AS "enabledAt",guild_id AS "guildId",channel_id AS "channelId",public_origin AS "publicOrigin" FROM discord_channel_status_settings WHERE id=$1 FOR UPDATE', [workspace.id])
    if (current.rows[0]!.revision !== input.expectedRevision) throw new EventError('Discord channel status settings changed. Refresh and try again.')
    const leased = await client.query("SELECT 1 FROM discord_channel_status_bindings WHERE lease_expires_at > now() AND event_id IN (SELECT id FROM events WHERE workspace_id=$1) FOR UPDATE", [workspace.id])
    if (leased.rowCount) throw new EventError('Discord channel status is currently being synchronized.')
    if (input.enabled) {
      const config = requestedConfiguration!
      if (config.guildId !== workspace.guildId || config.channelId !== workspace.channelId) throw new EventError('Discord channel status settings changed. Refresh and try again.')
      if (!current.rows[0]!.enabled || current.rows[0]!.guildId !== config.guildId || current.rows[0]!.channelId !== config.channelId || current.rows[0]!.publicOrigin !== config.publicOrigin) {
        const existing = await client.query("SELECT 1 FROM discord_channel_status_bindings WHERE sync_state <> 'disabled' AND event_id IN (SELECT id FROM events WHERE workspace_id=$1) FOR UPDATE", [workspace.id])
        if (existing.rowCount && (current.rows[0]!.guildId !== config.guildId || current.rows[0]!.channelId !== config.channelId || current.rows[0]!.publicOrigin !== config.publicOrigin)) throw new EventError('Existing Discord channel status must be stopped before changing the channel.')
        const knownMessageNotStopped = await client.query("SELECT 1 FROM discord_channel_status_bindings WHERE message_id IS NOT NULL AND sync_state <> 'disabled' AND event_id IN (SELECT id FROM events WHERE workspace_id=$1) FOR UPDATE", [workspace.id])
        if (knownMessageNotStopped.rowCount) throw new EventError('Existing Discord channel status must be stopped before enabling again.')
        await client.query('UPDATE discord_channel_status_settings SET enabled=true,revision=revision+1,guild_id=$1,channel_id=$2,public_origin=$3,enabled_at=now(),disabled_at=NULL,updated_at=now() WHERE id=$4', [config.guildId, config.channelId, config.publicOrigin, workspace.id])
      }
    } else {
      await client.query('UPDATE discord_channel_status_settings SET enabled=false,revision=revision+1,disabled_at=now(),updated_at=now() WHERE id=$1', [workspace.id])
      await client.query("UPDATE discord_channel_status_bindings SET sync_state='pending',error_code='publication_disabled',next_attempt_at=now(),updated_at=now() WHERE sync_state <> 'disabled' AND event_id IN (SELECT id FROM events WHERE workspace_id=$1)", [workspace.id])
    }
    return getChannelStatusSettings({ actorMemberId: context.actorMemberId, client })
  })
}
export async function requestChannelStatusAction(input: { readonly bindingId: string; readonly expectedRevision: number; readonly action: ChannelStatusAction; readonly duplicateRiskAcknowledged?: boolean }, context: Context): Promise<ChannelStatusSettings> {
  return transaction(context, async (client) => {
    const workspace = await adminWorkspace(client, context.actorMemberId)
    await ensureChannelStatusSettings(client, workspace.id)
    const setting = await client.query<SettingsRow>('SELECT revision,enabled,enabled_at AS "enabledAt",guild_id AS "guildId",channel_id AS "channelId",public_origin AS "publicOrigin" FROM discord_channel_status_settings WHERE id=$1 FOR UPDATE', [workspace.id])
    if (setting.rows[0]!.revision !== input.expectedRevision) throw new EventError('Discord channel status settings changed. Refresh and try again.')
    const binding = await client.query<{ readonly id: string; readonly syncState: string; readonly messageId: string | null; readonly errorCode: string | null; readonly leaseExpiresAt: Date | null; readonly guildId: string; readonly channelId: string; readonly publicOrigin: string }>('SELECT id,sync_state AS "syncState",message_id AS "messageId",error_code AS "errorCode",lease_expires_at AS "leaseExpiresAt",guild_id AS "guildId",channel_id AS "channelId",public_origin AS "publicOrigin" FROM discord_channel_status_bindings WHERE id=$1 AND event_id IN (SELECT id FROM events WHERE workspace_id=$2) AND guild_id=$3 AND channel_id=$4 FOR UPDATE', [input.bindingId, workspace.id, workspace.guildId, workspace.channelId])
    if (!binding.rowCount) throw new EventError('Discord channel status binding is unavailable.')
    if (binding.rows[0]!.leaseExpiresAt && binding.rows[0]!.leaseExpiresAt > new Date()) throw new EventError('Discord channel status is currently being synchronized.')
    if (!allowedActions(binding.rows[0]!.syncState, binding.rows[0]!.errorCode, binding.rows[0]!.messageId, setting.rows[0]!.enabled).includes(input.action)) throw new EventError('Discord channel status action is unavailable.')
    const target = binding.rows[0]!
    const current = setting.rows[0]!
    if (current.enabled && (target.guildId !== current.guildId || target.channelId !== current.channelId || target.publicOrigin !== current.publicOrigin)) throw new EventError('Discord channel status action is unavailable.')
    if (input.action === 'recreate' && !setting.rows[0]!.enabled) throw new EventError('Discord channel status cannot be recreated.')
    if (input.action === 'recreate' && !input.duplicateRiskAcknowledged) throw new EventError('Duplicate risk acknowledgement is required.')
    if (input.action === 'recreate') await client.query("UPDATE discord_channel_status_bindings SET message_id=NULL,applied_fingerprint=NULL,create_nonce=NULL,create_started_at=NULL,create_unknown_at=NULL,recreated_at=now(),recreated_by_member_id=$2,settings_revision=$3,sync_state='pending',error_code=NULL,attempt_count=0,next_attempt_at=now(),updated_at=now() WHERE id=$1", [input.bindingId, context.actorMemberId, setting.rows[0]!.revision])
    else await client.query("UPDATE discord_channel_status_bindings SET sync_state='pending',error_code=NULL,attempt_count=0,next_attempt_at=now(),updated_at=now() WHERE id=$1", [input.bindingId])
    return getChannelStatusSettings({ actorMemberId: context.actorMemberId, client })
  })
}
