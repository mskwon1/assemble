import { enrollmentFlowHeader, partyEntryHeader } from '../../lib/enrollment.js'

const validState = /^[A-Za-z0-9_-]{32}$/
const stateCookies = ['better-auth.state', '__Secure-better-auth.state'] as const

function renameResponseCookie(response: Response, from: string, to: string): Response {
  const cookies = response.headers.getSetCookie()
  if (!cookies.some(cookie => cookie.startsWith(from + '='))) return response
  const headers = new Headers(response.headers)
  headers.delete('set-cookie')
  for (const cookie of cookies) headers.append('set-cookie', cookie.startsWith(from + '=') ? to + cookie.slice(from.length) : cookie)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

// Keep Better Auth's signed state cookie for each invitation or party tab.
// The SDK still validates the signature, the cookie-to-state match and the one-time DB record.
export async function handleOAuthCookies(request: Request, handler: (request: Request) => Promise<Response>): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === 'GET' && url.pathname.endsWith('/callback/discord')) {
    const state = url.searchParams.get('state')
    if (state && validState.test(state)) {
      const cookies = request.headers.get('cookie')?.split(';').map(cookie => cookie.trim()) ?? []
      for (const base of stateCookies) {
        const name = base + '.' + state
        const scoped = cookies.find(cookie => cookie.startsWith(name + '='))
        if (!scoped) continue
        const headers = new Headers(request.headers)
        const remaining = cookies.filter(cookie => !cookie.startsWith(base + '=') && !cookie.startsWith(name + '='))
        headers.set('cookie', [...remaining, base + scoped.slice(name.length)].join('; '))
        return renameResponseCookie(await handler(new Request(url, { headers, signal: request.signal })), base, name)
      }
    }
  }
  const response = await handler(request)
  if (request.method !== 'POST' || !url.pathname.endsWith('/sign-in/social') || !response.ok ||
      !(request.headers.has(enrollmentFlowHeader) || request.headers.has(partyEntryHeader))) return response
  const body = await response.clone().json() as { url?: string }
  const state = body.url && new URL(body.url).searchParams.get('state')
  const base = stateCookies.find(name => response.headers.getSetCookie().some(cookie => cookie.startsWith(name + '=')))
  if (!state || !validState.test(state) || !base) throw new Error('Missing OAuth state binding.')
  return renameResponseCookie(response, base, base + '.' + state)
}
