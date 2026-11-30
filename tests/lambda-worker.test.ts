import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pollInteractions, pollNotificationsAndCards } from '../src/worker/batches.js'
import { runDiscordChannelStatusBatch } from '../src/modules/discord-channel-status/worker.server.js'
import { runDiscordEventSyncBatch } from '../src/modules/discord-events/worker.server.js'
import { drainSteamRefresh, processDueWork } from '../src/worker/lambda.js'

vi.mock('../src/worker/batches.js', () => ({ pollInteractions: vi.fn(), pollNotificationsAndCards: vi.fn() }))
vi.mock('../src/modules/discord-channel-status/worker.server.js', () => ({ runDiscordChannelStatusBatch: vi.fn() }))
vi.mock('../src/modules/discord-events/worker.server.js', () => ({ runDiscordEventSyncBatch: vi.fn() }))
const signal = new AbortController().signal
beforeEach(() => vi.clearAllMocks())

describe('bounded Lambda worker', () => {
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
