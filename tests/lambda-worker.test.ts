import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pollInteractions, pollNotificationsAndCards } from '../src/worker/batches.js'
import { runDiscordChannelStatusBatch } from '../src/modules/discord-channel-status/worker.server.js'
import { runDiscordEventSyncBatch } from '../src/modules/discord-events/worker.server.js'
import { drainSteamRefresh, processDueWork, processSteamPage } from '../src/worker/lambda.js'
import { synchronizeSteamCatalogPage } from '../src/modules/games/service.js'
import { refreshOnePopularity } from '../src/modules/games/popularity.server.js'
import { refreshOneSteamKoreanPrice } from '../src/modules/games/store-price-cache.server.js'

vi.mock('../src/modules/games/service.js', () => ({ synchronizeSteamCatalogPage: vi.fn() }))
vi.mock('../src/modules/games/popularity.server.js', () => ({ refreshOnePopularity: vi.fn() }))
vi.mock('../src/modules/games/store-price-cache.server.js', () => ({ refreshOneSteamKoreanPrice: vi.fn() }))

vi.mock('../src/worker/batches.js', () => ({ pollInteractions: vi.fn(), pollNotificationsAndCards: vi.fn() }))
vi.mock('../src/modules/discord-channel-status/worker.server.js', () => ({ runDiscordChannelStatusBatch: vi.fn() }))
vi.mock('../src/modules/discord-events/worker.server.js', () => ({ runDiscordEventSyncBatch: vi.fn() }))
const signal = new AbortController().signal
beforeEach(() => vi.clearAllMocks())
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('bounded Lambda worker', () => {
  it('reports every rejected Steam operation without leaking its exception or suppressing the batch failure', async () => {
    const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    vi.stubEnv('STEAM_API_KEY', 'private-canary')
    vi.mocked(refreshOneSteamKoreanPrice).mockRejectedValueOnce(new Error('Steam Korean price request failed (503).'))
    vi.mocked(synchronizeSteamCatalogPage).mockRejectedValueOnce(new TypeError('private-canary', { cause: { code: 'EAI_AGAIN' } }))
    vi.mocked(refreshOnePopularity).mockRejectedValueOnce({ message: 'private-canary', code: 'private-canary' })
    await expect(processSteamPage(signal)).rejects.toThrow(/^Steam work batch failed$/)
    expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      expect.objectContaining({ event: 'steam_work', operation: 'price', outcome: 'failed', cause: 'steam_http_5xx' }),
      expect.objectContaining({ event: 'steam_work', operation: 'catalog', outcome: 'failed', cause: 'dns_temporary' }),
      expect.objectContaining({ event: 'steam_work', operation: 'popularity', outcome: 'failed', cause: 'unclassified' }),
    ])
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-canary')
  })

  it('skips jobs without a key and keeps normal Steam backoff quiet', async () => {
    const log = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    vi.stubEnv('STEAM_API_KEY', '')
    vi.mocked(refreshOneSteamKoreanPrice).mockResolvedValueOnce({ kind: 'wait', waitMilliseconds: 60_000 })
    await processSteamPage(signal)
    expect(log).not.toHaveBeenCalled()
    vi.mocked(refreshOneSteamKoreanPrice).mockRejectedValueOnce(new SyntaxError())
    await expect(processSteamPage(signal)).rejects.toThrow('Steam work batch failed')
    expect(log).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(log.mock.calls[0]![0]))).toMatchObject({ operation: 'price', cause: 'syntax_error' })
    expect(synchronizeSteamCatalogPage).not.toHaveBeenCalled()
    expect(refreshOnePopularity).not.toHaveBeenCalled()
  })

  it.each(['sweep', 'wake'] as const)('isolates or orders deliveries for %s', async mode => {
    let release!: (value: number) => void
    vi.mocked(pollInteractions).mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    const pending = processDueWork(signal, mode)
    expect(vi.mocked(pollNotificationsAndCards).mock.calls.length).toBe(mode === 'sweep' ? 1 : 0)
    release(1)
    await pending
    expect(runDiscordEventSyncBatch).toHaveBeenCalledTimes(1)
    expect(runDiscordChannelStatusBatch).toHaveBeenCalledTimes(1)
    expect(pollNotificationsAndCards).toHaveBeenCalledTimes(1)
  })

  it('drains two five-minute batches of thirteen due games with provider spacing and stops when idle', async () => {
    let completed = 0
    const pause = vi.fn(async (milliseconds: number) => { expect(milliseconds).toBe(5000) })
    const refresh = async () => {
      if (completed === 13) return { kind: 'idle' as const, waitMilliseconds: 60_000 }
      completed++
      return { kind: 'claimed' as const }
    }
    await drainSteamRefresh(refresh, signal, pause)
    expect(completed).toBe(8)
    await drainSteamRefresh(refresh, signal, pause)
    expect(completed).toBe(13)
    expect(pause).toHaveBeenCalledTimes(12)
    const backoff = vi.fn(async () => ({ kind: 'wait' as const, waitMilliseconds: 60_000 }))
    await drainSteamRefresh(backoff, signal, async () => { throw new Error('Long backoff must release the invocation') })
    expect(backoff).toHaveBeenCalledTimes(1)
  })
})
