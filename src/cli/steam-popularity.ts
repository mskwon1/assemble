import { refreshOnePopularity } from '../modules/games/popularity.server.js'

const maximum = 80

function sleep(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => { const timer = setTimeout(done, milliseconds); function done() { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }; signal.addEventListener('abort', done, { once: true }) })
}

async function run(signal: AbortSignal): Promise<void> {
  let claimed = 0
  while (!signal.aborted && claimed < maximum) {
    const result = await refreshOnePopularity({ signal })
    if (result.kind === 'idle') { process.stdout.write(`Steam popularity refresh: ${claimed} game(s); idle.\n`); return }
    if (result.kind === 'wait') { await sleep(result.waitMilliseconds, signal); continue }
    claimed += 1
  }
  process.stdout.write(`Steam popularity refresh: ${claimed} game(s); ${signal.aborted ? 'stopped' : 'limit reached'}.\n`)
}

const controller = new AbortController()
process.once('SIGINT', () => controller.abort())
process.once('SIGTERM', () => controller.abort())
run(controller.signal).catch(() => { process.stderr.write('Steam popularity refresh failed.\n'); process.exitCode = 1 })
