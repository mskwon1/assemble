import type { SteamSyncResult } from '../modules/games/service.js'

export type SteamLoopDependencies = {
  readonly isRunning?: () => boolean
  readonly report?: (message: string) => void
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly syncDelay: () => Promise<number>
  readonly synchronize: () => Promise<SteamSyncResult>
}

const retryDelayMilliseconds = 30_000

const defaultSleep = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds))

export async function runSteamCatalogLoop({
  isRunning = () => true,
  report = () => undefined,
  sleep = defaultSleep,
  syncDelay,
  synchronize,
}: SteamLoopDependencies): Promise<void> {
  while (isRunning()) {
    try {
      const result = await synchronize()
      report(`Steam catalog synchronization: ${result}.`)
      if (result === 'next') continue
      await sleep(Math.max(1_000, await syncDelay()))
    } catch {
      report('Steam catalog synchronization failed; retrying later.')
      await sleep(retryDelayMilliseconds)
    }
  }
}
