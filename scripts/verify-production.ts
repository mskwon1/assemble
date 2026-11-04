import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'

const readinessTimeoutMilliseconds = 5_000
const requestTimeoutMilliseconds = 500

type ProcessMonitor = {
  readonly completed: Promise<void>
  readonly error: () => Error | undefined
  readonly exited: () => boolean
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function monitorProcess(child: ChildProcess): ProcessMonitor {
  let exitError: Error | undefined
  let hasExited = false
  const completed = new Promise<void>((resolve) => {
    child.once('error', (error) => {
      hasExited = true
      exitError = error
      resolve()
    })
    child.once('exit', (code, signal) => {
      hasExited = true
      exitError = new Error(`Production server exited before verification (code=${code}, signal=${signal}).`)
      resolve()
    })
  })

  return {
    completed,
    error: () => exitError,
    exited: () => hasExited,
  }
}

async function findFreeLoopbackPort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve, reject) => {
    probe.once('error', reject)
    probe.listen({ host: '127.0.0.1', port: 0 }, resolve)
  })

  const address = probe.address()
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolve) => probe.close(() => resolve()))
    throw new Error('Could not reserve a loopback port.')
  }

  await new Promise<void>((resolve) => probe.close(() => resolve()))
  return address.port
}

async function waitForServer({ baseUrl, monitor }: { baseUrl: string; monitor: ProcessMonitor }): Promise<void> {
  const deadline = Date.now() + readinessTimeoutMilliseconds

  while (Date.now() < deadline) {
    const processError = monitor.error()
    if (processError) {
      throw processError
    }

    try {
      const response = await fetch(`${baseUrl}/status`, {
        signal: AbortSignal.timeout(requestTimeoutMilliseconds),
      })
      if (response.ok) {
        return
      }
    } catch {
      const errorAfterRequest = monitor.error()
      if (errorAfterRequest) {
        throw errorAfterRequest
      }
    }

    await delay(100)
  }

  throw new Error('Production server did not become ready before the timeout.')
}

async function stopProcess({ child, monitor }: { child: ChildProcess; monitor: ProcessMonitor }): Promise<void> {
  if (!monitor.exited()) {
    child.kill('SIGTERM')
  }

  await Promise.race([
    monitor.completed,
    delay(readinessTimeoutMilliseconds).then(() => {
      throw new Error('Production server did not stop before the timeout.')
    }),
  ])
}

async function runSmokeCheck(baseUrl: string): Promise<void> {
  const homeResponse = await fetch(`${baseUrl}/`)
  const document = await homeResponse.text()

  if (!homeResponse.ok || !document.includes('게임 약속')) {
    throw new Error('Production server did not return the expected SSR document.')
  }

  const assetPath = document.match(/href="(\/assets\/[^\"]+\.css)"/)?.[1]
  if (!assetPath) {
    throw new Error('Production server did not expose a stylesheet asset.')
  }

  const [assetResponse, deepLinkResponse] = await Promise.all([
    fetch(`${baseUrl}${assetPath}`),
    fetch(`${baseUrl}/status`),
  ])
  const statusDocument = await deepLinkResponse.text()
  if (!assetResponse.ok || !deepLinkResponse.ok || !statusDocument.includes('서버 시간:')) {
    throw new Error('Production server did not serve its asset or direct route.')
  }
}

async function startAndVerify({ command, arguments_ }: { command: string; arguments_: readonly string[] }): Promise<void> {
  const port = await findFreeLoopbackPort()
  const baseUrl = `http://127.0.0.1:${port}`
  const child = spawn(command, arguments_, {
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port) },
    stdio: 'inherit',
  })
  const monitor = monitorProcess(child)

  try {
    await waitForServer({ baseUrl, monitor })
    await runSmokeCheck(baseUrl)
  } finally {
    await stopProcess({ child, monitor })
  }
}

async function verifyEarlyExitIsReported(): Promise<void> {
  try {
    await startAndVerify({ command: process.execPath, arguments_: ['--eval', 'process.exit(1)'] })
  } catch (error: unknown) {
    if (error instanceof Error && error.message.includes('exited before verification')) {
      return
    }
    throw error
  }
  throw new Error('Production smoke check accepted a process that exited early.')
}

await verifyEarlyExitIsReported()
await startAndVerify({ command: process.execPath, arguments_: ['.output/server/index.mjs'] })
await startAndVerify({ command: process.execPath, arguments_: ['.output/server/index.mjs'] })
