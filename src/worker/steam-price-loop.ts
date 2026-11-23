import { refreshOneSteamKoreanPrice, type SteamPriceClaim } from '../modules/games/store-price-cache.server.js'

export type SteamPriceLoopDependencies = {
  readonly isRunning?: () => boolean
  readonly signal?: AbortSignal
  readonly report?: (message: string) => void
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly refresh?: () => Promise<SteamPriceClaim>
}

function defaultSleep(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => { const timer = setTimeout(done, milliseconds); function done() { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve() }; signal?.addEventListener('abort', done, { once: true }) })
}

export async function runSteamPriceLoop({ isRunning = () => true, signal, report = () => undefined, sleep = (milliseconds) => defaultSleep(milliseconds, signal), refresh = () => refreshOneSteamKoreanPrice({ signal }) }: SteamPriceLoopDependencies): Promise<void> {
  while (!signal?.aborted && isRunning()) {
    try {
      const result = await refresh()
      if (signal?.aborted) return
      report(`Steam Korean price refresh: ${result.kind}.`)
      await sleep(result.kind === 'claimed' ? 5_000 : result.waitMilliseconds)
    } catch {
      if (signal?.aborted) return
      report('Steam Korean price refresh failed; retrying later.')
      await sleep(15_000)
    }
  }
}
