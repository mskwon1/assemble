import { EventError } from '../modules/events/internal/command.server.js'
import { recordRejection, recordRequestCause, type Rejection } from './request.server.js'

const known = new Map<string, Rejection>([
  ['Event is closed.', 'join_closed'],
  ['Event is full.', 'join_full'],
  ['Recruitment invitation required.', 'join_invitation_required'],
  ['Event is unavailable.', 'join_unavailable'],
  ['An active member is required.', 'join_inactive_member'],
  ['Command ID was reused with different input.', 'join_command_conflict'],
])

export function recordJoinFailure(error: unknown) {
  if (error instanceof EventError) {
    const cause = known.get(error.message)
    if (cause) return recordRejection(cause)
  }
  if (error instanceof Error && 'code' in error && error.code === '23505' &&
      'constraint' in error && error.constraint === 'event_participations_current_member_unique') {
    return recordRejection('join_already_participating')
  }
  recordRequestCause(error)
}
