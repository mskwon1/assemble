import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'

const handleInteractionOnServer = createServerOnlyFn(async (request: Request) => {
  const { handleDiscordInteraction } = await import('../../../modules/discord/interactions.server.js')
  return handleDiscordInteraction({ request })
})

export const Route = createFileRoute('/api/discord/interactions')({
  server: { handlers: { POST: ({ request }) => handleInteractionOnServer(request!) } },
})
