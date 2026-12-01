import { handleDiscordInteraction } from './interactions.server.js'
import {
  productionComponentPurposes, productionInteractionAutocompleteRegistry,
  productionInteractionCommands, productionStatusComponentPurposes,
} from './commands/production.server.js'

export function serveDiscordInteraction(request: Request, deadline: number): Promise<Response> {
  const remaining = Math.min(2500, deadline - Date.now())
  if (!Number.isFinite(remaining) || remaining <= 0) return Promise.resolve(new Response(null, { status: 503 }))
  return handleDiscordInteraction({
    request,
    acknowledgementTimeoutMilliseconds: remaining,
    allowedCommands: productionInteractionCommands,
    componentPurposes: productionComponentPurposes,
    statusComponentPurposes: productionStatusComponentPurposes,
    autocompleteRegistry: productionInteractionAutocompleteRegistry,
  })
}
