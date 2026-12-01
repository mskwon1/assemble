import { serveDiscordInteraction } from '../../src/modules/discord/endpoint.server.js'
import { maxInteractionBodyBytes } from '../../src/modules/discord/interactions.server.js'

export async function handleGatewayInteraction(event, deadline, signal) {
  signal.throwIfAborted()
  const raw = event.body ?? ''
  const tooLarge = event.isBase64Encoded
    ? raw.length > 4 * Math.ceil(maxInteractionBodyBytes / 3)
    : Buffer.byteLength(raw, 'utf8') > maxInteractionBodyBytes
  if (tooLarge) return { statusCode: 413, body: '' }
  const request = new Request(new URL(event.rawPath, process.env.BETTER_AUTH_URL), {
    method: 'POST', headers: event.headers, signal,
    body: event.isBase64Encoded ? Buffer.from(raw, 'base64') : raw,
  })
  const response = await serveDiscordInteraction(request, deadline)
  return { statusCode: response.status, headers: Object.fromEntries(response.headers), body: await response.text() }
}
