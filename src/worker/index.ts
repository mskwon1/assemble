import { Client } from 'pg'
import { databaseUrlFromEnvironment } from '../db/database-url.js'
import { runSteamCatalogLoop } from './steam-loop.js'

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

async function runConfiguredSteamCatalogLoop(): Promise<void> {
  const { steamCatalogSyncDelay, synchronizeSteamCatalogPage } = await import('../modules/games/service.js')
  return runSteamCatalogLoop({
    report: (message) => process.stdout.write(`${message}\n`),
    syncDelay: steamCatalogSyncDelay,
    synchronize: synchronizeSteamCatalogPage,
  })
}

async function run(): Promise<void> {
  await checkDatabase()
  process.stdout.write('Worker database check completed.\n')

  if (!process.env.STEAM_API_KEY) {
    process.stdout.write('Steam catalog synchronization is not configured.\n')
    if (process.argv.includes('--once')) return
  } else if (process.argv.includes('--once')) {
    const { synchronizeSteamCatalogPage } = await import('../modules/games/service.js')
    const result = await synchronizeSteamCatalogPage()
    process.stdout.write(`Steam catalog synchronization: ${result}.\n`)
    return
  }

  if (process.env.STEAM_API_KEY) return runConfiguredSteamCatalogLoop()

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
