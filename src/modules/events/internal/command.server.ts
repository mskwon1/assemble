import { Pool, type PoolClient } from 'pg'
import { commitWorkerChanges } from '../../../db/worker-commit.js'
import { databaseUrlFromEnvironment } from '../../../db/database-url.js'

const commandIdPattern = /^[A-Za-z0-9_:-]{1,128}$/

export class EventError extends Error {}
export type EventCommandContext = { readonly actorMemberId: string; readonly client?: PoolClient }

export function requireCommandId(commandId: string): void { if (!commandIdPattern.test(commandId)) throw new EventError('Command ID is invalid.') }
function appPool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }
async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> { const pool = appPool(); const client = await pool.connect(); try { return await operation(client) } finally { client.release(); await pool.end() } }
async function transaction<T>(client: PoolClient, operation: () => Promise<T>, notify: boolean): Promise<T> {
  await client.query('BEGIN')
  try {
    const result = await operation()
    if (notify) await commitWorkerChanges(client)
    else await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  }
}
export async function withEventTransaction<T>(context: EventCommandContext, operation: (client: PoolClient) => Promise<T>): Promise<T> { return context.client ? operation(context.client) : withPool((client) => transaction(client, () => operation(client), true)) }
export async function withEventRead<T>(context: EventCommandContext, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return context.client ? operation(context.client) : withPool(client => transaction(client, () => operation(client), false))
}
export async function activeMember(client: PoolClient, memberId: string): Promise<void> { const row = await client.query("SELECT 1 FROM members WHERE id=$1 AND status='active' FOR KEY SHARE", [memberId]); if (row.rowCount !== 1) throw new EventError('An active member is required.') }
export function stablePayload(value: Record<string, unknown>): string { return JSON.stringify(value) }
export async function existingCommand<TResult>(client: PoolClient, context: EventCommandContext, commandId: string, kind: string, payload: string): Promise<TResult | undefined> {
  requireCommandId(commandId)
  await activeMember(client, context.actorMemberId)
  const existing = await client.query<{ readonly kind: string; readonly normalizedPayload: string; readonly result: string }>('SELECT kind, normalized_payload AS "normalizedPayload", result FROM event_commands WHERE actor_member_id=$1 AND command_id=$2 FOR UPDATE', [context.actorMemberId, commandId])
  if (existing.rowCount) { const row = existing.rows[0]!; if (row.kind !== kind || row.normalizedPayload !== payload) throw new EventError('Command ID was reused with different input.'); return JSON.parse(row.result) as TResult }
  const claimed = await client.query('INSERT INTO event_commands (actor_member_id,command_id,kind,normalized_payload,result) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (actor_member_id,command_id) DO NOTHING', [context.actorMemberId, commandId, kind, payload, '{}'])
  if (claimed.rowCount) return undefined
  const concurrent = await client.query<{ readonly kind: string; readonly normalizedPayload: string; readonly result: string }>('SELECT kind, normalized_payload AS "normalizedPayload", result FROM event_commands WHERE actor_member_id=$1 AND command_id=$2 FOR UPDATE', [context.actorMemberId, commandId])
  const row = concurrent.rows[0]
  if (!row || row.kind !== kind || row.normalizedPayload !== payload) throw new EventError('Command ID was reused with different input.')
  return JSON.parse(row.result) as TResult
}
export async function saveResult<TResult>(client: PoolClient, actorMemberId: string, commandId: string, result: TResult): Promise<void> { await client.query('UPDATE event_commands SET result=$3 WHERE actor_member_id=$1 AND command_id=$2', [actorMemberId, commandId, JSON.stringify(result)]) }
