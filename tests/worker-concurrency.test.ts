import { describe, expect, it, vi } from 'vitest'
import { DatabaseError } from 'pg'
import { runWorker } from '../src/worker/index.js'
import { runSteamCatalogLoop } from '../src/worker/steam-loop.js'

describe('worker orchestration', () => {
  it('starts a due-notification poll without waiting for a slow Steam once run', async () => {
    let notificationStarted: (() => void) | undefined
    const notificationStart = new Promise<void>((resolve) => { notificationStarted = resolve })
    let finishSteam: (() => void) | undefined
    const steamPending = new Promise<string>((resolve) => { finishSteam = () => resolve('complete') })
    const worker = runWorker({
      once: true,
      steamConfigured: true,
      steamPriceConfigured: false,
      pollNotifications: async () => { notificationStarted!(); return 1 },
      pollDiscordEvents: async () => 0,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => 0,
      runSteamOnce: async () => steamPending,
      runSteamPopularityOnce: async () => 'idle',
    })
    await notificationStart
    finishSteam!()
    await expect(worker).resolves.toBeUndefined()
  })

  it('starts a due-notification poll while the Discord event batch is slow', async () => {
    let notificationStarted: (() => void) | undefined
    const notificationStart = new Promise<void>((resolve) => { notificationStarted = resolve })
    let finishEvents: (() => void) | undefined
    const eventsPending = new Promise<number>((resolve) => { finishEvents = () => resolve(1) })
    const worker = runWorker({
      once: true,
      steamConfigured: false,
      steamPriceConfigured: false,
      pollNotifications: async () => { notificationStarted!(); return 1 },
      pollDiscordEvents: async () => eventsPending,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => 0,
    })
    await notificationStart
    finishEvents!()
    await expect(worker).resolves.toBeUndefined()
  })

  it('forwards the shutdown signal to the configured Steam loop and exits after it aborts', async () => {
    const controller = new AbortController()
    let receivedSignal: AbortSignal | undefined
    let loopStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => { loopStarted = resolve })
    const worker = runWorker({
      signal: controller.signal,
      steamConfigured: true,
      steamPriceConfigured: false,
      pollIntervalMilliseconds: 60_000,
      pollNotifications: async () => 0,
      pollDiscordEvents: async () => 0,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => 0,
      runSteamLoop: async (_isRunning, signal) => {
        receivedSignal = signal
        loopStarted!()
        await new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }))
      },
      runSteamPopularityLoop: async (_isRunning, signal) => { await new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true })) },
    })
    await started
    controller.abort()
    await expect(worker).resolves.toBeUndefined()
    expect(receivedSignal).toBe(controller.signal)
  })

  it('runs popularity once without delaying other once batches', async () => {
    let notificationStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => { notificationStarted = resolve })
    let finishPopularity: (() => void) | undefined
    const popularity = new Promise<string>((resolve) => { finishPopularity = () => resolve('claimed') })
    const worker = runWorker({ once: true, steamConfigured: true, steamPriceConfigured: false, pollNotifications: async () => { notificationStarted!(); return 0 }, pollDiscordEvents: async () => 0, pollDiscordChannelStatus: async () => 0, pollDiscordInteractions: async () => 0, runSteamOnce: async () => 'idle', runSteamPopularityOnce: async () => popularity })
    await started
    finishPopularity!()
    await expect(worker).resolves.toBeUndefined()
  })

  it('runs the Steam price refresh without requiring the catalog API key', async () => {
    let priceStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => { priceStarted = resolve })
    let finishPrice: (() => void) | undefined
    const price = new Promise<string>((resolve) => { finishPrice = () => resolve('claimed') })
    const worker = runWorker({
      once: true,
      steamConfigured: false,
      steamPriceConfigured: true,
      pollNotifications: async () => 0,
      pollDiscordEvents: async () => 0,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => 0,
      runSteamPriceOnce: async () => { priceStarted!(); return price },
    })
    await started
    finishPrice!()
    await expect(worker).resolves.toBeUndefined()
  })

  it('interrupts the default Steam loop sleep when its signal aborts', async () => {
    const controller = new AbortController()
    let synchronized: (() => void) | undefined
    const synchronizedOnce = new Promise<void>((resolve) => { synchronized = resolve })
    const loop = runSteamCatalogLoop({
      isRunning: () => !controller.signal.aborted,
      signal: controller.signal,
      syncDelay: async () => 60_000,
      synchronize: async () => { synchronized!(); return 'complete' },
    })
    await synchronizedOnce
    await new Promise((resolve) => setTimeout(resolve, 0))
    controller.abort()
    await expect(Promise.race([loop, new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('Steam loop did not stop')), 250))])).resolves.toBeUndefined()
  })

  it('reports the polling loop and failure category without printing provider details', async () => {
    const controller = new AbortController()
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    try {
      await runWorker({
        signal: controller.signal,
        steamConfigured: false,
        steamPriceConfigured: false,
        pollNotifications: async () => { throw new DatabaseError('sensitive SQL', 0, 'error') },
        pollDiscordEvents: async () => { throw new DOMException('private URL', 'TimeoutError') },
        pollDiscordChannelStatus: async () => { throw new TypeError('private request', { cause: Object.assign(new Error('secret host'), { code: 'ECONNRESET' }) }) },
        pollDiscordInteractions: async () => { controller.abort(); throw Object.assign(new Error('private payload'), { name: 'secret name', code: 'secret code' }) },
      })
      expect(write.mock.calls.map(([message]) => message).sort()).toEqual([
        'Discord channel status worker polling failed (connection).\n',
        'Discord event worker polling failed (timeout).\n',
        'Discord interaction worker polling failed (unexpected).\n',
        'Notification worker polling failed (database).\n',
      ])
    } finally {
      write.mockRestore()
    }
  })
})
