import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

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

export const invitations = pgTable('invitations', {
  id: uuid().defaultRandom().primaryKey(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  consumedByUserId: text('consumed_by_user_id').references(() => authUser.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex('invitations_token_hash_unique').on(table.tokenHash)])

export const enrollmentIntents = pgTable('enrollment_intents', {
  id: uuid().defaultRandom().primaryKey(),
  invitationId: uuid('invitation_id').notNull().references(() => invitations.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const members = pgTable('members', {
  id: uuid().defaultRandom().primaryKey(),
  authUserId: text('auth_user_id').notNull().references(() => authUser.id, { onDelete: 'cascade' }),
  discordSubject: text('discord_subject').notNull(),
  displayName: text('display_name').notNull(),
  profileImageUrl: text('profile_image_url'),
  status: text().notNull().default('active'),
  role: text().notNull().default('member'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('members_auth_user_unique').on(table.authUserId),
  uniqueIndex('members_discord_subject_unique').on(table.discordSubject),
])

export const discordDeliveryPreferences = pgTable('discord_delivery_preferences', {
  memberId: uuid('member_id').primaryKey().references(() => members.id, { onDelete: 'cascade' }),
  generation: integer().notNull().default(0),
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
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('steam_games_name_index').on(table.name)])

export const steamCatalogSync = pgTable('steam_catalog_sync', {
  id: integer().primaryKey(),
  lastAppId: integer('last_app_id'),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  nextSyncAt: timestamp('next_sync_at', { withTimezone: true }),
}, (table) => [check('steam_catalog_sync_id_one', sql`${table.id} = 1`)])

export const notificationProviderControls = pgTable('notification_provider_controls', {
  provider: text().primaryKey(),
  globalRateLimitedUntil: timestamp('global_rate_limited_until', { withTimezone: true }),
  credentialBlockedAt: timestamp('credential_blocked_at', { withTimezone: true }),
  blockReason: text('block_reason'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const notificationOutbox = pgTable('notification_outbox', {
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
])
