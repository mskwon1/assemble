import { createServerOnlyFn } from '@tanstack/react-start'
import { createFileRoute, Link } from '@tanstack/react-router'
import { AppShell } from '../../components/layout/app-shell.js'
import { Card, CardHeader } from '../../components/ui/card.js'

export const Route = createFileRoute('/invite/$token')({
  component: Invite,
  server: {
    handlers: {
      GET: ({ params, request }) => handleInvitationRequest(request!, params.token),
    },
  },
})

export async function handleInvitationRequest(request: Request, token: string): Promise<Response> {
  try {
    const intent = await beginEnrollmentOnServer(token)
    const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
    return new Response(null, { status: 302, headers: { Location: intent.eventId ? '/login?enrollment=recruitment&returnTo=' + encodeURIComponent('/parties/' + intent.eventId) : '/login', 'Set-Cookie': `enrollment_intent=${intent.intentId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600${secure}` } })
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
  return beginEnrollment(token)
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
  return <AppShell><main className="page stack"><Card><CardHeader><h1 className="page-title">초대를 확인하고 있습니다</h1><Link className="button" to="/login">Discord 로그인으로 계속</Link></CardHeader></Card></main></AppShell>
}
