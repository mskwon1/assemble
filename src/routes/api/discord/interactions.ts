import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'

const handleInteractionOnServer = createServerOnlyFn(async (request: Request) => {
  const [{ handleDiscordInteraction }, commands] = await Promise.all([
    import('../../../modules/discord/interactions.server.js'),
    import('../../../modules/discord/commands/production.server.js'),
  ])
  return handleDiscordInteraction({ request, allowedCommands: commands.productionInteractionCommands, componentPurposes: commands.productionComponentPurposes, statusComponentPurposes: commands.productionStatusComponentPurposes, autocompleteRegistry: commands.productionInteractionAutocompleteRegistry })
})

export const Route = createFileRoute('/api/discord/interactions')({
  server: { handlers: { POST: ({ request }) => handleInteractionOnServer(request!) } },
})
