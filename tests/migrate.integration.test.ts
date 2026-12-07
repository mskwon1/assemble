import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'

const testConnectionString = databaseUrlFromEnvironment({ purpose: 'test' })

async function resetTestDatabase(): Promise<void> {
  const client = new Client({ connectionString: testConnectionString })
  await client.connect()
  try {
    await client.query('DROP TABLE IF EXISTS account_workspace_preferences, discord_recruitment_announcements, discord_workspace_setup_receipts, guild_workspaces, guild_recruitment_invites, event_recruitment_invitations, discord_channel_status_bindings, discord_channel_status_settings, discord_interaction_inbox, discord_interaction_action_bindings, discord_event_sync_attempts, discord_event_sync_jobs, discord_event_bindings, discord_event_publication_settings, event_host_transfers, proposal_responses, event_schedule_proposals, availability_ranges, availability_responses, event_cancellation_recipients, event_cancellations, availability_rounds, event_participations, event_commands, events, notification_outbox, notification_provider_controls, game_interests, curated_games, steam_kr_store_items, steam_game_search_metadata, steam_popularity_control, steam_price_control, steam_games, steam_catalog_sync, discord_delivery_challenges, discord_delivery_preferences, discord_link_intents, enrollment_intents, invitations, members, account, session, verification, "user", runtime_schema_version CASCADE')
    await client.query('DROP FUNCTION IF EXISTS refresh_recruitment_announcement(), enforce_event_workspace(), assert_same_event_member_workspace(), assert_recruitment_invite_workspace(), prevent_workspace_move()')
    await client.query('DELETE FROM drizzle."__drizzle_migrations"')
  } catch (error: unknown) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
    if (code !== '42P01' && code !== '3F000') {
      throw error
    }
  } finally {
    await client.end()
  }
}

type JournalRow = {
  readonly hash: string
  readonly created_at: string
}

async function inspectMigrationState(): Promise<{
  readonly journal: readonly JournalRow[]
  readonly runtimeRows: readonly { readonly id: number }[]
  readonly tableNames: readonly { readonly table_name: string }[]
}> {
  const client = new Client({ connectionString: testConnectionString })
  await client.connect()
  try {
    const journal = await client.query<JournalRow>(
      'SELECT hash, created_at::text FROM drizzle."__drizzle_migrations" ORDER BY id',
    )
    const runtimeRows = await client.query<{ readonly id: number }>(
      'SELECT id FROM "runtime_schema_version" ORDER BY id',
    )
    const tableNames = await client.query<{ readonly table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    )
    return { journal: journal.rows, runtimeRows: runtimeRows.rows, tableNames: tableNames.rows }
  } finally {
    await client.end()
  }
}

describe('runtime migration', () => {
  beforeAll(resetTestDatabase)
  afterAll(resetTestDatabase)

  it('creates the runtime table and official journal once without losing data on rerun', async () => {
    await expect(migrateDatabase({ purpose: 'test' })).resolves.toBeUndefined()
    const firstState = await inspectMigrationState()
    const journal = JSON.parse(await readFile(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8')) as { entries: { when: number }[] }
    expect(firstState.journal.map(row => row.created_at)).toEqual(journal.entries.map(entry => String(entry.when)))
    expect(firstState.runtimeRows).toEqual([])
    expect(firstState.tableNames.map((table) => table.table_name)).toEqual([
      'account',
      'account_workspace_preferences',
      'availability_ranges',
      'availability_responses',
      'availability_rounds',
      'curated_games',
      'discord_channel_status_bindings',
      'discord_channel_status_settings',
      'discord_delivery_challenges',
      'discord_delivery_preferences',
      'discord_event_bindings',
      'discord_event_publication_settings',
      'discord_event_sync_attempts',
      'discord_event_sync_jobs',
      'discord_interaction_action_bindings',
      'discord_interaction_inbox',
      'discord_recruitment_announcements',
      'discord_workspace_setup_receipts',
      'enrollment_intents',
      'event_cancellation_recipients',
      'event_cancellations',
      'event_commands',
      'event_host_transfers',
      'event_participations',
      'event_recruitment_invitations',
      'event_schedule_proposals',
      'events',
      'game_catalog',
      'game_interests',
      'guild_recruitment_invites',
      'guild_workspaces',
      'invitations',
      'members',
      'notification_outbox',
      'notification_provider_controls',
      'proposal_responses',
      'runtime_schema_version',
      'session',
      'steam_catalog_sync',
      'steam_game_search_metadata',
      'steam_games',
      'steam_kr_store_items',
      'steam_popularity_control',
      'steam_price_control',
      'user',
      'verification',
    ])
    const singleton = await querySingletonConstraint()
    expect(singleton).toBe(true)

    const client = new Client({ connectionString: testConnectionString })
    await client.connect()
    try {
      await client.query('INSERT INTO "runtime_schema_version" (id) VALUES (1)')
    } finally {
      await client.end()
    }

    await expect(migrateDatabase({ purpose: 'test' })).resolves.toBeUndefined()
    const secondState = await inspectMigrationState()
    expect(secondState.journal).toEqual(firstState.journal)
    expect(secondState.runtimeRows).toEqual([{ id: 1 }])
  })

  it('preserves a dated recruitment when applying the undecided-period migration', async () => {
    const client = new Client({ connectionString: testConnectionString })
    await client.connect()
    try {
      await client.query('BEGIN')
      // Restore the pre-0017 events shape within this rolled-back transaction.
      await client.query('DROP TRIGGER recruitment_announcement_changed ON events')
      await client.query('ALTER TABLE events DROP CONSTRAINT events_period_bounds_check, DROP CONSTRAINT events_description_check, DROP CONSTRAINT events_period_kind_check, DROP COLUMN description, ALTER COLUMN period_starts_at SET NOT NULL, ALTER COLUMN period_ends_at SET NOT NULL')
      await client.query("ALTER TABLE events ADD CONSTRAINT events_period_kind_check CHECK (period_kind IN ('week','month'))")
      await client.query("INSERT INTO \"user\" (id,name,email) VALUES ('migration-host','Migration host','migration@fixture.invalid')")
      const host = await client.query<{ readonly id: string }>("INSERT INTO members (auth_user_id,discord_subject,display_name,status) VALUES ('migration-host','migration-subject','Migration host','active') RETURNING id")
      await client.query("INSERT INTO steam_games (app_id,name) VALUES (730,'Migration fixture')")
      const event = await client.query<{ readonly id: string }>("INSERT INTO events (game_app_id,host_member_id,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes) VALUES (730,$1,'week','2099-01-04T15:00:00Z','2099-01-11T15:00:00Z',2,4,60) RETURNING id", [host.rows[0]!.id])
      const before = await client.query('SELECT to_jsonb(events) AS value FROM events WHERE id=$1', [event.rows[0]!.id])
      const migration = await readFile(new URL('../drizzle/0017_undecided_recruitment.sql', import.meta.url), 'utf8')
      for (const statement of migration.split('--> statement-breakpoint')) await client.query(statement)
      const after = await client.query("SELECT to_jsonb(events)-'description' AS value,description FROM events WHERE id=$1", [event.rows[0]!.id])
      expect(after.rows).toEqual([{ ...before.rows[0], description: null }])
      await client.query("INSERT INTO events (game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes,description) VALUES (730,$1,'undecided',2,4,60,'함께 해요')", [host.rows[0]!.id])
      expect((await client.query("SELECT period_starts_at,period_ends_at FROM events WHERE period_kind='undecided'")).rows).toEqual([{ period_starts_at: null, period_ends_at: null }])
    } finally {
      await client.query('ROLLBACK')
      await client.end()
    }
  })

  it('refuses to rename populated Kakao member data into a Discord identity', async () => {
    const client = new Client({ connectionString: testConnectionString })
    await client.connect()
    try {
      await client.query('DROP TABLE IF EXISTS account_workspace_preferences, enrollment_intents, invitations, members, account, session, verification, "user", runtime_schema_version CASCADE')
      const legacySchema = await readFile(new URL('../drizzle/0001_round_agent_zero.sql', import.meta.url), 'utf8')
      for (const statement of legacySchema.split('--> statement-breakpoint')) {
        await client.query(statement)
      }
      await client.query("INSERT INTO \"user\" (id, name, email) VALUES ('legacy-user', 'Legacy', 'legacy@kakao.placeholder.invalid')")
      await client.query("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('legacy-account', 'legacy-subject', 'kakao', 'legacy-user')")
      await client.query("INSERT INTO members (auth_user_id, kakao_subject, display_name) VALUES ('legacy-user', 'legacy-subject', 'Legacy')")
      const journalBefore = await client.query<JournalRow>('SELECT hash, created_at::text FROM drizzle."__drizzle_migrations" ORDER BY id')
      const cutover = await readFile(new URL('../drizzle/0002_discord_identity_cutover.sql', import.meta.url), 'utf8')
      await expect(client.query(cutover.replaceAll('--> statement-breakpoint', ''))).rejects.toThrow('explicit owner-approved member mapping')
      const legacy = await client.query<{ readonly kakao_subject: string }>('SELECT kakao_subject FROM members')
      expect(legacy.rows).toEqual([{ kakao_subject: 'legacy-subject' }])
      const accounts = await client.query<{ readonly account_id: string; readonly provider_id: string }>('SELECT account_id, provider_id FROM account')
      expect(accounts.rows).toEqual([{ account_id: 'legacy-subject', provider_id: 'kakao' }])
      const journalAfter = await client.query<JournalRow>('SELECT hash, created_at::text FROM drizzle."__drizzle_migrations" ORDER BY id')
      expect(journalAfter.rows).toEqual(journalBefore.rows)
    } finally {
      await client.end()
    }
  })
})

async function querySingletonConstraint(): Promise<boolean> {
  const client = new Client({ connectionString: testConnectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly exists: boolean }>("SELECT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'steam_catalog_sync_id_one') AS exists")
    return result.rows[0]?.exists === true
  } finally {
    await client.end()
  }
}
