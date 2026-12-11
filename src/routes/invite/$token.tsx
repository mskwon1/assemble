import { createServerFn, createServerOnlyFn } from '@tanstack/react-start'
import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { AppShell } from '../../components/layout/app-shell.js'
import { Card, CardHeader } from '../../components/ui/card.js'
import { getRequest } from '@tanstack/react-start/server'
import { DiscordLoginButton } from '../../components/discord-login-button'
import { Avatar } from '../../components/ui/avatar'
import { Brand } from '../../components/layout/brand'
import { isKakaoMobile } from '../../lib/kakao-browser'
import shareImage from '../../assets/brand/invitation-share.png?url&no-inline'

const preview = createServerFn({ method: 'GET' }).validator((token: string) => token).handler(async ({ data }) => {
  const request = getRequest()
  const { invitationPreview } = await import('../../modules/identity/service.js')
  const invite = await invitationPreview(data)
  const party = !invite ? await previousRecruitmentOnServer(request, data) : undefined
  let signedIn = false
  if (invite && request.headers.has('cookie') && isKakaoMobile(request.headers.get('user-agent') ?? '')) {
    const { getViewerForRequest } = await import('../../server/identity.functions.js')
    signedIn = Boolean(await getViewerForRequest(request))
  }
  return { invite, party, signedIn, origin: new URL(process.env.BETTER_AUTH_URL || request.url).origin }
})
const description = 'Discord 서버 친구들과 함께할 게임을 고르고, 모두 가능한 시간에 약속을 잡으세요.'
const previewHeaders = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' }

export const Route = createFileRoute('/invite/$token')({
  loader: async ({ params }) => {
    const result = await preview({ data: params.token })
    if (result.party) throw redirect({ to: '/parties/$eventId', params: { eventId: result.party } })
    return result
  },
  headers: () => previewHeaders,
  head: ({ loaderData, params }) => {
    if (!loaderData) return {}
    const { invite, origin } = loaderData
    const title = invite ? invite.workspaceName + ' - 어셈블' : '어셈블 초대'
    const image = new URL(invite?.card ? '/share/' + invite.card : shareImage, origin).href
    const alt = invite?.card ? invite.workspaceName + ' 서버 아이콘과 어셈블 게임 약속 초대장' : '달력과 여우가 그려진 어셈블 게임 약속 초대장'
    const content = invite ? description : '사용할 수 없는 초대입니다. 새 초대 링크를 요청하십시오.'
    return { meta: [
      { title }, { name: 'description', content }, { name: 'robots', content: 'noindex,nofollow' },
      { property: 'og:type', content: 'website' }, { property: 'og:locale', content: 'ko_KR' },
      { property: 'og:site_name', content: '어셈블' }, { property: 'og:title', content: title }, { property: 'og:description', content },
      { property: 'og:url', content: new URL('/invite/' + encodeURIComponent(params.token), origin).href },
      { property: 'og:image', content: image }, { property: 'og:image:type', content: 'image/png' },
      { property: 'og:image:width', content: '1200' }, { property: 'og:image:height', content: '630' }, { property: 'og:image:alt', content: alt },
      { name: 'twitter:card', content: 'summary_large_image' }, { name: 'twitter:title', content: title },
      { name: 'twitter:description', content }, { name: 'twitter:image', content: image }, { name: 'twitter:image:alt', content: alt },
    ] }
  },
  component: Invite,
  server: {
    handlers: {
      HEAD: () => new Response(null, { headers: { ...previewHeaders, 'Content-Type': 'text/html; charset=utf-8' } }),
      POST: async ({ params, request }) => {
        if (request.headers.get('x-assemble-invite') !== 'start' || request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 })
        const response = await handleInvitationRequest(request, params.token)
        const location = new URL(response.headers.get('location')!, request.url)
        const headers = new Headers(previewHeaders)
        const cookie = response.headers.get('set-cookie')
        if (cookie) headers.set('set-cookie', cookie)
        return Response.json({ destination: location.pathname + location.search }, { headers })
      },
    },
  },
})

export async function handleInvitationRequest(request: Request, token: string): Promise<Response> {
  try {
    const intent = await beginEnrollmentOnServer(token)
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
    const search = new URLSearchParams({ flow: intent.flow })
    if (intent.selfJoin) search.set('enrollment', 'self')
    if (intent.sharedWorkspaceId) {
      search.set('enrollment', 'server')
      search.set('returnTo', '/settings?welcome=' + intent.sharedWorkspaceId)
    }
    if (intent.eventId) {
      search.set('enrollment', 'recruitment')
      search.set('returnTo', '/parties/' + intent.eventId)
    }
    return new Response(null, { status: 302, headers: {
      Location: '/login?' + search,
      'Set-Cookie': `${intent.cookieName}=${intent.intentId}; HttpOnly; Path=/api/auth/sign-in/social; SameSite=Lax; Max-Age=600${secure}`,
      'Cache-Control': 'no-store',
    } })
  } catch (error: unknown) {
    if (await isIdentityErrorOnServer(error)) {
      const party = await previousRecruitmentOnServer(request, token)
      if (party) return Response.redirect(new URL('/parties/' + party, request.url), 302)
      return Response.redirect(new URL('/login?enrollment=invalid', request.url), 302)
    }
    throw error
  }
}

const beginEnrollmentOnServer = createServerOnlyFn(async (token: string) => {
  const { beginEnrollment } = await import('../../modules/identity/service.js')
  const { enrollmentFlow, enrollmentCookieName } = await import('../../modules/identity/enrollment-flow.server.js')
  const intent = await beginEnrollment(token)
  const flow = enrollmentFlow(intent.intentId)
  return { ...intent, flow, cookieName: enrollmentCookieName(flow) }
})

const previousRecruitmentOnServer = createServerOnlyFn(async (request: Request, token: string) => {
  if (!request.headers.has('cookie')) return undefined
  const { getViewerForRequest } = await import('../../server/identity.functions.js')
  const viewer = await getViewerForRequest(request)
  if (!viewer) return undefined
  const { redeemedRecruitmentForMember } = await import('../../modules/identity/service.js')
  return redeemedRecruitmentForMember(token, viewer.id)
})

const isIdentityErrorOnServer = createServerOnlyFn(async (error: unknown) => {
  const { IdentityError } = await import('../../modules/identity/service.js')
  return error instanceof IdentityError
})

function Invite() {
  const { invite, signedIn } = Route.useLoaderData()
  const { token } = Route.useParams()
  async function prepare() {
    const result = await fetch('/invite/' + encodeURIComponent(token), {
      method: 'POST', credentials: 'same-origin', headers: { 'x-assemble-invite': 'start' },
    })
    if (!result.ok) throw new Error('Invitation unavailable')
    const { destination } = await result.json()
    const next = new URL(destination, window.location.origin)
    if (next.origin !== window.location.origin) throw new Error('Invalid invitation destination')
    const flow = next.searchParams.get('flow')
    if (next.pathname !== '/login' || !flow) {
      window.location.assign(next.href)
      return
    }
    return { flow, enrollment: next.searchParams.get('enrollment') ?? undefined, returnTo: next.searchParams.get('returnTo') ?? undefined }
  }
  return <AppShell showNavigation={false}><main className="page stack login-page">
    <Card className="stack-small"><CardHeader>
      <div className="app-brand login-brand"><Brand /></div>
      {invite ? <div className="invite-server-heading">
        <span aria-hidden="true"><Avatar name={invite.workspaceName} src={invite.iconUrl ?? undefined} initialCount={1} /></span>
        <h1 className="page-title">{invite.workspaceName}</h1>
      </div> : <h1 className="page-title">사용할 수 없는 초대입니다</h1>}
      <p>{invite ? '게임 약속에 초대받았습니다. 이 서버의 Discord 계정으로 로그인하십시오.' : '초대한 사람에게 새 링크를 요청하십시오.'}</p>
      {invite?.kind === 'server' && <p className="support-text">가입 후 테스트 DM으로 알림 수신을 확인할 수 있습니다.</p>}
    </CardHeader>{invite ? <DiscordLoginButton prepare={prepare} kakaoEntry={signedIn ? undefined : { inviteToken: token }} /> : <Link className="button button-secondary" to="/login">로그인으로 이동</Link>}</Card>
  </main></AppShell>
}
