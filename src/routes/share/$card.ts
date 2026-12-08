import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/share/$card')({
  server: { handlers: {
    GET: async ({ params }) => (await import('../../modules/discord/share-image.server')).shareImageResponse(params.card, false),
    HEAD: async ({ params }) => (await import('../../modules/discord/share-image.server')).shareImageResponse(params.card, true),
  } },
})
