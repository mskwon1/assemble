import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { configureRuntime } from './config.mjs'
import { processDueWork, processSteamPage } from '../../src/worker/lambda.ts'
import { pollMemberProfiles } from '../../src/modules/discord/member-profile-sync.server.ts'

const sqs = new SQSClient({})
const koreaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })
async function continueProfiles(day, delay, signal) {
  await sqs.send(new SendMessageCommand({ QueueUrl: process.env.WAKE_QUEUE_URL, MessageBody: 'profiles:' + day, DelaySeconds: delay }), { abortSignal: signal })
}

export async function run(event, context, configure = configureRuntime, due = processDueWork, steam = processSteamPage,
  profiles = pollMemberProfiles, enqueue = continueProfiles) {
  const records = event?.Records
  if (records !== undefined) {
    if (!Array.isArray(records) || records.length === 0 || !records.every(record => record.eventSource === 'aws:sqs' &&
      (record.body === 'wake' || /^profiles:\d{4}-\d{2}-\d{2}$/.test(record.body)))) throw new Error('Unknown worker message')
  } else if (!['sweep','steam','profiles'].includes(event?.task)) throw new Error('Unknown worker event')
  const today = koreaDate.format(new Date())
  await configure()
  const signal = AbortSignal.timeout(Math.max(1, context.getRemainingTimeInMillis() - 3000))
  const jobs = []
  if (records?.some(record => record.body === 'wake')) jobs.push(due(signal, 'wake'))
  if (!records && event.task === 'sweep') jobs.push(due(signal, 'sweep'))
  if (!records && event.task === 'steam') jobs.push(steam(signal))
  if ((!records && event.task === 'profiles') || records?.some(record => record.body === 'profiles:' + today)) {
    const workSignal = AbortSignal.timeout(Math.max(1, context.getRemainingTimeInMillis() - 8000))
    jobs.push(profiles(workSignal).then(async delay => {
      if (delay !== undefined) await enqueue(today, delay, signal)
    }))
  }
  const failed = (await Promise.allSettled(jobs)).find(result => result.status === 'rejected')
  if (failed) throw failed.reason
}

export function handler(event, context) { return run(event, context) }
