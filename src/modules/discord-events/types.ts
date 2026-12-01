export type PublicationDisplayState = 'not_configured' | 'disabled' | 'not_published' | 'pending' | 'published' | 'cleaning_up' | 'failed' | 'needs_attention' | 'missing' | 'mismatch' | 'ended'
export type DiscordEventOperation = 'create' | 'reconcile' | 'inspect' | 'restore' | 'cleanup' | 'adopt'
export type DiscordEventAction = 'inspect' | 'retry' | 'adopt' | 'recreate' | 'restore' | 'cleanup'

export type PublicationSettings = {
  readonly revision: number
  readonly enabled: boolean
  readonly guildId: string | null
  readonly publicOrigin: string | null
  readonly verifiedBotUserId: string | null
  readonly exposureAcknowledgedAt: string | null
  readonly rateLimitedUntil: string | null
  readonly configuration: { readonly guildId: string | null; readonly publicOrigin: string | null; readonly errorCode: string | null }
  readonly bindings: readonly PublicationBinding[]
}

export type EventPublication = {
  readonly eventId: string
  readonly proposalId: string | null
  readonly state: PublicationDisplayState
  readonly discordEventUrl: string | null
  readonly errorCode: string | null
}

export type PublicationBinding = {
  readonly id: string
  readonly eventId: string
  readonly proposalId: string
  readonly guildId: string
  readonly settingsRevision: number
  readonly providerEventId: string | null
  readonly desiredState: 'scheduled' | 'absent'
  readonly cleanupState: 'pending' | 'blocked' | 'complete' | null
  readonly observedState: 'unknown' | 'scheduled' | 'active' | 'completed' | 'cancelled' | 'deleted' | 'mismatch'
  readonly syncState: 'pending' | 'syncing' | 'succeeded' | 'failed' | 'needs_attention'
  readonly desiredRevision: number
  readonly errorCode: string | null
  readonly gameName: string | null
  readonly startsAt: string
  readonly endsAt: string
  readonly allowedActions: readonly DiscordEventAction[]
}
