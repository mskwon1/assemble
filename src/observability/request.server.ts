import { channel } from 'node:diagnostics_channel'

const diagnostics = channel('assemble.request-diagnostic')

// ServerFnMeta.name is emitted by the TanStack compiler, never read from a request.
export function identifyFunction(name: string) {
  diagnostics.publish({ operation: /^[a-zA-Z][a-zA-Z0-9]{0,79}$/.test(name) ? name : 'server_function' })
}

export function recordRequestCause(error: unknown) {
  diagnostics.publish({ error })
}
