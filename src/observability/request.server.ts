import { channel } from 'node:diagnostics_channel'
import { loginRejections } from '../lib/enrollment.js'

const diagnostics = channel('assemble.request-diagnostic')

const rejections = [
  ...loginRejections,
  'join_closed', 'join_full', 'join_invitation_required', 'join_unavailable', 'join_inactive_member',
  'join_command_conflict', 'join_already_participating',
  'discord_autocomplete_scope', 'discord_autocomplete_member', 'discord_command_scope',
  'discord_component_scope', 'discord_component_member', 'discord_dm_binding', 'discord_replay_access',
  'discord_binding_missing', 'discord_binding_scope', 'discord_binding_purpose', 'discord_binding_expired',
  'discord_binding_used', 'discord_modal_invalid', 'discord_interaction_time', 'discord_unsupported',
] as const
export type Rejection = typeof rejections[number]
const allowed = new Set<string>(rejections)

export function isRejection(value: unknown): value is Rejection {
  return typeof value === 'string' && allowed.has(value)
}

export function recordRejection(rejection: Rejection) {
  diagnostics.publish({ rejection })
}

// ServerFnMeta.name is emitted by the TanStack compiler, never read from a request.
export function identifyFunction(name: string) {
  diagnostics.publish({ operation: /^[a-zA-Z][a-zA-Z0-9]{0,79}$/.test(name) ? name : 'server_function' })
}

export function recordRequestCause(error: unknown) {
  diagnostics.publish({ error })
}
