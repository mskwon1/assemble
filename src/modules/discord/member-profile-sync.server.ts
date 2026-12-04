import { setTimeout as sleep } from 'node:timers/promises'
import type { PoolClient } from 'pg'
import { discordProviderBlocked, recordDiscordProviderFailure, withNotificationPool } from '../notifications/service.js'
import { GuildDirectoryError, lookupGuildPerson } from './guild-members.server.js'

import { nextDiscordProfileDay } from './member-profile-day.server.js'

type Claim = { id: string; subject: string; guild: string; workspace: number; lease: string }

type Step = 'idle' | 'processed' | { readonly waitSeconds: number }

export async function refreshOneMemberProfile(client: PoolClient, signal?: AbortSignal, lookup = lookupGuildPerson): Promise<Step> {
  if (signal?.aborted) return 'idle'
  const blocked = await discordProviderBlocked(client)
  if (blocked) return blocked.retryAfterSeconds ? { waitSeconds: blocked.retryAfterSeconds } : 'idle'
  const cooldown = await client.query<{ remaining: number }>(`SELECT ceil(extract(epoch from global_rate_limited_until-now()))::int AS remaining
    FROM notification_provider_controls WHERE provider='discord-member-profile' AND global_rate_limited_until>now()`)
  if (cooldown.rows[0]) return { waitSeconds: cooldown.rows[0].remaining }
  const claim = (await client.query<Claim>(`WITH due AS (
      SELECT m.id,w.guild_id FROM members m JOIN guild_workspaces w ON w.id=m.workspace_id
      WHERE m.status='active' AND w.guild_id ~ '^[0-9]{17,20}$' AND m.discord_subject ~ '^[0-9]{17,20}$'
        AND (m.discord_profile_sync_after IS NULL OR m.discord_profile_sync_after<=now())
      ORDER BY m.discord_profile_sync_after NULLS FIRST,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED)
    UPDATE members m SET discord_profile_sync_after=clock_timestamp()+interval '5 minutes' FROM due WHERE m.id=due.id
    RETURNING m.id,m.workspace_id AS workspace,m.discord_subject AS subject,due.guild_id AS guild,m.discord_profile_sync_after::text AS lease`)).rows[0]
  if (!claim) return 'idle'
  let profile
  try {
    profile = await lookup(claim.subject, claim.guild, signal)
  } catch (error) {
    if (signal?.aborted) return 'idle'
    if (error instanceof GuildDirectoryError) {
      const failure = error.failure
      await recordDiscordProviderFailure(client, failure)
      if (failure.code === 'rate-limited') {
        await client.query(`INSERT INTO notification_provider_controls(provider,global_rate_limited_until)
          VALUES ('discord-member-profile',now()+$1*interval '1 second')
          ON CONFLICT(provider) DO UPDATE SET global_rate_limited_until=GREATEST(notification_provider_controls.global_rate_limited_until,EXCLUDED.global_rate_limited_until),updated_at=now()`,
        [Math.max(1, failure.retryAfterSeconds ?? 60)])
      }
    }
    // Keep the last verified profile and try this member on the next daily run.
    console.warn('Discord member profile lookup deferred.', error instanceof GuildDirectoryError ? error.failure.code : 'lookup')
  }
  if (signal?.aborted) return 'idle'
  const verified = profile?.subject === claim.subject ? profile : undefined
  await client.query(`UPDATE members m SET
      discord_profile_sync_after=${nextDiscordProfileDay},
      updated_at=CASE WHEN $6::text IS NOT NULL AND (m.display_name,m.profile_image_url) IS DISTINCT FROM ($6::text,$7::text) THEN now() ELSE m.updated_at END,
      display_name=COALESCE($6,m.display_name),profile_image_url=COALESCE($7,m.profile_image_url)
    FROM guild_workspaces w WHERE m.id=$1 AND m.workspace_id=$2 AND m.discord_subject=$3 AND m.status='active'
      AND w.id=m.workspace_id AND w.guild_id=$4 AND m.discord_profile_sync_after=$5::timestamptz`,
  [claim.id, claim.workspace, claim.subject, claim.guild, claim.lease, verified?.displayName ?? null, verified?.profileImageUrl ?? null])
  return 'processed'
}

// A number requests a delayed continuation. A longer provider outage is left for the next daily run.
export async function pollMemberProfiles(signal?: AbortSignal): Promise<number | undefined> {
  if (!process.env.DISCORD_BOT_TOKEN) return
  return withNotificationPool(async client => {
    while (!signal?.aborted) {
      const step = await refreshOneMemberProfile(client, signal)
      if (signal?.aborted) break
      if (step === 'idle') return
      if (step === 'processed') continue
      const seconds = Math.max(1, Math.ceil(step.waitSeconds))
      if (seconds > 900) return
      if (seconds > 5) return seconds
      try { await sleep(seconds * 1000, undefined, { signal }) }
      catch (error) { if (!signal?.aborted) throw error }
    }
    // Allow a claim interrupted during a Discord read to expire before the continuation.
    return 301
  })
}
