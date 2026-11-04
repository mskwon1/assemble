import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'

type ActiveMember = {
  readonly authUserId: string
  readonly displayName: string
  readonly id: string
  readonly discordSubject: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
}

export type Viewer = {
  readonly displayName: string
  readonly id: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
}

async function activeMemberForRequest(request: Request): Promise<ActiveMember | null> {
  const [{ getAuth }, { memberForAuthUser }] = await identityModules()
  let auth: ReturnType<typeof getAuth>
  try {
    auth = getAuth()
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'BETTER_AUTH_SECRET is required.') return null
    throw error
  }
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true, disableRefresh: true },
  })
  if (!session) return null

  return (await memberForAuthUser(session.user.id)) ?? null
}

export async function getViewerForRequest(request: Request): Promise<Viewer | null> {
  const member = await activeMemberForRequest(request)
  if (!member) return null
  return {
    id: member.id,
    displayName: member.displayName,
    profileImageUrl: member.profileImageUrl ?? null,
    role: member.role,
  }
}

async function requireAdministrator(request: Request): Promise<Viewer> {
  const viewer = await getViewerForRequest(request)
  if (!viewer || viewer.role !== 'admin') throw new Error('An active administrator is required.')
  return viewer
}

function configured(): boolean {
  return Boolean(process.env.BETTER_AUTH_SECRET && process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET)
}

export const getViewer = createServerFn({ method: 'GET' }).handler(async () => getViewerForRequest(getRequest()))

export const getLoginAvailability = createServerFn({ method: 'GET' }).handler(() => ({ discordConfigured: configured() }))

export const listInvitations = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAdministrator(getRequest())
  const [, { listInvitations: readInvitations }] = await identityModules()
  return readInvitations()
})

export const issueInvitation = createServerFn({ method: 'POST' }).handler(async () => {
  const request = getRequest()
  await requireAdministrator(request)
  const [, { createInvitation }] = await identityModules()
  const invitation = await createInvitation()
  const url = new URL(`/invite/${invitation.token}`, request.url).toString()
  return { id: invitation.id, url, expiresAt: invitation.expiresAt }
})

export const revokeInvitation = createServerFn({ method: 'POST' })
  .validator((data: unknown) => {
    if (
      !data ||
      typeof data !== 'object' ||
      !('invitationId' in data) ||
      typeof data.invitationId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.invitationId)
    ) {
      throw new Error('A valid invitation ID is required.')
    }
    return { invitationId: data.invitationId }
  })
  .handler(async ({ data }) => {
    await requireAdministrator(getRequest())
    const [, { revokeInvitation: revoke }] = await identityModules()
    await revoke(data.invitationId)
    return { revoked: true as const }
  })

const identityModules = createServerOnlyFn(() => Promise.all([
  import('../modules/identity/auth.js'),
  import('../modules/identity/service.js'),
]))
