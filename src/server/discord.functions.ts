import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

type DiscordDeliveryFailure = {
  readonly code: 'configuration' | 'dm-blocked' | 'forbidden' | 'network' | 'rate-limited' | 'server' | 'timeout' | 'unauthorized'
  readonly global?: boolean
  readonly retryAfterSeconds?: number
}

type DiscordReadiness = {
  readonly status: 'awaiting-consent' | 'delivery-failed' | 'ready'
  readonly nudgePending?: boolean
  readonly consentedAt?: string
  readonly confirmedAt?: string
  readonly deliveryFailure?: DiscordDeliveryFailure
}

async function currentMemberId(): Promise<string> {
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('An active member session is required.')
  return viewer.id
}

function confirmationUrl(token: string): string {
  const configuredBaseUrl = process.env.BETTER_AUTH_URL
  if (!configuredBaseUrl) throw new Error('Discord confirmation URL is not configured.')
  let baseUrl: URL
  try {
    baseUrl = new URL(configuredBaseUrl)
  } catch {
    throw new Error('Discord confirmation URL is not configured.')
  }
  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') throw new Error('Discord confirmation URL is not configured.')
  const url = new URL('/notifications/confirm', baseUrl)
  url.searchParams.set('token', token)
  return url.toString()
}

export const getDiscordReadiness = createServerFn({ method: 'GET' }).handler(async (): Promise<DiscordReadiness> => {
  const memberId = await currentMemberId()
  const { getDiscordReadiness: read } = await discordDeliveryModule()
  return read(memberId)
})

function consentInput(data: unknown) {
  if (!data || typeof data !== 'object' || !('consented' in data) || typeof data.consented !== 'boolean' ||
    !('memberId' in data) || typeof data.memberId !== 'string') throw new Error('Invalid Discord notification preference.')
  return { consented: data.consented, memberId: data.memberId }
}

async function verifyCurrentMember(expected: string): Promise<string> {
  const id = await currentMemberId()
  if (id !== expected) throw new Error('The selected server has changed.')
  return id
}

export const setDiscordConsent = createServerFn({ method: 'POST' }).validator(consentInput).handler(async ({ data }): Promise<DiscordReadiness> => {
  const memberId = await verifyCurrentMember(data.memberId)
  return (await discordDeliveryModule()).setDiscordConsent(memberId, data.consented)
})

export const getDiscordNudgePending = createServerFn({ method: 'GET' }).validator((id: string) => id).handler(async ({ data }) => {
  const id = await currentMemberId()
  if (id !== data) return false
  return Boolean((await (await discordDeliveryModule()).getDiscordReadiness(id)).nudgePending)
})

export const answerDiscordNudge = createServerFn({ method: 'POST' }).validator(consentInput).handler(async ({ data }): Promise<DiscordReadiness> => {
  const memberId = await verifyCurrentMember(data.memberId)
  return (await discordDeliveryModule()).answerDiscordNudge(memberId, data.consented)
})

export const sendDiscordTest = createServerFn({ method: 'POST' }).handler(async (): Promise<DiscordReadiness> => {
  const memberId = await currentMemberId()
  const { sendDiscordTestMessage } = await discordDeliveryModule()
  return sendDiscordTestMessage({ confirmationUrl, memberId })
})

export const confirmDiscordTest = createServerFn({ method: 'POST' })
  .validator((data: unknown) => {
    if (!data || typeof data !== 'object' || !('token' in data) || typeof data.token !== 'string' || !/^[A-Za-z0-9_-]{32,}$/.test(data.token)) throw new Error('Discord confirmation is invalid.')
    return { token: data.token }
  })
  .handler(async ({ data }) => {
    const memberId = await currentMemberId()
    const { confirmDiscordTestMessage } = await discordDeliveryModule()
    await confirmDiscordTestMessage({ memberId, token: data.token })
    return { confirmed: true as const }
  })

const discordDeliveryModule = createServerOnlyFn(() => import('../modules/identity/discord-delivery.js'))
