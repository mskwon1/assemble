import { integer, pgTable, timestamp } from 'drizzle-orm/pg-core'

export const runtimeSchemaVersion = pgTable('runtime_schema_version', {
  id: integer().primaryKey(),
  appliedAt: timestamp('applied_at', { withTimezone: true }).notNull().defaultNow(),
})
