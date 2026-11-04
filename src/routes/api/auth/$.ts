import { createFileRoute } from '@tanstack/react-router'
import { createServerOnlyFn } from '@tanstack/react-start'

async function handleAuth(request: Request): Promise<Response> {
  try {
    return await handleAuthOnServer(request)
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'BETTER_AUTH_SECRET is required.') {
      return Response.json({ error: 'Authentication is unavailable.' }, { status: 503 })
    }
    throw error
  }
}

const handleAuthOnServer = createServerOnlyFn(async (request: Request) => {
  const { getAuth } = await import('../../../modules/identity/auth.js')
  return getAuth().handler(request)
})

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => handleAuth(request!),
      POST: ({ request }) => handleAuth(request!),
    },
  },
})
