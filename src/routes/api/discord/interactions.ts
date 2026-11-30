import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'

const handleInteractionOnServer = createServerOnlyFn(async (request: Request) => {
  const [{ handleDiscordInteraction }, commands] = await Promise.all([
    import('../../../modules/discord/interactions.server.js'),
    import('../../../modules/discord/commands/production.server.js'),
  ])
  const deadline = request.headers.get('x-hamyeonhaji-ack-deadline')
  const remaining = deadline ? Math.min(2500, Number(deadline) - Date.now()) : 2500
  if (!Number.isFinite(remaining) || remaining <= 0) return new Response(null, { status: 503 })
  return handleDiscordInteraction({ request, acknowledgementTimeoutMilliseconds: remaining, allowedCommands: commands.productionInteractionCommands, componentPurposes: commands.productionComponentPurposes, statusComponentPurposes: commands.productionStatusComponentPurposes, autocompleteRegistry: commands.productionInteractionAutocompleteRegistry })
})

export const Route = createFileRoute('/api/discord/interactions')({
  server: { handlers: { POST: ({ request }) => handleInteractionOnServer(request!) } },
})
