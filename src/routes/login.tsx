import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell } from '../components/layout/app-shell'
import { Button } from '../components/ui/button'
import { Card, CardHeader } from '../components/ui/card'
import { getLoginAvailability } from '../server/identity.functions'

type LoginStartResult = { readonly url: string }

type LoginSearch = {
  readonly enrollment?: string
  readonly error?: string
}

function loginStartResult(value: unknown): LoginStartResult | undefined {
  if (!value || typeof value !== 'object' || !('url' in value) || typeof value.url !== 'string') return undefined
  return { url: value.url }
}

function searchValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return undefined
  return value.find((item): item is string => typeof item === 'string')
}

export const Route = createFileRoute('/login')({
  loader: () => getLoginAvailability(),
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    enrollment: searchValue(search.enrollment),
    error: searchValue(search.error),
  }),
  component: Login,
})

function Login() {
  const { kakaoConfigured } = Route.useLoaderData()
  const { enrollment, error: oauthError } = Route.useSearch()
  const [error, setError] = useState<string>()
  const [isStarting, setIsStarting] = useState(false)
  const enrollmentInvalid = enrollment === 'invalid'
  const oauthFailed = Boolean(oauthError)

  async function beginKakaoLogin() {
    setError(undefined)
    setIsStarting(true)
    try {
      const response = await fetch('/api/auth/sign-in/social', {
        body: JSON.stringify({ callbackURL: '/', errorCallbackURL: '/login?error=oauth', provider: 'kakao' }),
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      })
      const payload: unknown = await response.json().catch(() => undefined)
      const result = loginStartResult(payload)
      if (!response.ok || !result) throw new Error('Kakao sign-in start failed')
      window.location.assign(result.url)
    } catch {
      setError('카카오 로그인을 시작하지 못했습니다. 설정을 확인한 뒤 다시 시도해 주세요.')
      setIsStarting(false)
    }
  }

  return (
    <AppShell showNavigation={false}>
      <main className="page stack login-page">
        <Card className="stack-small">
          <CardHeader>
            <p className="eyebrow">초대받은 친구 전용</p>
            <h1 className="page-title">카카오로 로그인</h1>
            <p className="support-text">기존 활성 회원은 새 초대 없이 로그인할 수 있습니다. 처음 가입하는 경우에는 먼저 받은 초대 링크를 열어 주세요.</p>
          </CardHeader>
          {enrollmentInvalid ? <p className="field-error" role="alert">초대 링크가 만료되었거나 이미 사용할 수 없습니다. 관리자에게 새 초대를 요청해 주세요.</p> : null}
          {oauthFailed ? <p className="field-error" role="alert">카카오 로그인이 취소되었거나 완료되지 않았습니다. 다시 시도해 주세요.</p> : null}
          {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
          {kakaoConfigured ? <Button disabled={isStarting} onClick={beginKakaoLogin}>{isStarting ? '카카오 로그인으로 이동 중' : '카카오로 로그인'}</Button> : <Card className="state-panel state-panel-error" role="alert"><h2 className="section-title">카카오 로그인을 아직 사용할 수 없어요</h2><p className="support-text">운영자가 카카오 로그인 설정을 완료할 때까지 가입과 로그인은 시작할 수 없습니다.</p></Card>}
        </Card>
      </main>
    </AppShell>
  )
}
