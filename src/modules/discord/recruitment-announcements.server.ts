import type { PoolClient } from 'pg'
import { discordOutcome, transaction } from '../../observability/discord.server.js'
import { createDiscordChannelStatusClient } from '../discord-channel-status/client.server.js'
import { channelStatusConfiguration } from '../discord-channel-status/config.server.js'
import type { ChannelStatusMessage, DiscordChannelStatusClient, DiscordChannelStatusFailure } from '../discord-channel-status/types.js'
import { recruitmentModeLabel, type RecruitmentMode } from '../events/recruitment-mode.js'
import { discordProviderBlocked, recordDiscordProviderFailure } from '../notifications/service.js'
import { escapedDescription, takeText } from './text.js'

type Job = { eventId: string; guildId: string; channelId: string; messageId: string | null; lease: string; recovering: boolean }
type Party = { name: string; mode: RecruitmentMode; minimum: number; capacity: number; phase: string; finalStart: Date | null; status: 'open' | 'closed' }

// Discord enforces create nonces for only a few minutes. Keep the first attempted POST as the fixed time origin.
const recoverySeconds = 90
async function claim(client: PoolClient): Promise<Job | undefined> {
  const result = await client.query<Job>(`WITH due AS (
    SELECT a.event_id FROM discord_recruitment_announcements a WHERE next_attempt_at <= now()
      AND NOT EXISTS (SELECT 1 FROM guild_workspaces w WHERE w.guild_id=a.guild_id AND w.channel_id=a.channel_id AND w.recruitment_rate_limited_until>now())
      AND (lease_until IS NULL OR lease_until <= now()) ORDER BY next_attempt_at,event_id LIMIT 1 FOR UPDATE SKIP LOCKED
  ) UPDATE discord_recruitment_announcements a SET lease_token=gen_random_uuid(), lease_until=clock_timestamp()+interval '30 seconds'
    FROM due WHERE a.event_id=due.event_id RETURNING a.event_id AS "eventId",a.guild_id AS "guildId",a.channel_id AS "channelId",
      a.message_id AS "messageId",a.lease_token AS lease,a.first_post_at IS NOT NULL AS recovering`)
  return result.rows[0]
}

async function finish(client: PoolClient, job: Job, result: { error?: string; retrySeconds?: number; refreshAt?: Date; messageId?: string; clearAttempt?: boolean }) {
  await client.query(`UPDATE discord_recruitment_announcements SET message_id=COALESCE($3,message_id), error_code=$4,
    next_attempt_at=COALESCE(clock_timestamp()+make_interval(secs=>$5),$7::timestamptz), first_post_at=CASE WHEN $6 THEN NULL ELSE first_post_at END,
    lease_token=NULL, lease_until=NULL WHERE event_id=$1 AND lease_token=$2`,
  [job.eventId, job.lease, result.messageId ?? null, result.error ?? null, result.retrySeconds ?? null, result.clearAttempt ?? false, result.refreshAt ?? null])
  if (result.error && result.error !== 'closed_before_post') {
    discordOutcome(client, 'recruitment_announcement', result.retrySeconds !== undefined || result.refreshAt ? 'retry' : 'attention', result.error)
  }
}

async function failure(client: PoolClient, job: Job, error: DiscordChannelStatusFailure, posting = false) {
  if (error.code === 'unauthorized' || error.code === 'rate-limited' && error.global) {
    await recordDiscordProviderFailure(client, { code: error.code, global: error.global, retryAfterSeconds: error.retryAfterSeconds })
  }
  if (error.code === 'rate-limited' && !error.global) {
    await client.query(`UPDATE guild_workspaces SET recruitment_rate_limited_until=GREATEST(recruitment_rate_limited_until,
      clock_timestamp()+make_interval(secs=>$3)) WHERE guild_id=$1 AND channel_id=$2`,
    [job.guildId, job.channelId, Math.max(1, error.retryAfterSeconds ?? 5)])
  }
  const uncertain = posting && ['timeout','network','server','malformed-response'].includes(error.code)
  const terminal = ['forbidden','not-found','invalid-request'].includes(error.code)
  await finish(client, job, {
    error: terminal && job.recovering ? 'create_outcome_unknown' : error.code,
    retrySeconds: terminal ? undefined : Math.max(5, error.retryAfterSeconds ?? 15),
    clearAttempt: !job.recovering && !uncertain,
  })
}

function card(job: Job, party: Party, origin: string, refill: boolean): ChannelStatusMessage {
  const name = escapedDescription(takeText(party.name.replace(/\s+/g, ' ').replaceAll('@', '@\u200b').replaceAll('<', '‹').replaceAll('>', '›'), 150)).replace(/[[\]()]/g, '\\$&')
  const state = party.phase === 'cancelled' ? '모집 취소' : party.phase === 'final' ? (refill ? '일정 확정 · 빈자리 모집 중' : '일정 확정 · 모집 마감') : party.status === 'open' ? '모집 중' : '모집 마감'
  const seats = party.minimum === party.capacity ? party.capacity : `${party.minimum}~${party.capacity}`
  return {
    content: `🎮 **${name}**\n${recruitmentModeLabel(party.mode)} · ${state} · 희망 인원 ${seats}명`,
    components: [{ type: 1, components: [{ type: 2, style: 5, label: '모집 보기', url: `${origin}/parties/${job.eventId}` }] }],
    allowed_mentions: { parse: [] },
  }
}

async function publish(client: PoolClient, job: Job, discord: DiscordChannelStatusClient, signal?: AbortSignal) {
  let config
  try { config = channelStatusConfiguration(job) } catch { /* A corrected deployment setting can resume the job. */ }
  if (!config) return finish(client, job, { error: 'configuration', retrySeconds: 60 })
  // Check the stored routing pair before contacting Discord, then lock and verify it again for the write.
  const scopeSql = `SELECT w.id,w.recruitment_rate_limited_until AS "rateLimitedUntil" FROM guild_workspaces w JOIN events e ON e.workspace_id=w.id
    WHERE e.id=$1 AND w.guild_id=$2 AND w.channel_id=$3`
  const scopeArgs = [job.eventId, job.guildId, job.channelId]
  const scopeError = job.recovering ? 'create_outcome_unknown' : 'guild_scope_changed'
  if (!(await client.query(scopeSql, scopeArgs)).rowCount) return finish(client, job, { error: scopeError })
  const channel = await discord.getChannel({ channelId: job.channelId, signal })
  if (!channel.ok) return failure(client, job, channel.failure)
  if (channel.channel.guildId !== job.guildId || channel.channel.type !== 0) {
    return finish(client, job, { error: job.recovering ? 'create_outcome_unknown' : 'channel_scope_invalid' })
  }
  if (!job.messageId) {
    const mark = await client.query(`UPDATE discord_recruitment_announcements SET first_post_at=COALESCE(first_post_at,clock_timestamp())
      WHERE event_id=$1 AND lease_token=$2 AND lease_until>clock_timestamp()`, [job.eventId, job.lease])
    if (!mark.rowCount) return
  }

  await transaction(client, async () => {
    // A channel move or party mutation either commits before this snapshot or waits for the bounded Discord write.
    const workspace = await client.query(scopeSql + ' FOR NO KEY UPDATE OF w', scopeArgs)
    const party = await client.query<Party>(`SELECT g.name,e.recruitment_mode AS mode,e.minimum,e.capacity,e.phase,e.recruitment_status AS status,p.starts_at AS "finalStart"
      FROM events e JOIN game_catalog g ON g.app_id=e.game_app_id LEFT JOIN event_schedule_proposals p ON p.id=e.current_proposal_id AND p.status='final' WHERE e.id=$1 FOR SHARE OF e`, [job.eventId])
    const permit = await client.query<{ timely: boolean }>(`SELECT first_post_at > clock_timestamp()-make_interval(secs=>$3) AS timely
      FROM discord_recruitment_announcements WHERE event_id=$1 AND lease_token=$2 AND lease_until>clock_timestamp()
      FOR UPDATE`, [job.eventId, job.lease, recoverySeconds])
    if (!permit.rowCount) return
    const view = party.rows[0]
    if (!workspace.rowCount || !view) return finish(client, job, { error: scopeError })
    const resetAt = workspace.rows[0].rateLimitedUntil as Date | null
    if (resetAt && resetAt.getTime() > Date.now()) return finish(client, job, {
      error: 'rate-limited', refreshAt: resetAt, clearAttempt: !job.recovering,
    })
    const globalBlock = await discordProviderBlocked(client)
    if (globalBlock) return finish(client, job, {
      error: globalBlock.code, retrySeconds: Math.max(1, globalBlock.retryAfterSeconds ?? 60), clearAttempt: !job.recovering,
    })
    const refreshAt = view.phase === 'final' && view.status === 'open' && view.finalStart && view.finalStart.getTime() > Date.now() ? view.finalStart : undefined
    if (!job.messageId && (view.status !== 'open' || view.phase === 'final' && !refreshAt)) {
      return finish(client, job, { error: job.recovering ? 'create_outcome_unknown' : 'closed_before_post' })
    }
    if (!job.messageId && !permit.rows[0]!.timely) return finish(client, job, { error: 'create_outcome_unknown' })
    const message = card(job, view, config.publicOrigin, Boolean(refreshAt))
    const input = { channelId: job.channelId, message, signal }
    const sent = job.messageId ? await discord.edit({ ...input, messageId: job.messageId })
      : await discord.create({ ...input, nonce: Buffer.from(job.eventId.replaceAll('-', ''), 'hex').toString('base64url') })
    if (!sent.ok) return failure(client, job, sent.failure, !job.messageId)
    // A replayed POST can return the first payload. Apply the latest copy via PATCH once its ID is known.
    await finish(client, job, { messageId: sent.messageId, clearAttempt: true, retrySeconds: job.recovering ? 0 : undefined, refreshAt })
  })
}

export async function publishRecruitmentAnnouncements(client: PoolClient, discord = createDiscordChannelStatusClient(), signal?: AbortSignal, limit = 5): Promise<number> {
  let processed = 0
  while (processed < limit && !signal?.aborted && !await discordProviderBlocked(client)) {
    const job = await claim(client)
    if (!job) break
    await publish(client, job, discord, signal)
    processed++
  }
  return processed
}
