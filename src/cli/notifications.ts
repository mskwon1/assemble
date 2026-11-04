import { productionNotificationRegistry, requeueBlockedNotification, withNotificationPool, resetDiscordProviderControl } from '../modules/notifications/service.js'

async function run(): Promise<void> {
  if (process.argv[2] === 'reset-provider') {
    await withNotificationPool(resetDiscordProviderControl)
    process.stdout.write('Discord provider control reset.\n')
  } else if (process.argv[2] === 'requeue' && process.argv[3]) {
    const requeued = await withNotificationPool((client) => requeueBlockedNotification(client, process.argv[3]!, productionNotificationRegistry))
    process.stdout.write(requeued ? 'Notification requeued.\n' : 'Notification is not eligible for requeue.\n')
  } else throw new Error('Usage: notifications reset-provider | requeue <notification-id>')
}

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Notification command failed.'}\n`)
  process.exitCode = 1
})
