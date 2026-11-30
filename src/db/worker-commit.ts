import { channel } from 'node:diagnostics_channel'
import type { PoolClient } from 'pg'

const workerChanges = channel('game-schedule.worker-commit')

/** The HTTP Lambda listens during a request. The database retains all pending work. */
export async function commitWorkerChanges(client: PoolClient): Promise<void> {
  await client.query('COMMIT')
  workerChanges.publish(undefined)
}
