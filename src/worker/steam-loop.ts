import type { SteamSyncResult } from '../modules/games/service.js'

export type SteamLoopDependencies = {
  readonly isRunning?: () => boolean
  readonly signal?: AbortSignal
  readonly report?: (message: string) => void
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly syncDelay: () => Promise<number>
  readonly synchronize: () => Promise<SteamSyncResult>
}

const retryDelayMilliseconds = 30_000

const defaultSleep = (milliseconds: number, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const done = () => { if (timer) clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }
    timer = setTimeout(done, milliseconds)
    signal?.addEventListener('abort', done, { once: true })
  })
}

export async function runSteamCatalogLoop({
  isRunning = () => true,
  signal,
  report = () => undefined,
  sleep = (milliseconds) => defaultSleep(milliseconds, signal),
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
