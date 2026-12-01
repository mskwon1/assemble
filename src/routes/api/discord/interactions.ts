import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'

const handleInteractionOnServer = createServerOnlyFn(async (request: Request) => {
  const deadline = Date.now() + 2500
  const { serveDiscordInteraction } = await import('../../../modules/discord/endpoint.server.js')
  return serveDiscordInteraction(request, deadline)
})

export const Route = createFileRoute('/api/discord/interactions')({
  server: { handlers: { POST: ({ request }) => handleInteractionOnServer(request!) } },
})
