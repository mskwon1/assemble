export type DatabasePurpose = 'application' | 'test'

const testDatabaseName = 'game_schedule_test'
const testDatabasePort = '55433'

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

export function parseDatabaseUrl({ value, purpose }: { value: string; purpose: DatabasePurpose }): URL {
  let url: URL

  try {
    url = new URL(value)
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.')
  }

  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL must use the postgresql protocol.')
  }

  if (purpose === 'test') {
    const databaseName = url.pathname.slice(1)
    const port = url.port || '5432'

    if (
      databaseName !== testDatabaseName ||
      port !== testDatabasePort ||
      !isLoopbackHost(url.hostname) ||
      url.search ||
      url.hash
    ) {
      throw new Error(
        `TEST_DATABASE_URL must target local ${testDatabaseName} on port ${testDatabasePort}.`,
      )
    }
  }

  return url
}

export function databaseUrlFromEnvironment({ purpose }: { purpose: DatabasePurpose }): string {
  const variableName = purpose === 'test' ? 'TEST_DATABASE_URL' : 'DATABASE_URL'
  const value = process.env[variableName]

  if (!value) {
    throw new Error(`${variableName} is required.`)
  }

  return parseDatabaseUrl({ value, purpose }).toString()
}
