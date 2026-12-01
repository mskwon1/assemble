import { configureRuntime } from './config.mjs'
import { processDueWork, processSteamPage } from '../../src/worker/lambda.ts'

export async function run(event, context, configure = configureRuntime, due = processDueWork, steam = processSteamPage) {
  const messages = Array.isArray(event?.Records) && event.Records.length > 0 &&
    event.Records.every(record => record.eventSource === 'aws:sqs' && record.body === 'wake')
  if (!messages && event?.task !== 'sweep' && event?.task !== 'steam') throw new Error('Unknown worker event')
  await configure()
  const signal = AbortSignal.timeout(Math.max(1, context.getRemainingTimeInMillis() - 3000))
  if (event.task === 'steam') await steam(signal)
  else await due(signal, messages ? 'wake' : 'sweep')
}

export function handler(event, context) { return run(event, context) }
