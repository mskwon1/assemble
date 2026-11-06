import { parseDatabaseUrl } from '../../src/db/database-url'

const fallback = 'postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test'

export const testDatabaseUrl = parseDatabaseUrl({
  value: process.env.TEST_DATABASE_URL ?? fallback,
  purpose: 'test',
}).toString()
