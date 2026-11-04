import { Client } from 'pg'
import { databaseUrlFromEnvironment } from '../db/database-url.js'

async function checkDatabase(): Promise<void> {
  const client = new Client({
    connectionString: databaseUrlFromEnvironment({ purpose: 'application' }),
  })

  await client.connect()
  try {
    await client.query('SELECT 1')
  } finally {
    await client.end()
  }
}

async function run(): Promise<void> {
  await checkDatabase()
  process.stdout.write('Worker database check completed.\n')

  if (process.argv.includes('--once')) {
    return
  }

  await new Promise<void>((resolve) => {
    const keepAlive = setInterval(() => undefined, 60_000)
    const stop = () => {
      clearInterval(keepAlive)
      resolve()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Worker failed.'
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
})
