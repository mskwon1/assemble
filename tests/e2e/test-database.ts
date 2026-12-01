import { parseDatabaseUrl } from '../../src/db/database-url'

const fallback = 'postgresql://assemble:assemble_test@127.0.0.1:55433/assemble_test'

export const testDatabaseUrl = parseDatabaseUrl({
  value: process.env.TEST_DATABASE_URL ?? fallback,
  purpose: 'test',
}).toString()
