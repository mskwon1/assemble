import { spawn, type ChildProcess } from 'node:child_process'
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { createServer } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const keys = generateKeyPairSync('ed25519')
const applicationId = 'http-interaction-application'
const configuration = {
  DISCORD_APPLICATION_ID: applicationId,
  DISCORD_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex'),
  DISCORD_GUILD_ID: 'http-interaction-guild',
  DISCORD_COMMAND_CHANNEL_ID: 'http-interaction-channel',
  DISCORD_INTERACTION_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
}
const children: ChildProcess[] = []
const requestTimeoutMilliseconds = 5_000
const readinessProbeTimeoutMilliseconds = 1_000
const serverStartupTimeoutMilliseconds = 30_000
const childOutputLimitBytes = 4 * 1024
let baseUrl: string

function captureChildOutput(child: ChildProcess): () => string {
  let output = Buffer.alloc(0)
  const append = (stream: 'stdout' | 'stderr', chunk: Buffer | string) => {
    const entry = Buffer.concat([Buffer.from(`[${stream}] `), Buffer.from(chunk)])
    output = Buffer.concat([output, entry]).subarray(-childOutputLimitBytes)
  }
  child.stdout?.on('data', (chunk: Buffer) => append('stdout', chunk))
  child.stderr?.on('data', (chunk: Buffer) => append('stderr', chunk))
  return () => output.toString('utf8').trim() || 'No child output captured.'
}

async function unusedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen({ host: '127.0.0.1', port: 0 }, resolve) })
  const address = server.address()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  if (!address || typeof address === 'string') throw new Error('Could not reserve a loopback port.')
  return address.port
}

async function waitForServer(baseUrl: string, child: ChildProcess, childOutput: () => string): Promise<void> {
  const startedAt = Date.now()
  const deadline = startedAt + serverStartupTimeoutMilliseconds
  let lastProbe = 'No readiness response received.'
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Interaction server exited (${child.exitCode}) after ${Date.now() - startedAt}ms. Last readiness result: ${lastProbe}\nVite output (last ${childOutputLimitBytes} bytes):\n${childOutput()}`)
    }
    try {
      const response = await fetch(`${baseUrl}/status`, { signal: AbortSignal.timeout(readinessProbeTimeoutMilliseconds) })
      lastProbe = `HTTP ${response.status}`
      if (response.ok) {
        console.info(`Interaction server ready after ${Date.now() - startedAt}ms.`)
        return
      }
    } catch (error) {
      lastProbe = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`Interaction server did not become ready after ${Date.now() - startedAt}ms. Last readiness result: ${lastProbe}\nVite output (last ${childOutputLimitBytes} bytes):\n${childOutput()}`)
}

function signedHeaders(raw: string): Headers {
  const timestamp = String(Math.floor(Date.now() / 1000))
  const signature = sign(null, Buffer.from(`${timestamp}${raw}`), keys.privateKey).toString('hex')
  return new Headers({ 'Content-Type': 'application/json', 'X-Signature-Timestamp': timestamp, 'X-Signature-Ed25519': signature })
}

afterEach(async () => {
  await Promise.all(children.splice(0).map(async (child) => {
    if (child.exitCode === null) {
      child.kill('SIGTERM')
      await new Promise<void>((resolve) => child.once('exit', () => resolve()))
    }
  }))
})

describe('Discord interaction HTTP route', () => {
  beforeEach(async () => {
    const port = await unusedPort()
    const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
      cwd: process.cwd(),
      env: { ...process.env, ...configuration, BETTER_AUTH_SECRET: '', DATABASE_URL: '', DISCORD_CLIENT_ID: '', DISCORD_CLIENT_SECRET: '', HOST: '127.0.0.1', PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    baseUrl = `http://127.0.0.1:${port}`
    await waitForServer(baseUrl, child, captureChildOutput(child))
  }, serverStartupTimeoutMilliseconds + readinessProbeTimeoutMilliseconds)

  it('verifies a signed PING and rejects a bad signature through a fresh local server', async () => {
    const ping = JSON.stringify({ id: 'http-ping', application_id: applicationId, token: 'not-stored', type: 1 })
    const headers = signedHeaders(ping)
    headers.set('X-Hamyeonhaji-Ack-Deadline', '1')
    const pong = await fetch(`${baseUrl}/api/discord/interactions`, { method: 'POST', body: ping, headers, signal: AbortSignal.timeout(requestTimeoutMilliseconds) })
    expect(pong.status).toBe(200)
    await expect(pong.json()).resolves.toEqual({ type: 1 })
    const rejected = await fetch(`${baseUrl}/api/discord/interactions`, { method: 'POST', body: ping, headers: { 'Content-Type': 'application/json', 'X-Signature-Timestamp': String(Math.floor(Date.now() / 1000)), 'X-Signature-Ed25519': '00'.repeat(64) }, signal: AbortSignal.timeout(requestTimeoutMilliseconds) })
    expect(rejected.status).toBe(401)
  }, 2 * requestTimeoutMilliseconds)
})
