import { AsyncLocalStorage } from 'node:async_hooks'
import { channel } from 'node:diagnostics_channel'

const current = new AsyncLocalStorage()
const causes = new Map([
  ['ERR_MODULE_NOT_FOUND', 'module_unavailable'], ['ETIMEDOUT', 'upstream_timeout'], ['ECONNREFUSED', 'connection_refused'], ['ECONNRESET', 'connection_reset'],
  ['53300', 'db_connections'], ['57014', 'db_timeout'], ['57P01', 'db_shutdown'], ['40001', 'db_serialization'],
  ['40P01', 'db_deadlock'], ['23505', 'db_unique'], ['23503', 'db_reference'], ['08P01', 'db_protocol'],
  ['ENOTFOUND', 'dns_failure'], ['AbortError', 'aborted'], ['TimeoutError', 'timeout'], ['TypeError', 'type_error'],
])
function causeOf(error) {
  for (let depth = 0; error && depth < 5; depth++, error = error.cause) {
    const code = causes.get(error.code) ?? causes.get(error.name)
    if (code) return code
  }
  return 'unclassified'
}
channel('assemble.request-diagnostic').subscribe(({ operation, error }) => {
  const state = current.getStore()
  if (!state) return
  if (operation) state.operation = operation
  if (error) state.cause = causeOf(error)
})

// Nitro and authentication libraries can log raw exception messages before returning a response.
if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
  for (const level of ['error', 'warn']) {
    const original = console[level].bind(console)
    console[level] = (...args) => {
      const state = current.getStore()
      if (!state) return original(...args)
      if (level === 'error') state.cause ??= causeOf(args.find(arg => arg instanceof Error))
      return original('Application ' + level + ' during web request')
    }
  }
}

const fixedRoutes = new Set(['/', '/login', '/install', '/guide', '/calendar', '/settings', '/games', '/parties/new', '/me/parties',
  '/status', '/notifications/confirm', '/admin/invitations', '/admin/discord-events', '/admin/discord-channel-status',
  '/api/discord/interactions', '/api/auth/callback/discord', '/api/auth/sign-in/social', '/api/auth/get-session', '/api/auth/sign-out'])
export function routeTemplate(path) {
  if (fixedRoutes.has(path)) return path
  if (path.startsWith('/api/auth/')) return '/api/auth/*'
  if (path.startsWith('/_serverFn/')) return 'server_function'
  if (path.startsWith('/invite/')) return '/invite/:token'
  if (path.startsWith('/parties/')) return '/parties/:event'
  return 'unmatched'
}

export function observeWeb(event, invoke) {
  const state = { operation: routeTemplate(event.rawPath || ''), cause: undefined }
  const id = event.requestContext?.requestId
  const requestId = typeof id === 'string' && /^[A-Za-z0-9_+=/-]{8,64}$/.test(id) ? id : undefined
  function report(status, cause) {
    process.stdout.write(JSON.stringify({ event: 'api_error', operation: state.operation, status, cause, requestId,
      release: process.env.ASSEMBLE_RELEASE ?? 'development' }) + '\n')
  }
  return current.run(state, async () => {
    try {
      const result = await invoke()
      const status = Number(result.statusCode)
      if (status >= 400 || state.cause) report(status, state.cause ?? (status >= 500 ? 'server_response' : 'client_response'))
      return result
    } catch (error) {
      report(500, state.cause ?? causeOf(error))
      // The Lambda runtime logs uncaught exceptions, including their message. Preserve invocation failure.
      const failure = new Error('Web invocation failed')
      if (causes.has(error?.code)) failure.code = error.code
      throw failure
    }
  })
}
