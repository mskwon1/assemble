import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import { databaseUrlFromEnvironment } from './database-url.js'

const migrationsDirectory = fileURLToPath(new URL('../../drizzle', import.meta.url))

export async function migrateDatabase({ purpose }: { purpose: 'application' | 'test' }): Promise<void> {
  const connectionString = databaseUrlFromEnvironment({ purpose })
  const pool = new Pool({ connectionString })
  const db = drizzle({ client: pool })

  try {
    await migrate(db, { migrationsFolder: migrationsDirectory })
  } finally {
    await pool.end()
  }
}

const isTestRun = process.argv.includes('--test')

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrateDatabase({ purpose: isTestRun ? 'test' : 'application' })
    .then(() => {
      process.stdout.write('Migrations completed.\n')
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : 'Migration failed.'
      process.stderr.write(`${message}\n`)
      process.exitCode = 1
    })
}
