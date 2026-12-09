import { setTimeout as sleep } from 'node:timers/promises'
import { pollInteractions, pollNotificationsAndCards } from './batches.js'
import { runDiscordEventSyncBatch } from '../modules/discord-events/worker.server.js'
import { runDiscordChannelStatusBatch } from '../modules/discord-channel-status/worker.server.js'
import { synchronizeSteamCatalogPage } from '../modules/games/service.js'
import { refreshOnePopularity } from '../modules/games/popularity.server.js'
import { refreshOneSteamKoreanPrice } from '../modules/games/store-price-cache.server.js'
import { causeOf, writeDiagnostic } from '../observability/failure.server.js'

export async function processDueWork(signal: AbortSignal, mode: 'wake' | 'sweep' = 'sweep'): Promise<void> {
  // An interactive wake delivers the new receipts immediately. A scheduled sweep starts all queues independently.
  const inbox = Promise.allSettled([pollInteractions(signal)])
  if (mode === 'wake') await inbox
  const deliveries = await Promise.allSettled([
    pollNotificationsAndCards(signal),
    runDiscordEventSyncBatch({ signal }),
    runDiscordChannelStatusBatch({ signal }),
  ])
  if ([...await inbox, ...deliveries].some((outcome) => outcome.status === 'rejected')) {
    throw new Error('Discord work batch failed')
  }
}

type RefreshResult = { readonly kind: 'claimed' } | { readonly kind: 'idle' | 'wait'; readonly waitMilliseconds: number }

export async function drainSteamRefresh(refresh: () => Promise<RefreshResult>, signal: AbortSignal,
  pause: (ms: number) => Promise<void> = ms => sleep(ms, undefined, { signal })): Promise<void> {
  // The shared DB enforces each provider's rate limit even if two invocations overlap.
  for (let attempt = 0; attempt < 8 && !signal.aborted; attempt++) {
    const result = await refresh()
    if (result.kind === 'idle' || (result.kind === 'wait' && result.waitMilliseconds > 5000) || attempt === 7) return
    const delay = result.kind === 'claimed' ? 5000 : Math.max(1, result.waitMilliseconds)
    try { await pause(delay) } catch (error) { if (!signal.aborted) throw error }
  }
}

export async function processSteamPage(signal: AbortSignal): Promise<void> {
  signal = AbortSignal.any([signal, AbortSignal.timeout(90_000)])
  const jobs: { operation: 'price' | 'catalog' | 'popularity'; run: () => Promise<unknown> }[] = [
    { operation: 'price', run: () => drainSteamRefresh(() => refreshOneSteamKoreanPrice({ signal }), signal) },
  ]
  if (process.env.STEAM_API_KEY) {
    jobs.push(
      { operation: 'catalog', run: () => synchronizeSteamCatalogPage({ signal, pageSize: 500 }) },
      { operation: 'popularity', run: () => drainSteamRefresh(() => refreshOnePopularity({ signal }), signal) },
    )
  }
  const results = await Promise.allSettled(jobs.map(async job => job.run()))
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      writeDiagnostic({ event: 'steam_work', operation: jobs[index]!.operation, outcome: 'failed', cause: causeOf(result.reason) })
    }
  }
  if (results.some((outcome) => outcome.status === 'rejected')) throw new Error('Steam work batch failed')
}
