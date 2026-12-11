import { AsyncLocalStorage } from 'node:async_hooks'
import { channel } from 'node:diagnostics_channel'
import { causeOf, safeErrorCode, writeDiagnostic } from '../../src/observability/failure.server.js'
import { isRejection, type Rejection } from '../../src/observability/request.server.js'

type State = { operation: string; cause?: string; rejection?: Rejection }
const current = new AsyncLocalStorage<State>()

function remember(state: State, error: unknown) {
  const cause = causeOf(error)
  if (!state.cause || state.cause === 'unclassified' || (state.cause === 'type_error' && cause !== 'unclassified')) state.cause = cause
}

channel('assemble.request-diagnostic').subscribe(message => {
  const state = current.getStore()
  if (!state || !message || typeof message !== 'object') return
  try {
    const { operation, rejection, error } = message as { operation?: unknown; rejection?: unknown; error?: unknown }
    if (typeof operation === 'string' && /^[a-zA-Z][a-zA-Z0-9]{0,79}$/.test(operation)) state.operation = operation
    if (isRejection(rejection)) state.rejection = rejection
    if ('error' in message) remember(state, error)
  } catch { /* diagnostics_channel rethrows subscriber exceptions outside the request. */ }
})

// Nitro and authentication libraries can log raw exception messages before returning a response.
if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
  for (const level of ['error', 'warn'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      const state = current.getStore()
      if (!state) return original(...args)
      try {
        if (level === 'error') remember(state, args.find(arg => arg instanceof Error))
        original('Application ' + level + ' during web request')
      } catch { /* Keep failures in the diagnostic path isolated. */ }
    }
  }
}

const fixedRoutes = new Set(['/', '/login', '/install', '/guide', '/calendar', '/settings', '/games', '/parties/new', '/me/parties',
  '/status', '/notifications/confirm', '/admin/invitations', '/admin/discord-events', '/admin/discord-channel-status',
  '/api/discord/interactions', '/api/auth/callback/discord', '/api/auth/sign-in/social', '/api/auth/get-session', '/api/auth/sign-out'])
export function routeTemplate(path: string) {
  if (fixedRoutes.has(path)) return path
  if (path.startsWith('/api/auth/')) return '/api/auth/*'
  if (path.startsWith('/_serverFn/')) return 'server_function'
  if (path.startsWith('/invite/')) return '/invite/:token'
  if (path.startsWith('/parties/')) return '/parties/:event'
  return 'unmatched'
}

type GatewayEvent = { rawPath?: string; requestContext?: { requestId?: string } }

export function observeWeb<T extends { statusCode: number }>(event: GatewayEvent, invoke: () => Promise<T>): Promise<T> {
  const state: State = { operation: routeTemplate(event.rawPath || '') }
  const id = event.requestContext?.requestId
  const requestId = typeof id === 'string' && /^[A-Za-z0-9_+=/-]{8,64}$/.test(id) ? id : undefined
  function report(status: number) {
    // A late Discord transaction can lose the deadline race. Only the final 403 is a refusal.
    const expectedStatus = state.rejection?.startsWith('auth_') ? 302 : state.rejection?.startsWith('discord_') ? 403 : 200
    const rejection = status === expectedStatus ? state.rejection : undefined
    const category = rejection ? 'rejection' : status >= 500 || state.cause ? 'system' : 'client'
    const cause = rejection ?? state.cause ?? (status >= 500 ? 'server_response' : 'client_response')
    writeDiagnostic({ event: 'api_error', operation: state.operation, status, category, cause, requestId })
  }
  return current.run(state, async () => {
    try {
      const result = await invoke()
      const status = Number(result.statusCode)
      if (status >= 400 || state.cause || state.rejection) report(status)
      return result
    } catch (error) {
      remember(state, error)
      report(500)
      // The Lambda runtime logs uncaught exceptions, including their message. Preserve invocation failure.
      const failure = new Error('Web invocation failed')
      const code = safeErrorCode(error)
      if (code) Object.assign(failure, { code })
      throw failure
    }
  })
}
