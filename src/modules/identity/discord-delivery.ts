import { createHash, randomBytes } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { commitWorkerChanges } from '../../db/worker-commit.js'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { createDiscordClient, type DiscordDeliveryFailure } from '../notifications/discord-client.js'
import { discordProviderBlocked, recordDiscordProviderFailure, withNotificationPool } from '../notifications/service.js'
import { IdentityError } from './service.js'

const challengeLifetimeMilliseconds = 30 * 60 * 1000

export type { DiscordDeliveryFailure } from '../notifications/discord-client.js'

export type DiscordReadiness = {
  readonly status: 'awaiting-consent' | 'ready' | 'delivery-failed'
  readonly nudgePending?: boolean
  readonly consentedAt?: string
  readonly confirmedAt?: string
  readonly deliveryFailure?: DiscordDeliveryFailure
}

type LiveChallenge = { readonly id: string; readonly generation: number; readonly recipientId: string; readonly token: string }

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function applicationPool(): Pool {
  return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) })
}

async function withClient<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = applicationPool()
  const client = await pool.connect()
  try {
    return await operation(client)
  } finally {
    client.release()
    await pool.end()
  }
}

async function transaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return withClient(async (client) => {
    await client.query('BEGIN')
    try {
      const result = await operation(client)
      await commitWorkerChanges(client)
      return result
    } catch (error: unknown) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}

async function assertActiveMember(client: PoolClient, memberId: string): Promise<{ readonly discordSubject: string }> {
  const member = await client.query<{ readonly discordSubject: string }>(
    "SELECT discord_subject AS \"discordSubject\" FROM members WHERE id = $1 AND status = 'active' FOR UPDATE",
    [memberId],
  )
  if (member.rowCount !== 1) throw new IdentityError('An active member is required.')
  return member.rows[0]!
}

export async function setDiscordConsent(memberId: string, consented: boolean): Promise<DiscordReadiness> {
  return transaction(client => changeDiscordConsent(client, memberId, consented))
}

export async function offerDiscordConsent(client: PoolClient, memberId: string): Promise<{ dmNudge?: true }> {
  const row = await client.query(`INSERT INTO discord_delivery_preferences(member_id,nudge_pending)
    VALUES ($1,true) ON CONFLICT(member_id) DO NOTHING RETURNING member_id`, [memberId])
  return row.rowCount ? { dmNudge: true } : {}
}

export async function answerDiscordNudge(memberId: string, enable: boolean): Promise<DiscordReadiness> {
  return transaction(client => changeDiscordConsent(client, memberId, enable, true))
}

export async function changeDiscordConsent(client: PoolClient, memberId: string, consented: boolean, pendingOnly = false): Promise<DiscordReadiness> {
  await assertActiveMember(client, memberId)
  const current = (await client.query<{ consent_at: Date | null; nudge_pending: boolean }>(
    'SELECT consent_at,nudge_pending FROM discord_delivery_preferences WHERE member_id=$1 FOR UPDATE', [memberId])).rows[0]
  if (pendingOnly && !current?.nudge_pending) return readinessWithClient(client, memberId)
  if (Boolean(current?.consent_at) !== consented) {
    await client.query(`INSERT INTO discord_delivery_preferences(member_id,generation,consent_at) VALUES ($1,1,CASE WHEN $2 THEN now() END)
      ON CONFLICT(member_id) DO UPDATE SET generation=discord_delivery_preferences.generation+1,consent_at=EXCLUDED.consent_at,
      confirmed_at=NULL,nudge_pending=false,delivery_failure_code=NULL,delivery_failure_retry_after_seconds=NULL,delivery_attempted_at=NULL,updated_at=now()`,
    [memberId, consented])
    await client.query('UPDATE discord_delivery_challenges SET consumed_at=now() WHERE member_id=$1 AND consumed_at IS NULL', [memberId])
  } else if (current?.nudge_pending) {
    await client.query('UPDATE discord_delivery_preferences SET nudge_pending=false,updated_at=now() WHERE member_id=$1', [memberId])
  }
  return readinessWithClient(client, memberId)
}

export async function getDiscordReadiness(memberId: string): Promise<DiscordReadiness> {
  return withClient(async (client) => {
    await assertActiveMember(client, memberId)
    return readinessWithClient(client, memberId)
  })
}

async function readinessWithClient(client: PoolClient, memberId: string): Promise<DiscordReadiness> {
  const preference = await client.query<{ nudgePending: boolean; readonly consentAt: Date | null; readonly confirmedAt: Date | null; readonly failureCode: DiscordDeliveryFailure['code'] | null; readonly retryAfterSeconds: number | null }>('SELECT nudge_pending AS "nudgePending", consent_at AS "consentAt", confirmed_at AS "confirmedAt", delivery_failure_code AS "failureCode", delivery_failure_retry_after_seconds AS "retryAfterSeconds" FROM discord_delivery_preferences WHERE member_id = $1', [memberId])
  if (preference.rowCount === 0) return { status: 'awaiting-consent' }
  const row = preference.rows[0]!
  const consentAt = row.consentAt
  if (!consentAt) return { status: 'awaiting-consent', ...(row.nudgePending ? { nudgePending: true } : {}) }
  const consentedAt = consentAt.toISOString()
  if (row.failureCode) return { status: 'delivery-failed', consentedAt, deliveryFailure: { code: row.failureCode, ...(row.retryAfterSeconds === null ? {} : { retryAfterSeconds: row.retryAfterSeconds }) } }
  return { status: 'ready', consentedAt, ...(row.confirmedAt ? { confirmedAt: row.confirmedAt.toISOString() } : {}) }
}

export async function sendDiscordTestMessage(input: { readonly confirmationUrl: (token: string) => string; readonly memberId: string }): Promise<DiscordReadiness> {
  const challenge = await createChallenge(input.memberId)
  const blocked = await withNotificationPool(discordProviderBlocked)
  const sent = blocked ? { ok: false as const, failure: blocked } : await createDiscordClient().sendTestMessage({ recipientId: challenge.recipientId, confirmationUrl: input.confirmationUrl(challenge.token) })
  if (!sent.ok) await withNotificationPool(async (client) => recordDiscordProviderFailure(client, sent.failure))
  if (!sent.ok) await recordDeliveryFailure({ memberId: input.memberId, challengeId: challenge.id, generation: challenge.generation, failure: sent.failure })
  return getDiscordReadiness(input.memberId)
}

async function createChallenge(memberId: string): Promise<LiveChallenge> {
  return transaction(async (client) => {
    const member = await assertActiveMember(client, memberId)
    const preference = await client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id = $1 AND consent_at IS NOT NULL FOR UPDATE', [memberId])
    if (preference.rowCount !== 1) throw new IdentityError('Discord consent is required.')
    const token = randomBytes(32).toString('base64url')
    await client.query('UPDATE discord_delivery_challenges SET consumed_at = now() WHERE member_id = $1 AND consumed_at IS NULL', [memberId])
    const challenge = await client.query<{ readonly id: string }>('INSERT INTO discord_delivery_challenges (member_id, generation, token_hash, expires_at) VALUES ($1, $2, $3, $4) RETURNING id', [memberId, preference.rows[0]!.generation, hashToken(token), new Date(Date.now() + challengeLifetimeMilliseconds)])
    await client.query('UPDATE discord_delivery_preferences SET delivery_failure_code = NULL, delivery_failure_retry_after_seconds = NULL, delivery_attempted_at = now(), updated_at = now() WHERE member_id = $1 AND generation = $2', [memberId, preference.rows[0]!.generation])
    return { id: challenge.rows[0]!.id, generation: preference.rows[0]!.generation, recipientId: member.discordSubject, token }
  })
}

async function recordDeliveryFailure(input: { readonly challengeId: string; readonly failure: DiscordDeliveryFailure; readonly generation: number; readonly memberId: string }): Promise<void> {
  await transaction(async (client) => {
    await assertActiveMember(client, input.memberId)
    const retryAfterSeconds = input.failure.retryAfterSeconds === undefined ? null : Math.ceil(input.failure.retryAfterSeconds)
    const updated = await client.query(`UPDATE discord_delivery_preferences SET delivery_failure_code = $2, delivery_failure_retry_after_seconds = $3, delivery_attempted_at = now(), updated_at = now() WHERE member_id = $1 AND generation = $4 AND EXISTS (SELECT 1 FROM discord_delivery_challenges WHERE id = $5 AND member_id = $1 AND generation = $4 AND consumed_at IS NULL)`, [input.memberId, input.failure.code, retryAfterSeconds, input.generation, input.challengeId])
    if (updated.rowCount === 1) await client.query('UPDATE discord_delivery_challenges SET consumed_at = now() WHERE id = $1 AND member_id = $2 AND generation = $3 AND consumed_at IS NULL', [input.challengeId, input.memberId, input.generation])
  })
}

export async function confirmDiscordTestMessage(input: { readonly memberId: string; readonly token: string }): Promise<DiscordReadiness> {
  return transaction(async (client) => {
    await assertActiveMember(client, input.memberId)
    const preference = await client.query<{ readonly generation: number }>('SELECT generation FROM discord_delivery_preferences WHERE member_id = $1 AND consent_at IS NOT NULL FOR UPDATE', [input.memberId])
    if (preference.rowCount !== 1) throw new IdentityError('Discord confirmation is unavailable.')
    const challenge = await client.query('SELECT 1 FROM discord_delivery_challenges WHERE member_id = $1 AND generation = $2 AND token_hash = $3 AND consumed_at IS NULL AND expires_at > now() FOR UPDATE', [input.memberId, preference.rows[0]!.generation, hashToken(input.token)])
    if (challenge.rowCount !== 1) throw new IdentityError('Discord confirmation is unavailable.')
    await client.query('UPDATE discord_delivery_preferences SET confirmed_at = now(), delivery_failure_code = NULL, delivery_failure_retry_after_seconds = NULL, updated_at = now() WHERE member_id = $1 AND generation = $2 AND consent_at IS NOT NULL', [input.memberId, preference.rows[0]!.generation])
    await client.query('UPDATE discord_delivery_challenges SET consumed_at = now() WHERE member_id = $1 AND generation = $2 AND token_hash = $3 AND consumed_at IS NULL', [input.memberId, preference.rows[0]!.generation, hashToken(input.token)])
    return readinessWithClient(client, input.memberId)
  })
}
