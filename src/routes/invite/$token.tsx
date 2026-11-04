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
    return new Response(null, { status: 302, headers: { Location: '/login', 'Set-Cookie': `enrollment_intent=${intent.intentId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600${secure}` } })
  } catch (error: unknown) {
    if (await isIdentityErrorOnServer(error)) {
      return Response.redirect(new URL('/login?enrollment=invalid', request.url), 302)
    }
    throw error
  }
}

const beginEnrollmentOnServer = createServerOnlyFn(async (token: string) => {
  const { beginEnrollment } = await import('../../modules/identity/service.js')
  return beginEnrollment(token)
})

const isIdentityErrorOnServer = createServerOnlyFn(async (error: unknown) => {
  const { IdentityError } = await import('../../modules/identity/service.js')
  return error instanceof IdentityError
})

function Invite() {
  return <AppShell><main className="page stack"><Card><CardHeader><h1 className="page-title">초대를 확인하고 있어요</h1><p className="support-text">유효한 초대는 Discord 로그인 전용 세션으로 바꾼 뒤 원문 링크를 주소에서 제거합니다.</p><Link className="button" to="/login">Discord 로그인으로 계속</Link></CardHeader></Card></main></AppShell>
}
