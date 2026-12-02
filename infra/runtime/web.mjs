import { channel } from 'node:diagnostics_channel'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { observeWeb } from './request-log.mjs'
import { configureRuntime } from './config.mjs'

const changes = channel('assemble.worker-commit')
const sqs = new SQSClient({ maxAttempts: 1 })

function interactionCallback(result) {
  if (result.statusCode !== 200) return
  const body = result.isBase64Encoded ? Buffer.from(result.body, 'base64').toString('utf8') : result.body
  try { return JSON.parse(body) } catch { return }
}

// The SDK and Nitro may continue resolving after abort. Release the HTTP response and ignore their late result.
async function withinDeadline(operation, signal) {
  if (!signal) return operation()
  signal.throwIfAborted()
  let abort
  const elapsed = new Promise((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try { return await Promise.race([elapsed, operation()]) }
  finally { signal.removeEventListener('abort', abort) }
}

async function sendWake(signal, delaySeconds) {
  await sqs.send(new SendMessageCommand({ QueueUrl: process.env.WAKE_QUEUE_URL, MessageBody: 'wake', DelaySeconds: delaySeconds }), { abortSignal: signal })
}

export async function serve(event, context, invoke, wake = sendWake, configure = configureRuntime) {
  const started = Date.now()
  const discord = event.requestContext.http.method === 'POST' && event.rawPath === '/api/discord/interactions'
  const received = Math.min(started, Number(event.requestContext.timeEpoch) || started)
  const deadline = received + 2500
  const unavailable = { statusCode: 503, body: '' }
  if (discord && deadline <= started) return unavailable
  const signal = discord ? AbortSignal.timeout(deadline - started) : undefined
  try { await withinDeadline(() => configure(signal), signal) } catch (error) {
    if (discord && (signal.aborted || Date.now() >= deadline)) return unavailable
    throw error
  }
  if (discord && Date.now() >= deadline) return unavailable
  const host = new URL(process.env.BETTER_AUTH_URL).host
  const request = {
    ...event,
    headers: { ...event.headers, host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https' },
    requestContext: { ...event.requestContext, domainName: host },
  }
  let committed = false
  function markCommit() { committed = true }
  changes.subscribe(markCommit)
  let result
  try {
    result = await withinDeadline(() => invoke(request, context, signal, discord ? deadline : undefined), signal)
  } catch (error) {
    if (discord && (signal.aborted || Date.now() >= deadline)) return unavailable
    throw error
  } finally { changes.unsubscribe(markCommit) }
  if (discord && Date.now() >= deadline) return unavailable

  const callback = discord ? interactionCallback(result) : undefined
  if (callback?.type === 7) {
    const rows = Array.isArray(callback.data?.components) ? callback.data.components : []
    const disabledButtons = rows.reduce((count, row) => count + (Array.isArray(row?.components)
      ? row.components.filter(button => button?.type === 2 && button.disabled === true).length : 0), 0)
    console.info(JSON.stringify({ event: 'discord_card_update_ack', callback_type: 7, disabled_buttons: disabledButtons }))
    return result
  }
  const wakeNeeded = discord ? callback?.type === 5 : committed && event.requestContext.http.method === 'POST'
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
  return observeWeb(event, () => serve(event, context, async (request, invocation, signal, deadline) => {
    if (deadline !== undefined) {
      const { handleGatewayInteraction } = await import('./discord.mjs')
      return handleGatewayInteraction(request, deadline, signal)
    }
    const nitro = await import('./server/index.mjs')
    return nitro.handler(request, invocation)
  }))
}
