import { describe, expect, it } from 'vitest'
import { runWorker } from '../src/worker/index.js'

describe('Discord interaction worker orchestration', () => {
  it('starts interaction polling while a notification batch is still pending', async () => {
    let releaseNotifications: (() => void) | undefined
    const notificationsPending = new Promise<number>((resolve) => { releaseNotifications = () => resolve(0) })
    let interactionStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => { interactionStarted = resolve })
    const worker = runWorker({
      once: true,
      steamConfigured: false,
      steamPriceConfigured: false,
      pollNotifications: async () => notificationsPending,
      pollDiscordEvents: async () => 0,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => { interactionStarted!(); return 1 },
    })
    await started
    releaseNotifications!()
    await expect(worker).resolves.toBeUndefined()
  })

  it('starts notification polling while an interaction batch is still pending', async () => {
    let releaseInteractions: (() => void) | undefined
    const interactionsPending = new Promise<number>((resolve) => { releaseInteractions = () => resolve(0) })
    let notificationStarted: (() => void) | undefined
    const started = new Promise<void>((resolve) => { notificationStarted = resolve })
    const worker = runWorker({
      once: true,
      steamConfigured: false,
      steamPriceConfigured: false,
      pollNotifications: async () => { notificationStarted!(); return 1 },
      pollDiscordEvents: async () => 0,
      pollDiscordChannelStatus: async () => 0,
      pollDiscordInteractions: async () => interactionsPending,
    })
    await started
    releaseInteractions!()
    await expect(worker).resolves.toBeUndefined()
  })
})
