export type ChannelStatusPhase = 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'

export type StatusParticipant = {
  readonly discordId: string
  readonly submitted: boolean
}

export type StatusSnapshot = {
  readonly eventId: string
  readonly officialUrl?: string
  readonly recruitment?: import('../discord/public-recruitment-card.js').PublicRecruitment
  readonly gameAppId: number
  readonly gameName: string
  readonly price: import('../games/store-price.js').SteamPrice | null
  readonly phase: ChannelStatusPhase
  readonly recruitmentStatus: 'open' | 'closed'
  readonly deadlineAt: string | null
  readonly participants: readonly StatusParticipant[]
  readonly enabled: boolean
}

export type DiscordAllowedMentions = {
  readonly parse: readonly []
  readonly users?: readonly string[]
}

export type DiscordLinkButton = {
  readonly type: 2
  readonly style: 5
  readonly label: string
  readonly url: string
}

export type DiscordActionRow = {
  readonly type: 1
  readonly components: readonly DiscordLinkButton[]
}

export type ChannelStatusMessage = {
  readonly content: string
  readonly embeds?: readonly {
    readonly author: { readonly name: string }
    readonly title: string
    readonly color: number
    readonly description?: string
    readonly fields: readonly { readonly name: string; readonly value: string; readonly inline: boolean }[]
    readonly image?: { readonly url: string }
  }[]
  readonly components: readonly DiscordActionRow[]
  readonly allowed_mentions: DiscordAllowedMentions
}

export type DiscordChannelStatusFailure = {
  readonly code: 'configuration' | 'unauthorized' | 'forbidden' | 'not-found' | 'rate-limited' | 'invalid-request' | 'timeout' | 'network' | 'server' | 'malformed-response'
  readonly global?: boolean
  readonly retryAfterSeconds?: number
}

export type DiscordTextChannel = {
  readonly id: string
  readonly guildId: string
  readonly type: number
}

export type DiscordChannelStatusClient = {
  readonly getChannel: (input: { readonly channelId: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly channel: DiscordTextChannel } | { readonly ok: false; readonly failure: DiscordChannelStatusFailure }>
  readonly create: (input: { readonly channelId: string; readonly message: ChannelStatusMessage; readonly nonce: string; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly messageId: string } | { readonly ok: false; readonly failure: DiscordChannelStatusFailure }>
  readonly edit: (input: { readonly channelId: string; readonly messageId: string; readonly message: ChannelStatusMessage; readonly signal?: AbortSignal }) => Promise<{ readonly ok: true; readonly messageId: string } | { readonly ok: false; readonly failure: DiscordChannelStatusFailure }>
}
