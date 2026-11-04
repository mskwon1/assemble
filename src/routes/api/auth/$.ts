import { createFileRoute } from '@tanstack/react-router'
import { getAuth } from '../../../modules/identity/auth.js'

async function handleAuth(request: Request): Promise<Response> {
  try {
    return await getAuth().handler(request)
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'BETTER_AUTH_SECRET is required.') {
      return Response.json({ error: 'Authentication is unavailable.' }, { status: 503 })
    }
    throw error
  }
}

export const Route = createFileRoute('/api/auth/$')({
  server: {
    handlers: {
      GET: ({ request }) => handleAuth(request!),
      POST: ({ request }) => handleAuth(request!),
    },
  },
})
