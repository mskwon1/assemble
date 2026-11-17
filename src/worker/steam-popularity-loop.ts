import { refreshOnePopularity, type PopularityClaim } from '../modules/games/popularity.server.js'

export type SteamPopularityLoopDependencies = {
  readonly isRunning?: () => boolean
  readonly signal?: AbortSignal
  readonly report?: (message: string) => void
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly refresh?: () => Promise<PopularityClaim>
}

function defaultSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => { const timer = setTimeout(done, milliseconds); function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }; signal?.addEventListener('abort', done, { once: true }) })
}

export async function runSteamPopularityLoop({ isRunning = () => true, signal, report = () => undefined, sleep = (milliseconds) => defaultSleep(milliseconds, signal), refresh = () => refreshOnePopularity({ signal }) }: SteamPopularityLoopDependencies): Promise<void> {
  while (!signal?.aborted && isRunning()) {
    try {
      const result = await refresh()
      if (signal?.aborted) return
      report(`Steam popularity refresh: ${result.kind}.`)
      await sleep(result.kind === 'claimed' ? 5_000 : result.waitMilliseconds)
    } catch {
      if (signal?.aborted) return
      report('Steam popularity refresh failed; retrying later.')
      await sleep(15_000)
    }
  }
}
