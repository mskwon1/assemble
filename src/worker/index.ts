import { Client, DatabaseError } from 'pg'
import { fileURLToPath } from 'node:url'
import { databaseUrlFromEnvironment } from '../db/database-url.js'
import { runSteamCatalogLoop } from './steam-loop.js'
import { runSteamPopularityLoop } from './steam-popularity-loop.js'
import { runSteamPriceLoop } from './steam-price-loop.js'
import { productionNotificationRegistry, runNotificationBatch, withNotificationPool } from '../modules/notifications/service.js'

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

async function runConfiguredSteamCatalogLoop(isRunning: () => boolean, signal?: AbortSignal): Promise<void> {
  const { steamCatalogSyncDelay, synchronizeSteamCatalogPage } = await import('../modules/games/service.js')
  return runSteamCatalogLoop({
    report: (message) => process.stdout.write(`${message}\n`),
    isRunning,
    signal,
    syncDelay: steamCatalogSyncDelay,
    synchronize: () => synchronizeSteamCatalogPage({ signal }),
  })
}

async function runConfiguredSteamPopularityLoop(isRunning: () => boolean, signal?: AbortSignal): Promise<void> {
  return runSteamPopularityLoop({ isRunning, signal, report: (message) => process.stdout.write(`${message}\n`) })
}

async function runConfiguredSteamPopularityOnce(signal?: AbortSignal): Promise<string> {
  const { refreshOnePopularity } = await import('../modules/games/popularity.server.js')
  return (await refreshOnePopularity({ signal })).kind
}

async function runConfiguredSteamPriceOnce(signal?: AbortSignal): Promise<string> {
  const { refreshOneSteamKoreanPrice } = await import('../modules/games/store-price-cache.server.js')
  return (await refreshOneSteamKoreanPrice({ signal })).kind
}

async function runConfiguredSteamPriceLoop(isRunning: () => boolean, signal?: AbortSignal): Promise<void> {
  return runSteamPriceLoop({ isRunning, signal, report: (message) => process.stdout.write(`${message}\n`) })
}

export type WorkerDependencies = {
  readonly once?: boolean
  readonly signal?: AbortSignal
  readonly discordEventPollIntervalMilliseconds?: number
  readonly discordChannelStatusPollIntervalMilliseconds?: number
  readonly pollIntervalMilliseconds?: number
  readonly pollDiscordEvents?: () => Promise<number>
  readonly pollDiscordChannelStatus?: () => Promise<number>
  readonly pollDiscordInteractions?: () => Promise<number>
  readonly interactionPollIntervalMilliseconds?: number
  readonly pollNotifications?: () => Promise<number>
  readonly runSteamOnce?: () => Promise<string>
  readonly runSteamPopularityOnce?: () => Promise<string>
  readonly runSteamPriceOnce?: () => Promise<string>
  readonly runSteamLoop?: (isRunning: () => boolean, signal?: AbortSignal) => Promise<void>
  readonly runSteamPopularityLoop?: (isRunning: () => boolean, signal?: AbortSignal) => Promise<void>
  readonly runSteamPriceLoop?: (isRunning: () => boolean, signal?: AbortSignal) => Promise<void>
  readonly steamConfigured?: boolean
  readonly steamPriceConfigured?: boolean
}

function sleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const done = () => { if (timer) clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
    timer = setTimeout(done, milliseconds)
    signal?.addEventListener('abort', done, { once: true })
  })
}

function pollingFailureCategory(error: unknown): string {
  if (error instanceof DatabaseError) return 'database'
  if (error instanceof Error && error.name === 'TimeoutError') return 'timeout'

  // Node fetch wraps socket errors in a TypeError with the original error as its cause.
  const cause = error instanceof Error && error.cause ? error.cause : error
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : undefined
  switch (code) {
    case 'ETIMEDOUT':
    case 'UND_ERR_CONNECT_TIMEOUT':
    case 'UND_ERR_HEADERS_TIMEOUT':
    case 'UND_ERR_BODY_TIMEOUT':
      return 'timeout'
    case 'ECONNREFUSED':
    case 'ECONNRESET':
    case 'EHOSTUNREACH':
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
    case 'UND_ERR_SOCKET':
      return 'connection'
    default:
      return 'unexpected'
  }
}

function reportPollingFailure(loop: string, error: unknown): void {
  process.stderr.write(`${loop} worker polling failed (${pollingFailureCategory(error)}).\n`)
}

export async function runWorker(input: WorkerDependencies = {}): Promise<void> {
  const once = input.once ?? false
  const signal = input.signal
  const isRunning = () => !signal?.aborted
  const pollNotifications = input.pollNotifications ?? (() => withNotificationPool(async (client) => {
    const sent = await runNotificationBatch({ client, registry: productionNotificationRegistry, signal })
    const { syncRecruitmentCards } = await import('../modules/notifications/recruitment-cards.server.js')
    await syncRecruitmentCards(client, undefined, signal)
    return sent
  }))
  const pollDiscordEvents = input.pollDiscordEvents ?? (() => import('../modules/discord-events/worker.server.js').then(async ({ runDiscordEventSyncBatch }) => runDiscordEventSyncBatch({ signal })))
  const pollDiscordChannelStatus = input.pollDiscordChannelStatus ?? (() => import('../modules/discord-channel-status/worker.server.js').then(async ({ runDiscordChannelStatusBatch }) => runDiscordChannelStatusBatch({ signal })))
  const pollDiscordInteractions = input.pollDiscordInteractions ?? (() => Promise.all([import('../modules/discord/interactions.server.js'), import('../modules/discord/commands/production.server.js'), import('../modules/notifications/discord-client.js')]).then(async ([interactions, commands, discord]) => {
    const client = discord.createDiscordClient()
    return interactions.runDiscordInteractionBatch({ signal, registry: commands.productionInteractionRegistry, statusRegistry: commands.productionInteractionStatusRegistry, sourceMessageUpdater: client.clearMessageComponents ? { clearMessageComponents: client.clearMessageComponents } : undefined })
  }))
  const steamConfigured = input.steamConfigured ?? Boolean(process.env.STEAM_API_KEY)
  const runSteamOnce = input.runSteamOnce ?? (() => import('../modules/games/service.js').then(async ({ synchronizeSteamCatalogPage }) => synchronizeSteamCatalogPage({ signal })))
  const runSteamPopularityOnce = input.runSteamPopularityOnce ?? (() => runConfiguredSteamPopularityOnce(signal))
  const steamPriceConfigured = input.steamPriceConfigured ?? Boolean(process.env.DATABASE_URL)
  const runSteamPriceOnce = input.runSteamPriceOnce ?? (() => runConfiguredSteamPriceOnce(signal))
  const runLoop = input.runSteamLoop ?? ((running) => runConfiguredSteamCatalogLoop(running, signal))
  const runPopularityLoop = input.runSteamPopularityLoop ?? ((running) => runConfiguredSteamPopularityLoop(running, signal))
  const runPriceLoop = input.runSteamPriceLoop ?? ((running) => runConfiguredSteamPriceLoop(running, signal))
  if (once) {
    const notifications = pollNotifications()
    const events = pollDiscordEvents()
    const channelStatus = pollDiscordChannelStatus()
    const interactions = pollDiscordInteractions()
    const steam = steamConfigured
      ? runSteamOnce()
      : Promise.resolve('not configured')
    const popularity = steamConfigured ? runSteamPopularityOnce() : Promise.resolve('not configured')
    const price = steamPriceConfigured ? runSteamPriceOnce() : Promise.resolve('not configured')
    const [count, eventCount, channelStatusCount, interactionCount, result, popularityResult, priceResult] = await Promise.all([notifications, events, channelStatus, interactions, steam, popularity, price])
    process.stdout.write(`Notification batch: ${count}.\nDiscord event batch: ${eventCount}.\nDiscord channel status batch: ${channelStatusCount}.\nDiscord interaction batch: ${interactionCount}.\nSteam catalog synchronization: ${result}.\nSteam popularity refresh: ${popularityResult}.\nSteam Korean price refresh: ${priceResult}.\n`)
    return
  }

  const notifications = (async () => {
    while (isRunning()) {
      await pollNotifications().catch((error: unknown) => reportPollingFailure('Notification', error))
      await sleep(input.pollIntervalMilliseconds ?? 15_000, signal)
    }
  })()
  const steam = steamConfigured ? runLoop(isRunning, signal) : Promise.resolve()
  const popularity = steamConfigured ? runPopularityLoop(isRunning, signal) : Promise.resolve()
  const prices = steamPriceConfigured ? runPriceLoop(isRunning, signal) : Promise.resolve()
  const discordEvents = (async () => {
    while (isRunning()) {
      await pollDiscordEvents().catch((error: unknown) => reportPollingFailure('Discord event', error))
      await sleep(input.discordEventPollIntervalMilliseconds ?? 15_000, signal)
    }
  })()
  const channelStatus = (async () => {
    while (isRunning()) {
      await pollDiscordChannelStatus().catch((error: unknown) => reportPollingFailure('Discord channel status', error))
      await sleep(input.discordChannelStatusPollIntervalMilliseconds ?? 5_000, signal)
    }
  })()
  const interactions = (async () => {
    while (isRunning()) {
      await pollDiscordInteractions().catch((error: unknown) => reportPollingFailure('Discord interaction', error))
      await sleep(input.interactionPollIntervalMilliseconds ?? 1_000, signal)
    }
  })()
  if (!steamConfigured) process.stdout.write('Steam catalog synchronization is not configured.\n')
  await Promise.all([notifications, discordEvents, channelStatus, interactions, steam, popularity, prices])
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  checkDatabase()
    .then(() => { process.stdout.write('Worker database check completed.\n'); return runWorker({ once: process.argv.includes('--once'), signal: controller.signal }) })
    .catch(() => {
      process.stderr.write('Worker failed.\n')
      process.exitCode = 1
    })
}
