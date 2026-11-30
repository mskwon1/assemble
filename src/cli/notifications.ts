import { workspaceNumber } from '../lib/workspace.js'
import { requeueBlockedNotification, withNotificationPool, resetDiscordProviderControl } from '../modules/notifications/service.js'

async function run(): Promise<void> {
  const [command, scope, notificationId] = process.argv.slice(2)
  const workspaceId = workspaceNumber(scope)
  if (command === 'reset-provider') {
    await withNotificationPool(resetDiscordProviderControl)
    process.stdout.write('Discord provider control reset.\n')
  } else if (command === 'requeue' && notificationId && workspaceId) {
    const requeued = await withNotificationPool((client) => requeueBlockedNotification(client, workspaceId, notificationId))
    process.stdout.write(requeued ? 'Notification requeued.\n' : 'Notification is not eligible for requeue.\n')
  } else throw new Error('Usage: notifications reset-provider | requeue <workspace-id> <notification-id>')
}

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Notification command failed.'}\n`)
  process.exitCode = 1
})
