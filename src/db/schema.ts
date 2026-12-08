import { sql } from 'drizzle-orm'
import { type AnyPgColumn, boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const runtimeSchemaVersion = pgTable('runtime_schema_version', {
  id: integer().primaryKey(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
})

export const authUser = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('user_email_unique').on(table.email)])

export const authSession = pgTable('session', {
  id: text().primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
}, (table) => [uniqueIndex('session_token_unique').on(table.token)])

export const authAccount = pgTable('account', {
  id: text().primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text(),
  password: text(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('account_provider_account_unique').on(table.providerId, table.accountId)])

export const authVerification = pgTable('verification', {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

export const guildWorkspaces = pgTable('guild_workspaces', {
  id: integer().primaryKey().generatedByDefaultAsIdentity(),
  guildId: text('guild_id').unique(),
  channelId: text('channel_id'),
  name: text().notNull(),
  setupSubject: text('setup_subject'),
  recruitmentRateLimitedUntil: timestamp('recruitment_rate_limited_until', { withTimezone: true }),
  iconHash: text('icon_hash'),
  nameCheckedAt: timestamp('name_checked_at', { withTimezone: true }),
}, (table) => [check('guild_workspaces_bound_target', sql`(${table.guildId} IS NOT NULL AND ${table.channelId} IS NOT NULL) OR (${table.id}=1 AND ${table.guildId} IS NULL AND ${table.channelId} IS NULL)`)])

export const discordWorkspaceSetupReceipts = pgTable('discord_workspace_setup_receipts', {
  applicationId: text('application_id').notNull(),
  interactionId: text('interaction_id').notNull(),
  payloadDigest: text('payload_digest').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.applicationId, table.interactionId] })])

export const invitations = pgTable('invitations', {
  workspaceId: integer('workspace_id').notNull().default(1).references(() => guildWorkspaces.id),
  adminSubject: text('admin_subject'),
  issuedByMemberId: uuid('issued_by_member_id').references((): AnyPgColumn => members.id, { onDelete: 'set null' }),
  selfJoinSubject: text('self_join_subject'),
  serverShared: boolean('server_shared').notNull().default(false),
  joinedCount: integer('joined_count').notNull().default(0),
  replacedEventId: uuid('replaced_event_id').references((): AnyPgColumn => events.id, { onDelete: 'set null' }),
  replacedTargetSubject: text('replaced_target_subject'),
  replacedTargetName: text('replaced_target_name'),
  guildRecruitmentOnly: boolean('guild_recruitment_only').notNull().default(false),
  id: uuid().defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  consumedByUserId: text('consumed_by_user_id').references(() => authUser.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('invitations_token_hash_unique').on(table.tokenHash),
  check('invitations_shared_scope', sql`(NOT ${table.serverShared} AND ${table.joinedCount} = 0) OR (${table.serverShared} AND ${table.joinedCount} >= 0 AND ${table.adminSubject} IS NULL AND ${table.selfJoinSubject} IS NULL AND NOT ${table.guildRecruitmentOnly} AND ${table.consumedAt} IS NULL AND ${table.consumedByUserId} IS NULL)`),
  check('invitations_self_join_scope', sql`${table.selfJoinSubject} IS NULL OR (${table.selfJoinSubject} ~ '^[0-9]{1,20}$' AND ${table.adminSubject} IS NULL AND NOT ${table.guildRecruitmentOnly})`),
])

export const enrollmentIntents = pgTable('enrollment_intents', {
  id: uuid().defaultRandom().primaryKey(),
  invitationId: uuid('invitation_id').notNull().references(() => invitations.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const members = pgTable('members', {
  workspaceId: integer('workspace_id').notNull().default(1).references(() => guildWorkspaces.id),
  id: uuid().defaultRandom().primaryKey(),
  authUserId: text('auth_user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
  discordSubject: text('discord_subject').notNull(),
  displayName: text('display_name').notNull(),
  profileImageUrl: text('profile_image_url'),
  discordProfileSyncAfter: timestamp('discord_profile_sync_after', { withTimezone: true }),
  status: text().notNull().default('active'),
  role: text().notNull().default('member'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('members_auth_user_unique').on(table.workspaceId, table.authUserId),
  index('members_discord_profile_due').on(table.discordProfileSyncAfter.asc().nullsFirst(), table.id).where(sql`status='active'`),
  index('members_account_memberships').on(table.authUserId, table.status),
  uniqueIndex('members_discord_subject_unique').on(table.workspaceId, table.discordSubject),
])

export const accountWorkspacePreferences = pgTable('account_workspace_preferences', {
  authUserId: text('auth_user_id').primaryKey(),
  workspaceId: integer('workspace_id').notNull(),
}, table => [
  foreignKey({
    name: 'account_workspace_preferences_membership_fk',
    columns: [table.workspaceId, table.authUserId],
    foreignColumns: [members.workspaceId, members.authUserId],
  }).onDelete('cascade'),
]).enableRLS()

export const discordDeliveryPreferences = pgTable('discord_delivery_preferences', {
  memberId: uuid('member_id').primaryKey().references(() => members.id, { onDelete: 'cascade' }),
  generation: integer().notNull().default(0),
  nudgePending: boolean('nudge_pending').notNull().default(false),
  consentAt: timestamp('consent_at', { withTimezone: true }),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  deliveryFailureCode: text('delivery_failure_code'),
  deliveryFailureRetryAfterSeconds: integer('delivery_failure_retry_after_seconds'),
  deliveryAttemptedAt: timestamp('delivery_attempted_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const discordDeliveryChallenges = pgTable('discord_delivery_challenges', {
  id: uuid().defaultRandom().primaryKey(),
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  generation: integer().notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('discord_delivery_challenges_token_hash_unique').on(table.tokenHash),
])

export const steamGames = pgTable('steam_games', {
  appId: integer('app_id').primaryKey(),
  name: text(),
  imageUrl: text('image_url'),
  communityTags: jsonb('community_tags').notNull().default([]),
  communityTagsCheckedAt: timestamp('community_tags_checked_at', { withTimezone: true }),
  communityTagsRetryAt: timestamp('community_tags_retry_at', { withTimezone: true }),
  communityTagsLeaseToken: uuid('community_tags_lease_token'),
  krPrice: jsonb('kr_price'),
  krPriceCheckedAt: timestamp('kr_price_checked_at', { withTimezone: true }),
  krPriceRetryAt: timestamp('kr_price_retry_at', { withTimezone: true }),
  krPriceLeaseToken: uuid('kr_price_lease_token'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('steam_games_name_index').on(table.name),
  index('steam_games_kr_price_checked_at_index').on(table.krPriceCheckedAt),
  index('steam_games_kr_price_retry_at_index').on(table.krPriceRetryAt),
])

export const steamKrStoreItems = pgTable('steam_kr_store_items', {
  appId: integer('app_id').primaryKey().references(() => steamGames.appId, { onDelete: 'cascade' }),
  storeName: text('store_name'),
  reviewCount: integer('review_count'),
  checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
}, table => [check('steam_kr_store_items_review_count_check', sql`${table.reviewCount} >= 0`)])

export const curatedGames = pgTable('curated_games', {
  appId: integer('app_id').primaryKey(),
  name: text().notNull(),
  aliases: text().array().notNull().default(sql`'{}'::text[]`),
  officialUrl: text('official_url').notNull(),
  imageUrl: text('image_url'),
  featured: boolean().notNull().default(false),
}, table => [
  check('curated_games_app_id_check', sql`${table.appId} BETWEEN -2147483647 AND -1`),
  check('curated_games_official_url_check', sql`${table.officialUrl} ~ '^https://'`),
  check('curated_games_image_url_check', sql`${table.imageUrl} ~ '^https://'`),
])

export const gameInterests = pgTable('game_interests', {
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  appId: integer('app_id').notNull(),
  steamGameId: integer('steam_game_id').generatedAlwaysAs(sql`CASE WHEN app_id > 0 THEN app_id END`).references(() => steamGames.appId, { onDelete: 'cascade' }),
  curatedGameId: integer('curated_game_id').generatedAlwaysAs(sql`CASE WHEN app_id < 0 THEN app_id END`).references(() => curatedGames.appId, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.memberId, table.appId] }),
  check('game_interests_catalog_id_nonzero', sql`${table.appId} <> 0`),
  index('game_interests_app_id_index').on(table.appId),
])

export const steamPriceControl = pgTable('steam_price_control', {
  id: integer().primaryKey(),
  nextRequestAt: timestamp('next_request_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check('steam_price_control_id_one', sql`${table.id} = 1`)])

export const steamCatalogSync = pgTable('steam_catalog_sync', {
  id: integer().primaryKey(),
  lastAppId: integer('last_app_id'),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  nextSyncAt: timestamp('next_sync_at', { withTimezone: true }),
}, (table) => [check('steam_catalog_sync_id_one', sql`${table.id} = 1`)])

export const steamGameSearchMetadata = pgTable('steam_game_search_metadata', {
  appId: integer('app_id').primaryKey().references(() => steamGames.appId, { onDelete: 'cascade' }),
  koreanName: text('korean_name').notNull(),
  aliases: text('aliases').array().notNull().default(sql`'{}'::text[]`),
  currentPlayers: integer('current_players'),
  popularityCheckedAt: timestamp('popularity_checked_at', { withTimezone: true }),
  nextCheckAt: timestamp('next_check_at', { withTimezone: true }).notNull().defaultNow(),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
}, (table) => [
  index('steam_game_search_metadata_due_index').on(table.nextCheckAt),
  check('steam_game_search_metadata_current_players_check', sql`${table.currentPlayers} IS NULL OR ${table.currentPlayers} >= 0`),
  check('steam_game_search_metadata_checked_pair_check', sql`(${table.currentPlayers} IS NULL) = (${table.popularityCheckedAt} IS NULL)`),
  check('steam_game_search_metadata_lease_pair_check', sql`(${table.leaseToken} IS NULL) = (${table.leaseExpiresAt} IS NULL)`),
])

export const steamPopularityControl = pgTable('steam_popularity_control', {
  id: integer().primaryKey(),
  nextRequestAt: timestamp('next_request_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check('steam_popularity_control_id_one', sql`${table.id} = 1`)])

export const notificationProviderControls = pgTable('notification_provider_controls', {
  provider: text().primaryKey(),
  globalRateLimitedUntil: timestamp('global_rate_limited_until', { withTimezone: true }),
  credentialBlockedAt: timestamp('credential_blocked_at', { withTimezone: true }),
  blockReason: text('block_reason'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const notificationOutbox = pgTable('notification_outbox', {
  recruitmentCardState: text('recruitment_card_state'),
  recruitmentCardRetryAt: timestamp('recruitment_card_retry_at', { withTimezone: true }),
  id: uuid().defaultRandom().primaryKey(),
  kind: text().notNull(),
  payloadVersion: integer('payload_version').notNull(),
  payload: text().notNull(),
  semanticKey: text('semantic_key').notNull(),
  recipientKey: text('recipient_key').notNull(),
  resolvedRecipientMemberId: uuid('resolved_recipient_member_id').references(() => members.id),
  resolvedDeliveryGeneration: integer('resolved_delivery_generation'),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  state: text().notNull().default('scheduled'),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  deliveryCycleCount: integer('delivery_cycle_count').notNull().default(0),
  firstAttemptedAt: timestamp('first_attempted_at', { withTimezone: true }),
  lastAttemptedAt: timestamp('last_attempted_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  failureCode: text('failure_code'),
  finalMessageId: text('final_message_id'),
  finalChannelId: text('final_channel_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('notification_outbox_semantic_recipient_unique').on(table.kind, table.semanticKey, table.recipientKey),
  index('notification_outbox_due_index').on(table.state, table.nextAttemptAt),
  index('recruitment_card_sync_idx').on(table.recruitmentCardRetryAt).where(sql`${table.kind}='recruitment-invitation.v1' AND ${table.state}='delivered' AND ${table.finalMessageId} IS NOT NULL`),
])

export const events = pgTable('events', {
  workspaceId: integer('workspace_id').notNull().references(() => guildWorkspaces.id),
  id: uuid().defaultRandom().primaryKey(),
  previousEventId: uuid('previous_event_id').references((): AnyPgColumn => events.id, { onDelete: 'set null' }),
  gameAppId: integer('game_app_id').notNull(),
  steamGameId: integer('steam_game_id').generatedAlwaysAs(sql`CASE WHEN game_app_id > 0 THEN game_app_id END`).references(() => steamGames.appId),
  curatedGameId: integer('curated_game_id').generatedAlwaysAs(sql`CASE WHEN game_app_id < 0 THEN game_app_id END`).references(() => curatedGames.appId),
  hostMemberId: uuid('host_member_id').notNull().references(() => members.id),
  recruitmentMode: text('recruitment_mode').notNull().default('open'),
  recruitmentStatus: text('recruitment_status').notNull().default('open'),
  phase: text().notNull().default('uncoordinated'),
  periodKind: text('period_kind').notNull(),
  periodStartsAt: timestamp('period_starts_at', { withTimezone: true }),
  periodEndsAt: timestamp('period_ends_at', { withTimezone: true }),
  description: text(),
  minimum: integer().notNull(),
  capacity: integer().notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  currentRoundId: uuid('current_round_id'),
  currentProposalId: uuid('current_proposal_id'),
  participantVersion: integer('participant_version').notNull().default(1),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  removedByMemberId: uuid('removed_by_member_id').references(() => members.id),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('events_removal_check', sql`(${table.removedAt} IS NULL AND ${table.removedByMemberId} IS NULL) OR (${table.removedAt} IS NOT NULL AND ${table.removedByMemberId} IS NOT NULL AND ${table.phase} = 'cancelled')`),
  check('events_catalog_id_nonzero', sql`${table.gameAppId} <> 0`),
  uniqueIndex('events_next_active_unique').on(table.previousEventId).where(sql`${table.previousEventId} IS NOT NULL AND ${table.phase} <> 'cancelled'`),
  check('events_recruitment_mode_check', sql`${table.recruitmentMode} IN ('open', 'invite')`),
  check('events_period_kind_check', sql`${table.periodKind} IN ('day', 'week', 'month', 'undecided')`),
  check('events_day_bounds_check', sql`(${table.periodKind} <> 'day' OR ((${table.periodStartsAt} AT TIME ZONE 'Asia/Seoul')::time = time '00:00' AND ${table.periodEndsAt} = ${table.periodStartsAt} + interval '24 hours'))`),
  check('events_period_bounds_check', sql`(${table.periodKind} = 'undecided' AND ${table.periodStartsAt} IS NULL AND ${table.periodEndsAt} IS NULL AND ${table.phase} IN ('uncoordinated', 'cancelled') AND ${table.currentRoundId} IS NULL AND ${table.currentProposalId} IS NULL) OR (${table.periodKind} IN ('day', 'week', 'month') AND ${table.periodStartsAt} IS NOT NULL AND ${table.periodEndsAt} IS NOT NULL AND ${table.periodStartsAt} < ${table.periodEndsAt})`),
  check('events_description_check', sql`${table.description} IS NULL OR char_length(${table.description}) BETWEEN 1 AND 500`),
  check('events_recruitment_status_check', sql`${table.recruitmentStatus} IN ('open', 'closed')`),
  check('events_phase_check', sql`${table.phase} IN ('uncoordinated', 'availability', 'proposed', 'final', 'cancelled')`),
  check('events_capacity_check', sql`${table.minimum} > 0 AND ${table.capacity} >= ${table.minimum}`),
  check('events_duration_check', sql`${table.durationMinutes} > 0 AND mod(${table.durationMinutes}, 30) = 0`),
  index('events_workspace_created').on(table.workspaceId, table.createdAt),
  index('events_current_index').on(table.recruitmentStatus, table.phase, table.createdAt),
])

export const guildRecruitmentInvites = pgTable('guild_recruitment_invites', {
  invitationId: uuid('invitation_id').primaryKey().references(() => invitations.id, { onDelete: 'cascade' }),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  guildId: text('guild_id').notNull(),
  subject: text().notNull(),
  displayName: text('display_name').notNull(),
}, (table) => [uniqueIndex('guild_recruitment_invites_event_id_subject_key').on(table.eventId, table.subject)])

export const eventRecruitmentInvitations = pgTable('event_recruitment_invitations', {
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
}, (table) => [primaryKey({ columns: [table.eventId, table.memberId] })])

export const eventParticipations = pgTable('event_participations', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  memberId: uuid('member_id').notNull().references(() => members.id),
  joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  leftAt: timestamp('left_at', { withTimezone: true }),
}, (table) => [
  uniqueIndex('event_participations_current_member_unique').on(table.eventId, table.memberId).where(sql`${table.leftAt} IS NULL`),
  index('event_participations_current_event_index').on(table.eventId, table.joinedAt),
])

export const availabilityRounds = pgTable('availability_rounds', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('availability_rounds_event_index').on(table.eventId, table.createdAt)])

export const availabilityResponses = pgTable('availability_responses', {
  id: uuid().defaultRandom().primaryKey(),
  roundId: uuid('round_id').notNull().references(() => availabilityRounds.id, { onDelete: 'cascade' }),
  participationId: uuid('participation_id').notNull().references(() => eventParticipations.id, { onDelete: 'cascade' }),
  draftUpdatedAt: timestamp('draft_updated_at', { withTimezone: true }).notNull().defaultNow(),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
}, (table) => [uniqueIndex('availability_responses_round_participation_unique').on(table.roundId, table.participationId)])

export const availabilityRanges = pgTable('availability_ranges', {
  id: uuid().defaultRandom().primaryKey(),
  responseId: uuid('response_id').notNull().references(() => availabilityResponses.id, { onDelete: 'cascade' }),
  kind: text().notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
}, (table) => [
  check('availability_ranges_kind_check', sql`${table.kind} IN ('draft', 'submitted')`),
  check('availability_ranges_order_check', sql`${table.startsAt} < ${table.endsAt}`),
  index('availability_ranges_response_kind_index').on(table.responseId, table.kind, table.startsAt),
])

export const eventCancellations = pgTable('event_cancellations', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  cancelledByMemberId: uuid('cancelled_by_member_id').notNull().references(() => members.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const eventHostTransfers = pgTable('event_host_transfers', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  fromMemberId: uuid('from_member_id').notNull().references(() => members.id),
  toParticipationId: uuid('to_participation_id').notNull().references(() => eventParticipations.id),
  status: text().notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (table) => [
  check('event_host_transfers_status_check', sql`${table.status} IN ('pending', 'accepted', 'rejected', 'superseded', 'cancelled')`),
  uniqueIndex('event_host_transfers_pending_event_unique').on(table.eventId).where(sql`${table.status} = 'pending'`),
  index('event_host_transfers_target_index').on(table.toParticipationId, table.createdAt),
])

export const discordEventPublicationSettings = pgTable('discord_event_publication_settings', {
  id: integer().primaryKey().references(() => guildWorkspaces.id),
  enabled: boolean().notNull().default(false),
  revision: integer().notNull().default(0),
  guildId: text('guild_id'),
  publicOrigin: text('public_origin'),
  verifiedBotUserId: text('verified_bot_user_id'),
  exposureAcknowledgedByMemberId: uuid('exposure_acknowledged_by_member_id').references(() => members.id),
  exposureAcknowledgedAt: timestamp('exposure_acknowledged_at', { withTimezone: true }),
  enabledAt: timestamp('enabled_at', { withTimezone: true }),
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
  rateLimitedUntil: timestamp('rate_limited_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// Channel status is deliberately separate from scheduled-event publication: it exposes
// participant response state, while scheduled events never do.
export const discordChannelStatusSettings = pgTable('discord_channel_status_settings', {
  id: integer().primaryKey().references(() => guildWorkspaces.id),
  enabled: boolean().notNull().default(false),
  revision: integer().notNull().default(0),
  guildId: text('guild_id'),
  channelId: text('channel_id'),
  publicOrigin: text('public_origin'),
  enabledAt: timestamp('enabled_at', { withTimezone: true }),
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
  rateLimitedUntil: timestamp('rate_limited_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const discordRecruitmentAnnouncements = pgTable('discord_recruitment_announcements', {
  cardVersion: integer('card_version').notNull().default(1),
  shareDescription: boolean('share_description').notNull().default(false),
  eventId: uuid('event_id').primaryKey().references(() => events.id, { onDelete: 'cascade' }),
  guildId: text('guild_id').notNull(),
  channelId: text('channel_id').notNull(),
  messageId: text('message_id'),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow(),
  leaseToken: uuid('lease_token'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  firstPostAt: timestamp('first_post_at', { withTimezone: true }),
  errorCode: text('error_code'),
}, table => [
  index('discord_recruitment_announcements_due').on(table.nextAttemptAt).where(sql`${table.nextAttemptAt} IS NOT NULL`),
  index('discord_recruitment_announcements_upgrade').on(table.eventId)
    .where(sql`${table.cardVersion} < 3 AND ${table.messageId} IS NOT NULL AND ${table.errorCode} IS NULL`),
])

export const discordChannelStatusBindings = pgTable('discord_channel_status_bindings', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  guildId: text('guild_id').notNull(),
  channelId: text('channel_id').notNull(),
  publicOrigin: text('public_origin').notNull(),
  settingsRevision: integer('settings_revision').notNull(),
  messageId: text('message_id'),
  appliedFingerprint: text('applied_fingerprint'),
  syncState: text('sync_state').notNull().default('pending'),
  errorCode: text('error_code'),
  attemptCount: integer('attempt_count').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  createNonce: text('create_nonce'),
  createStartedAt: timestamp('create_started_at', { withTimezone: true }),
  createUnknownAt: timestamp('create_unknown_at', { withTimezone: true }),
  recreatedAt: timestamp('recreated_at', { withTimezone: true }),
  recreatedByMemberId: uuid('recreated_by_member_id').references(() => members.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('discord_channel_status_bindings_sync_state_check', sql`${table.syncState} IN ('pending', 'syncing', 'succeeded', 'retry', 'needs_attention', 'disabled')`),
  uniqueIndex('discord_channel_status_bindings_event_unique').on(table.eventId),
  index('discord_channel_status_bindings_due_index').on(table.syncState, table.nextAttemptAt),
])

export const discordEventBindings = pgTable('discord_event_bindings', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  proposalId: uuid('proposal_id').notNull().references(() => eventScheduleProposals.id, { onDelete: 'cascade' }),
  guildId: text('guild_id').notNull(),
  settingsRevision: integer('settings_revision').notNull(),
  botUserId: text('bot_user_id'),
  marker: text().notNull(),
  providerEventId: text('provider_event_id'),
  desiredState: text('desired_state').notNull().default('scheduled'),
  observedState: text('observed_state').notNull().default('unknown'),
  syncState: text('sync_state').notNull().default('pending'),
  desiredRevision: integer('desired_revision').notNull().default(1),
  errorCode: text('error_code'),
  desiredPayload: text('desired_payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('discord_event_bindings_desired_state_check', sql`${table.desiredState} IN ('scheduled', 'absent')`),
  check('discord_event_bindings_observed_state_check', sql`${table.observedState} IN ('unknown', 'scheduled', 'active', 'completed', 'cancelled', 'deleted', 'mismatch')`),
  check('discord_event_bindings_sync_state_check', sql`${table.syncState} IN ('pending', 'syncing', 'succeeded', 'failed', 'needs_attention')`),
  uniqueIndex('discord_event_bindings_event_proposal_guild_unique').on(table.eventId, table.proposalId, table.guildId),
  uniqueIndex('discord_event_bindings_provider_event_unique').on(table.providerEventId).where(sql`${table.providerEventId} IS NOT NULL`),
  index('discord_event_bindings_event_index').on(table.eventId, table.createdAt),
])

export const discordEventSyncJobs = pgTable('discord_event_sync_jobs', {
  id: uuid().defaultRandom().primaryKey(),
  bindingId: uuid('binding_id').notNull().references(() => discordEventBindings.id, { onDelete: 'cascade' }),
  revision: integer().notNull(),
  operation: text().notNull(),
  operationKey: text('operation_key').notNull(),
  state: text().notNull().default('pending'),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  attemptCount: integer('attempt_count').notNull().default(0),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  remoteTargetId: text('remote_target_id'),
  requestedByMemberId: uuid('requested_by_member_id').references(() => members.id),
  remoteOwnershipAcknowledgedAt: timestamp('remote_ownership_acknowledged_at', { withTimezone: true }),
  duplicateRiskAcknowledgedAt: timestamp('duplicate_risk_acknowledged_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('discord_event_sync_jobs_operation_check', sql`${table.operation} IN ('create', 'reconcile', 'inspect', 'restore', 'cleanup', 'adopt')`),
  check('discord_event_sync_jobs_state_check', sql`${table.state} IN ('pending', 'leased', 'retry', 'blocked', 'succeeded', 'obsolete')`),
  uniqueIndex('discord_event_sync_jobs_binding_revision_operation_key_unique').on(table.bindingId, table.revision, table.operationKey),
  index('discord_event_sync_jobs_due_index').on(table.state, table.nextAttemptAt),
])

export const discordEventSyncAttempts = pgTable('discord_event_sync_attempts', {
  id: uuid().defaultRandom().primaryKey(),
  jobId: uuid('job_id').notNull().references(() => discordEventSyncJobs.id, { onDelete: 'cascade' }),
  bindingId: uuid('binding_id').notNull().references(() => discordEventBindings.id, { onDelete: 'cascade' }),
  revision: integer().notNull(),
  operation: text().notNull(),
  attemptId: uuid('attempt_id').notNull().defaultRandom(),
  requestStartedAt: timestamp('request_started_at', { withTimezone: true }).notNull().defaultNow(),
  requestTargetId: text('request_target_id'),
  requestMarker: text('request_marker'),
  outcome: text(),
  observedAt: timestamp('observed_at', { withTimezone: true }),
  candidateProviderEventId: text('candidate_provider_event_id'),
  operatorReleasedAt: timestamp('operator_released_at', { withTimezone: true }),
  operatorReleasedByMemberId: uuid('operator_released_by_member_id').references(() => members.id),
  operatorAction: text('operator_action'),
  operatorAcknowledgement: text('operator_acknowledgement'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('discord_event_sync_attempts_attempt_id_unique').on(table.attemptId),
  index('discord_event_sync_attempts_job_index').on(table.jobId, table.createdAt),
])

export const eventScheduleProposals = pgTable('event_schedule_proposals', {
  id: uuid().defaultRandom().primaryKey(),
  eventId: uuid('event_id').notNull().references(() => events.id, { onDelete: 'cascade' }),
  sourceRoundId: uuid('source_round_id').notNull().references(() => availabilityRounds.id),
  proposerParticipationId: uuid('proposer_participation_id').notNull().references(() => eventParticipations.id),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  deadlineAt: timestamp('deadline_at', { withTimezone: true }).notNull(),
  status: text().notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (table) => [
  check('event_schedule_proposals_status_check', sql`${table.status} IN ('pending', 'final', 'rejected', 'cancelled')`),
  check('event_schedule_proposals_order_check', sql`${table.startsAt} < ${table.endsAt}`),
  index('event_schedule_proposals_event_index').on(table.eventId, table.createdAt),
])

export const proposalResponses = pgTable('proposal_responses', {
  id: uuid().defaultRandom().primaryKey(),
  proposalId: uuid('proposal_id').notNull().references(() => eventScheduleProposals.id, { onDelete: 'cascade' }),
  participationId: uuid('participation_id').notNull().references(() => eventParticipations.id, { onDelete: 'cascade' }),
  answer: text().notNull(),
  respondedAt: timestamp('responded_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('proposal_responses_answer_check', sql`${table.answer} IN ('agree', 'reject')`),
  uniqueIndex('proposal_responses_proposal_participation_unique').on(table.proposalId, table.participationId),
])

export const eventCancellationRecipients = pgTable('event_cancellation_recipients', {
  cancellationId: uuid('cancellation_id').notNull().references(() => eventCancellations.id, { onDelete: 'cascade' }),
  participationId: uuid('participation_id').notNull().references(() => eventParticipations.id),
  memberId: uuid('member_id').notNull().references(() => members.id),
}, (table) => [uniqueIndex('event_cancellation_recipients_unique').on(table.cancellationId, table.participationId)])

export const eventCommands = pgTable('event_commands', {
  id: uuid().defaultRandom().primaryKey(),
  actorMemberId: uuid('actor_member_id').notNull().references(() => members.id),
  commandId: text('command_id').notNull(),
  kind: text().notNull(),
  normalizedPayload: text('normalized_payload').notNull(),
  result: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('event_commands_actor_command_unique').on(table.actorMemberId, table.commandId)])

export const discordInteractionInbox = pgTable('discord_interaction_inbox', {
  id: uuid().defaultRandom().primaryKey(),
  applicationId: text('application_id').notNull(),
  interactionId: text('interaction_id').notNull(),
  actorMemberId: uuid('actor_member_id').notNull().references(() => members.id),
  actorSubject: text('actor_subject').notNull(),
  sourceKind: text('source_kind').notNull(),
  guildId: text('guild_id'),
  channelId: text('channel_id'),
  sourceMessageId: text('source_message_id'),
  actionBindingId: uuid('action_binding_id'),
  componentMode: text('component_mode').notNull().default('action'),
  commandName: text('command_name').notNull(),
  normalizedPayload: text('normalized_payload').notNull(),
  payloadDigest: text('payload_digest').notNull(),
  encryptedWebhookToken: text('encrypted_webhook_token'),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }).notNull(),
  state: text().notNull().default('pending'),
  leaseToken: uuid('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  attemptCount: integer('attempt_count').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  receipt: text(),
  deliveryState: text('delivery_state').notNull().default('pending'),
  deliveryFailureCode: text('delivery_failure_code'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('discord_interaction_inbox_component_mode_check', sql`${table.componentMode} IN ('action', 'status')`),
  check('discord_interaction_inbox_source_kind_check', sql`${table.sourceKind} IN ('guild_command', 'guild_component', 'dm_component')`),
  check('discord_interaction_inbox_state_check', sql`${table.state} IN ('pending', 'leased', 'retry', 'completed', 'expired', 'failed')`),
  check('discord_interaction_inbox_delivery_state_check', sql`${table.deliveryState} IN ('pending', 'delivered', 'retry', 'failed', 'expired')`),
  uniqueIndex('discord_interaction_inbox_application_interaction_unique').on(table.applicationId, table.interactionId),
  index('discord_interaction_inbox_due_index').on(table.state, table.nextAttemptAt),
])

export const discordInteractionActionBindings = pgTable('discord_interaction_action_bindings', {
  id: uuid().defaultRandom().primaryKey(),
  memberId: uuid('member_id').notNull().references(() => members.id, { onDelete: 'cascade' }),
  actionKey: text('action_key').notNull(),
  normalizedPayload: text('normalized_payload').notNull(),
  messageId: text('message_id'),
  purpose: text(),
  sourceKind: text('source_kind'),
  guildId: text('guild_id'),
  channelId: text('channel_id'),
  sourceInboxId: uuid('source_inbox_id').references(() => discordInteractionInbox.id),
  sourceOutboxId: uuid('source_outbox_id').references(() => notificationOutbox.id, { onDelete: 'cascade' }),
  activatedAt: timestamp('activated_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  check('discord_interaction_action_bindings_one_source_owner_check', sql`num_nonnulls(${table.sourceInboxId}, ${table.sourceOutboxId}) <= 1`),
  uniqueIndex('discord_interaction_action_bindings_action_key_unique').on(table.actionKey),
  uniqueIndex('discord_interaction_action_bindings_outbox_purpose_unique').on(table.sourceOutboxId, table.purpose).where(sql`${table.sourceOutboxId} IS NOT NULL`),
  index('discord_interaction_action_bindings_member_expiry_index').on(table.memberId, table.expiresAt),
])
