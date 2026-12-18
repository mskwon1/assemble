import { guildIconUrl } from '../lib/guild-icon.js'
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { workspaceNumber, workspaceHeader, workspaceCookie } from '../lib/workspace.js'
import { getRequest, setCookie } from '@tanstack/react-start/server'

export type Viewer = {
  readonly displayName: string
  readonly id: string
  readonly profileImageUrl: string | null
  readonly role: 'admin' | 'member'
  readonly workspaceIconUrl: string | null
  readonly workspaceId: number
  readonly workspaces: readonly { id: number; name: string }[]
}

async function currentAuthUserId(request: Request) {
  const [{ getAuth }] = await identityModules()
  let auth: ReturnType<typeof getAuth>
  try { auth = getAuth() } catch (error) {
    if (error instanceof Error && error.message === 'BETTER_AUTH_SECRET is required.') return undefined
    throw error
  }
  const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } })
  return session?.user.id
}

export async function getViewerForRequest(request: Request): Promise<Viewer | null> {
  const authUserId = await currentAuthUserId(request)
  if (!authUserId) return null
  const [, service] = await identityModules()
  const members = await service.membershipsForAuthUser(authUserId)
  const first = members[0]
  if (!first) return null
  const bound = request.headers.get(workspaceHeader)
  let id = workspaceNumber(bound)
  if (bound !== null && !id) return null
  if (!id && request.method === 'GET') {
    const url = new URL(request.url)
    const party = /^\/parties\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:\/|$)/i.exec(url.pathname)
    const token = url.pathname === '/notifications/confirm' ? url.searchParams.get('token') : null
    if (party || token) {
      if (party) id = await service.workspaceForParty(authUserId, party[1]!)
      else if (token && /^[A-Za-z0-9_-]{32,128}$/.test(token)) id = await service.workspaceForConfirmation(authUserId, token)
    }
  }
  // A POST without a page binding is unambiguous only for a single active membership.
  if (!id && request.method !== 'GET' && members.length > 1) return null
  if (!id) {
    const raw = request.headers.get('cookie')?.split(';').map(value => value.trim()).find(value => value.startsWith(workspaceCookie + '='))?.slice(workspaceCookie.length + 1)
    const preferred = first.preferredWorkspaceId ?? workspaceNumber(raw)
    id = members.some(member => member.workspaceId === preferred) ? preferred : first.workspaceId
  }
  const member = members.find(item => item.workspaceId === id)
  return member ? {
    id: member.id, workspaceIconUrl: guildIconUrl(member.guildId, member.iconHash), displayName: member.displayName, profileImageUrl: member.profileImageUrl, role: member.role, workspaceId: member.workspaceId,
    workspaces: members.map(item => ({ id: item.workspaceId, name: item.workspaceName })),
  } : null
}

export const selectWorkspace = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (typeof value !== 'number' || !workspaceNumber(String(value))) throw new Error('서버를 다시 선택하십시오.')
    return value
  })
  .handler(async ({ data }) => {
    const request = getRequest()
    const authUserId = await currentAuthUserId(request)
    if (!authUserId) throw new Error('서버를 선택할 수 없습니다.')
    const [, service] = await identityModules()
    await service.selectWorkspaceForUser(authUserId, data)
    setCookie(workspaceCookie, String(data), { httpOnly: true, sameSite: 'lax', path: '/', secure: new URL(request.url).protocol === 'https:' })
    return { selected: true as const }
  })

async function requireAdministrator(request: Request): Promise<Viewer> {
  const viewer = await getViewerForRequest(request)
  if (!viewer || viewer.role !== 'admin') throw new Error('An active administrator is required.')
  return viewer
}

function configured(): boolean {
  return Boolean(process.env.BETTER_AUTH_SECRET && process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET)
}

export const getViewer = createServerFn({ method: 'GET' }).handler(async () => getViewerForRequest(getRequest()))

export const getPartyShare = createServerFn({ method: 'GET' })
  .validator((value: unknown) => typeof value === 'string' && value.length === 36 ? value : '')
  .handler(async ({ data }) => {
    const { partyShareMetadata } = await import('../modules/discord/party-share.server.js')
    const origin = new URL(process.env.BETTER_AUTH_URL || getRequest().url).origin
    return { ...await partyShareMetadata(data), origin, discordConfigured: configured() }
  })

export const getLoginAvailability = createServerFn({ method: 'GET' }).handler(async () => {
  const request = getRequest()
  const signedIn = request.headers.has('cookie') && Boolean(await getViewerForRequest(request))
  return { discordConfigured: configured(), signedIn }
})

export const getAdminDirectory = createServerFn({ method: 'GET' }).validator((input: unknown) => {
  if (!input || typeof input !== 'object') throw new Error('목록 조건을 확인하십시오.')
  const { tab, page, query, status } = input as Record<string, unknown>
  if ((tab !== 'members' && tab !== 'links' && tab !== 'recruitment') ||
    typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > 1_000_000 ||
    typeof query !== 'string' || query.length > 100 || (status !== undefined && (typeof status !== 'string' || status.length > 16))) throw new Error('목록 조건을 확인하십시오.')
  return { tab, page, query: query.trim(), ...(typeof status === 'string' ? { status } : {}) } as const
}).handler(async ({ data }) => {
  const viewer = await requireAdministrator(getRequest())
  const { readAdminDirectory } = await directoryModule()
  return readAdminDirectory(data, { actorMemberId: viewer.id })
})

const directoryModule = createServerOnlyFn(() => import('../modules/identity/admin-directory.server.js'))

export const listInvitations = createServerFn({ method: 'GET' }).handler(async () => {
  const viewer = await requireAdministrator(getRequest())
  const [, { listInvitations: readInvitations }] = await identityModules()
  return readInvitations(viewer.id)
})

async function issueServerInvitation(shared: boolean) {
  const request = getRequest()
  const viewer = await requireAdministrator(request)
  const [, { createInvitation }] = await identityModules()
  const invitation = await createInvitation(viewer.id, shared)
  const url = new URL(`/invite/${invitation.token}`, request.url).toString()
  return { id: invitation.id, url, expiresAt: invitation.expiresAt }
}

export const issueInvitation = createServerFn({ method: 'POST' }).handler(() => issueServerInvitation(false))
export const issueSharedInvitation = createServerFn({ method: 'POST' }).handler(() => issueServerInvitation(true))

function invitationReference(data: unknown) {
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
}

export const revealSharedInvitation = createServerFn({ method: 'POST' })
  .validator(invitationReference)
  .handler(async ({ data }) => {
    const request = getRequest()
    const viewer = await requireAdministrator(request)
    const [, { readSharedInvitation }] = await identityModules()
    const token = await readSharedInvitation(data.invitationId, viewer.id)
    return new URL('/invite/' + token, request.url).toString()
  })

export const revokeInvitation = createServerFn({ method: 'POST' })
  .validator(invitationReference)
  .handler(async ({ data }) => {
    const viewer = await requireAdministrator(getRequest())
    const [, { revokeInvitation: revoke }] = await identityModules()
    await revoke(data.invitationId, viewer.id)
    return { revoked: true as const }
  })

const identityModules = createServerOnlyFn(() => Promise.all([
  import('../modules/identity/auth.js'),
  import('../modules/identity/service.js'),
]))
