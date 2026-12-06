import type { PoolClient } from 'pg'

type Operation = 'dm' | 'recruitment_card' | 'scheduled_event' | 'channel_card' | 'recruitment_announcement'
type Outcome = 'retry' | 'attention' | 'recipient_unavailable'
type Report = { operation: Operation; outcome: Outcome; cause: string }
const pending = new WeakMap<PoolClient, Report[]>()
const knownCauses = new Set([
  'configuration', 'rate-limited', 'rate_limited', 'dm-blocked', 'unauthorized', 'forbidden', 'timeout', 'network',
  'server', 'not-found', 'not_configured', 'remote_deleted', 'cycle_limit', 'retry_limit', 'invalid_payload',
  'create_outcome_unknown', 'remote_mismatch', 'ownership_mismatch', 'channel_scope_invalid',
  'unsupported_kind', 'malformed-response', 'already_mapped', 'completion_fenced', 'marker_not_found',
  'multiple_marker_matches', 'guild_scope_changed', 'restore_not_available', 'adopt_target_required',
])

function publish(report: Report) {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) process.stdout.write(JSON.stringify({
    event: 'discord_work', ...report, release: process.env.ASSEMBLE_RELEASE ?? 'development',
  }) + '\n')
}
export function discordOutcome(client: PoolClient, operation: Operation, outcome: Outcome, cause?: string) {
  const report = { operation, outcome, cause: cause && knownCauses.has(cause) ? cause : 'other' }
  const batch = pending.get(client)
  if (batch) batch.push(report)
  else publish(report)
}

export async function transaction<T>(client: PoolClient, operation: () => Promise<T>): Promise<T> {
  await client.query('BEGIN')
  const reports: Report[] = []
  pending.set(client, reports)
  let result: T
  try {
    result = await operation()
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally { pending.delete(client) }
  for (const report of reports) publish(report)
  return result
}
