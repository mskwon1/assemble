import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { databaseUrlFromEnvironment } from '../src/db/database-url'
import { migrateDatabase } from '../src/db/migrate'

const testConnectionString = databaseUrlFromEnvironment({ purpose: 'test' })

async function resetTestDatabase(): Promise<void> {
  const client = new Client({ connectionString: testConnectionString })
  await client.connect()
  try {
    await client.query('DROP TABLE IF EXISTS enrollment_intents, invitations, members, account, session, verification, "user", runtime_schema_version CASCADE')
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
    expect(firstState.journal).toHaveLength(2)
    expect(firstState.runtimeRows).toEqual([])
    expect(firstState.tableNames.map((table) => table.table_name)).toEqual([
      'account',
      'enrollment_intents',
      'invitations',
      'members',
      'runtime_schema_version',
      'session',
      'user',
      'verification',
    ])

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
})
