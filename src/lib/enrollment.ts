export const enrollmentFlowHeader = 'x-assemble-enrollment-flow'
export const partyEntryHeader = 'x-assemble-party-entry'
export const discordMembershipRequiredCode = 'discord_server_membership_required'

export const loginRejections = [
  'auth_signup_required', 'auth_inactive_member', 'auth_invite_unavailable',
  'auth_invite_account_mismatch', 'auth_discord_membership_required', 'auth_party_unavailable',
] as const
export type LoginRejection = typeof loginRejections[number]

export function partyDestination(value: unknown): string | undefined {
  return typeof value === 'string' && value.length === 45 && /^\/parties\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
    ? value : undefined
}
