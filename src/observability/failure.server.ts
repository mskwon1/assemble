// Only fixed labels leave this module. In particular, never log the URL in a fetch error.
const codes = new Map<string, string>([
  ['ERR_MODULE_NOT_FOUND', 'module_unavailable'], ['ERR_INVALID_URL', 'invalid_url'],
  ['ETIMEDOUT', 'upstream_timeout'], ['ECONNREFUSED', 'connection_refused'], ['ECONNRESET', 'connection_reset'],
  ['ENOTFOUND', 'dns_failure'], ['EAI_AGAIN', 'dns_temporary'], ['EPIPE', 'broken_pipe'],
  ['ENETUNREACH', 'network_unreachable'], ['EHOSTUNREACH', 'host_unreachable'],
  ['UND_ERR_CONNECT_TIMEOUT', 'connect_timeout'], ['UND_ERR_HEADERS_TIMEOUT', 'headers_timeout'],
  ['UND_ERR_BODY_TIMEOUT', 'body_timeout'], ['UND_ERR_SOCKET', 'socket_error'],
  ['CERT_HAS_EXPIRED', 'tls_expired'], ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'tls_unverified'],
  ['53300', 'db_connections'], ['57014', 'db_timeout'], ['57P01', 'db_shutdown'], ['57P03', 'db_unavailable'],
  ['40001', 'db_serialization'], ['40P01', 'db_deadlock'], ['55P03', 'db_lock'],
  ['23505', 'db_unique'], ['23503', 'db_reference'], ['23502', 'db_not_null'], ['23514', 'db_check'],
  ['08P01', 'db_protocol'], ['08006', 'db_connection'], ['28P01', 'db_auth'], ['42501', 'db_permission'],
  ['22P02', 'db_invalid_input'], ['42P01', 'db_missing_table'], ['42703', 'db_missing_column'],
])
const names = new Map<string, string>([
  ['AbortError', 'aborted'], ['TimeoutError', 'timeout'], ['TypeError', 'type_error'],
  ['SyntaxError', 'syntax_error'], ['RangeError', 'range_error'], ['ReferenceError', 'reference_error'],
  ['ZodError', 'input_validation'], ['ParameterNotFound', 'config_missing'], ['AccessDeniedException', 'config_denied'],
])
const messages = new Map<string, string>([
  ['Discord membership lookup failed.', 'auth_discord_lookup_failed'],
  ['Discord server configuration is unavailable.', 'auth_discord_lookup_failed'],
  ['Discord member identity does not match.', 'auth_discord_lookup_failed'],
  ['Connection terminated unexpectedly', 'db_disconnected'], ['Connection terminated', 'db_disconnected'],
  ['timeout exceeded when trying to connect', 'db_connect_timeout'], ['Query read timeout', 'db_timeout'],
  ['Invalid runtime configuration JSON', 'config_invalid'],
  ['로그인이 필요합니다.', 'login_required'], ['요청 형식이 올바르지 않습니다.', 'invalid_request'],
])

function messageCause(message: unknown) {
  if (typeof message !== 'string') return
  // These TanStack exceptions precede function middleware and include a dynamic ID.
  if (message.startsWith('Server function info not found for ')) return 'server_function_unknown'
  if (message.startsWith('Server function module not resolved for ')) return 'server_function_module'
  if (message.startsWith('Server function module export not resolved for serverFn ID: ')) return 'server_function_export'
  if (/^Steam (?:Korean price|game list|current-player) request failed \(5\d\d\)\.$/.test(message)) return 'steam_http_5xx'
  if (/^Steam (?:Korean price|game list|current-player) request failed \(4\d\d\)\.$/.test(message)) return 'steam_http_4xx'
  if (/^Steam (?:store |returned |current-player response |game page )/.test(message)) return 'steam_response'
  return messages.get(message)
}

export function safeErrorCode(error: unknown): string | undefined {
  try {
    if (error && typeof error === 'object' && 'code' in error) {
      const code = error.code
      if (typeof code === 'string' && codes.has(code)) return code
    }
  } catch { /* Ignore a throwing getter. */ }
}

export function causeOf(error: unknown): string {
  let fallback: string | undefined
  try {
    for (let depth = 0; error && typeof error === 'object' && depth < 5; depth++) {
      const item = error as { name?: unknown; message?: unknown; cause?: unknown }
      const code = safeErrorCode(item)
      if (code) return codes.get(code)!
      const message = messageCause(item.message)
      if (message) return message
      if (typeof item.name === 'string') fallback ??= names.get(item.name)
      error = item.cause
    }
  } catch { /* A library exception may have throwing getters. */ }
  return fallback ?? 'unclassified'
}

type Diagnostic =
  | { event: 'api_error'; operation: string; status: number; category: 'rejection' | 'system' | 'client'; cause: string; requestId?: string }
  | { event: 'steam_work'; operation: 'price' | 'catalog' | 'popularity'; outcome: 'failed'; cause: string }

export function writeDiagnostic(record: Diagnostic) {
  try {
    process.stdout.write(JSON.stringify({ ...record, release: process.env.ASSEMBLE_RELEASE ?? 'development' }) + '\n')
  } catch { /* Diagnostics must not change the application response or retry decision. */ }
}
