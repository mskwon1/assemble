import { channel } from 'node:diagnostics_channel'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { configureRuntime } from './config.mjs'

const changes = channel('game-schedule.worker-commit')
const sqs = new SQSClient({ maxAttempts: 1 })

function deferredInteraction(result) {
  if (result.statusCode !== 200) return false
  const body = result.isBase64Encoded ? Buffer.from(result.body, 'base64').toString('utf8') : result.body
  try { return JSON.parse(body).type === 5 } catch { return false }
}

async function sendWake(signal, delaySeconds) {
  await sqs.send(new SendMessageCommand({ QueueUrl: process.env.WAKE_QUEUE_URL, MessageBody: 'wake', DelaySeconds: delaySeconds }), { abortSignal: signal })
}

export async function serve(event, context, invoke, wake = sendWake, configure = configureRuntime) {
  const started = Date.now()
  const discord = event.rawPath === '/api/discord/interactions'
  const received = Math.min(started, Number(event.requestContext.timeEpoch) || started)
  const deadline = received + 2500
  const unavailable = { statusCode: 503, body: '' }
  if (discord && deadline <= started) return unavailable
  const signal = discord ? AbortSignal.timeout(deadline - started) : undefined
  try { await configure(signal) } catch (error) {
    if (signal?.aborted) return unavailable
    throw error
  }
  if (discord && Date.now() >= deadline) return unavailable
  const host = new URL(process.env.BETTER_AUTH_URL).host
  const request = {
    ...event,
    headers: { ...event.headers, host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https', 'x-hanpanhaja-ack-deadline': String(deadline) },
    requestContext: { ...event.requestContext, domainName: host },
  }
  let committed = false
  function markCommit() { committed = true }
  changes.subscribe(markCommit)
  let result
  try { result = await invoke(request, context) }
  finally { changes.unsubscribe(markCommit) }

  const wakeNeeded = discord ? deferredInteraction(result) : committed && event.requestContext.http.method === 'POST'
  if (!wakeNeeded || !process.env.WAKE_QUEUE_URL) return result
  // HTTP API timestamps include cold start. Hand Discord its ACK even if the queue is slow.
  const wait = discord ? Math.min(120, received + 2600 - Date.now()) : 250
  if (wait > 0) {
    const controller = new AbortController()
    let timer
    try {
      await Promise.race([
        wake(controller.signal, discord ? 1 : 0),
        new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('wake timeout')) }, wait) }),
      ])
    } catch {
      console.warn('Worker wake deferred to scheduled recovery')
    } finally { clearTimeout(timer) }
  }
  return result
}

export function handler(event, context) {
  return serve(event, context, async (request, invocation) => (await import('./server/index.mjs')).handler(request, invocation))
}
