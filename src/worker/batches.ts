import { productionNotificationRegistry, runNotificationBatch, withNotificationPool } from '../modules/notifications/service.js'
import { publishRecruitmentAnnouncements } from '../modules/discord/recruitment-announcements.server.js'
import { syncRecruitmentCards } from '../modules/notifications/recruitment-cards.server.js'
import { runDiscordInteractionBatch } from '../modules/discord/interactions.server.js'
import { productionInteractionRegistry, productionInteractionStatusRegistry } from '../modules/discord/commands/production.server.js'
import { createDiscordClient } from '../modules/notifications/discord-client.js'
import { refreshWorkspaceName } from '../modules/discord/guild-members.server.js'

export function pollNotificationsAndCards(signal?: AbortSignal): Promise<number> {
  return withNotificationPool(async (client) => {
    const sent = await runNotificationBatch({ client, registry: productionNotificationRegistry, signal })
    await publishRecruitmentAnnouncements(client, undefined, signal)
    await syncRecruitmentCards(client, undefined, signal)
    await refreshWorkspaceName(client, signal)
    return sent
  })
}

export function pollInteractions(signal?: AbortSignal): Promise<number> {
  const client = createDiscordClient()
  return runDiscordInteractionBatch({
    signal, registry: productionInteractionRegistry, statusRegistry: productionInteractionStatusRegistry,
    sourceMessageUpdater: client.clearMessageComponents ? { clearMessageComponents: client.clearMessageComponents } : undefined,
  })
}
