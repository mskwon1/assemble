import { describe, expect, it } from 'vitest'
import { runSteamCatalogLoop } from '../src/worker/steam-loop'

describe('Steam worker loop', () => {
  it('retries after a transient failure and runs a later synchronization', async () => {
    let attempts = 0
    let running = true
    const waits: number[] = []
    const messages: string[] = []
    await runSteamCatalogLoop({
      isRunning: () => running,
      report: (message) => messages.push(message),
      sleep: async (milliseconds) => { waits.push(milliseconds) },
      syncDelay: async () => 24 * 60 * 60 * 1000,
      synchronize: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('temporary provider failure')
        running = false
        return 'complete'
      },
    })
    expect(attempts).toBe(2)
    expect(waits).toEqual([30_000, 24 * 60 * 60 * 1000])
    expect(messages).toEqual([
      'Steam catalog synchronization failed; retrying later.',
      'Steam catalog synchronization: complete.',
    ])
  })
})
