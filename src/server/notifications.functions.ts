import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getViewerForRequest } from './identity.functions.js'

export type RecentNotificationFailure = {
  readonly code: string
  readonly occurredAt: string
}

async function currentMemberId(): Promise<string> {
  const viewer = await getViewerForRequest(getRequest())
  if (!viewer) throw new Error('An active member session is required.')
  return viewer.id
}

export const getRecentNotificationFailure = createServerFn({ method: 'GET' }).handler(async (): Promise<RecentNotificationFailure | null> => {
  const memberId = await currentMemberId()
  const { getRecentNotificationFailure: read } = await notificationsModule()
  return read(memberId)
})

const notificationsModule = createServerOnlyFn(() => import('../modules/notifications/service.js'))
