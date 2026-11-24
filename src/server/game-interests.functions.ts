import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

function appIdInput(value: unknown): { readonly appId: number } {
  const appId = value && typeof value === 'object' && !Array.isArray(value) ? Reflect.get(value, 'appId') : undefined
  if (!Number.isSafeInteger(appId) || appId < 1 || appId > 2_147_483_647) throw new Error('A valid Steam app ID is required.')
  return { appId }
}

function interestInput(value: unknown): { readonly appId: number; readonly interested: boolean } {
  const input = appIdInput(value)
  if (typeof Reflect.get(value as object, 'interested') !== 'boolean') throw new Error('An interest state is required.')
  return { ...input, interested: Reflect.get(value as object, 'interested') as boolean }
}

async function memberId(): Promise<string> {
  const [{ getViewerForRequest }] = await interestModules()
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('An active member is required.')
  return viewer.id
}

export const getInterestGame = createServerFn({ method: 'GET' }).validator(appIdInput).handler(async ({ data }) => {
  const id = await memberId()
  const [, { interestGame }] = await interestModules()
  return (await interestGame(id, data.appId)) ?? null
})

export const listInterestGames = createServerFn({ method: 'GET' }).handler(async () => {
  const id = await memberId()
  const [, { listInterestGames: list }] = await interestModules()
  return list(id)
})

export const setGameInterest = createServerFn({ method: 'POST' }).validator(interestInput).handler(async ({ data }) => {
  const id = await memberId()
  const [, { setInterest }] = await interestModules()
  return setInterest(id, data.appId, data.interested)
})

export const refreshGameTags = createServerFn({ method: 'POST' }).validator(appIdInput).handler(async ({ data }) => {
  await memberId()
  const { refreshCommunityTags } = await tagModules()
  return refreshCommunityTags(data.appId)
})

const interestModules = createServerOnlyFn(() => Promise.all([
  import('./identity.functions.js'),
  import('../modules/games/interests.server.js'),
]))

const tagModules = createServerOnlyFn(() => import('../modules/games/community-tags.server.js'))
