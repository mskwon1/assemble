import { describe, expect, it } from 'vitest'
import { runSteamPopularityLoop } from '../src/worker/steam-popularity-loop'

describe('Steam popularity loop', () => {
  it('uses claimed, control wait, idle, and 429 delays distinctly', async () => {
    const waits: number[] = []
    let attempt = 0
    let running = true
    await runSteamPopularityLoop({
      isRunning: () => running,
      sleep: async (milliseconds) => { waits.push(milliseconds) },
      refresh: async () => { attempt += 1; if (attempt === 1) return { kind: 'claimed', appId: 1, token: 'one' }; if (attempt === 2) return { kind: 'wait', waitMilliseconds: 5_000 }; if (attempt === 3) return { kind: 'wait', waitMilliseconds: 900_000 }; running = false; return { kind: 'idle', waitMilliseconds: 60_000 } },
    })
    expect(waits).toEqual([5_000, 5_000, 900_000, 60_000])
  })

  it('stops the default sleep and does not refresh again after abort', async () => {
    const controller = new AbortController()
    let count = 0
    const loop = runSteamPopularityLoop({ signal: controller.signal, refresh: async () => { count += 1; return { kind: 'idle', waitMilliseconds: 60_000 } } })
    await new Promise((resolve) => setTimeout(resolve, 0))
    controller.abort()
    await expect(Promise.race([loop, new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('Popularity loop did not stop')), 250))])).resolves.toBeUndefined()
    expect(count).toBe(1)
  })
})
