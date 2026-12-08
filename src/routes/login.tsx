import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell } from '../components/layout/app-shell'
import { Brand } from '../components/layout/brand'
import { Button } from '../components/ui/button'
import { Card, CardHeader } from '../components/ui/card'
import { safeReturnTo } from '../lib/safe-return-to'
import { discordMembershipRequiredCode, enrollmentFlowHeader } from '../lib/enrollment'
import { getLoginAvailability } from '../server/identity.functions'

type LoginStartResult = { readonly url: string }

type LoginSearch = {
  readonly flow?: string
  readonly enrollment?: string
  readonly error?: string
  readonly returnTo?: string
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
    flow: searchValue(search.flow),
    enrollment: searchValue(search.enrollment),
    error: Array.isArray(search.error) && search.error.includes(discordMembershipRequiredCode) ? discordMembershipRequiredCode : searchValue(search.error),
    returnTo: searchValue(search.returnTo),
  }),
  component: Login,
})

function Login() {
  const { discordConfigured } = Route.useLoaderData()
  const { enrollment, error: oauthError, returnTo, flow } = Route.useSearch()
  const [hydrated, setHydrated] = useState(false)
  const [error, setError] = useState<string>()
  const [isStarting, setIsStarting] = useState(false)
  useEffect(() => setHydrated(true), [])
  const enrollmentInvalid = enrollment === 'invalid'
  const oauthFailed = Boolean(oauthError)

  async function beginDiscordLogin() {
    setError(undefined)
    setIsStarting(true)
    try {
      const retry = new URLSearchParams({ returnTo: safeReturnTo(returnTo) })
      if (enrollment === 'recruitment' || enrollment === 'self' || enrollment === 'server') retry.set('enrollment', enrollment)
      if (flow !== undefined) retry.set('flow', flow)
      const response = await fetch('/api/auth/sign-in/social', {
        body: JSON.stringify({ callbackURL: safeReturnTo(returnTo), errorCallbackURL: '/login?' + retry, provider: 'discord' }),
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', ...(flow === undefined ? {} : { [enrollmentFlowHeader]: flow }) },
        method: 'POST',
      })
      if (response.status === 400 && flow !== undefined) {
        setError('이 탭의 초대를 확인할 수 없습니다. 받은 초대 링크를 다시 여십시오.')
        setIsStarting(false)
        return
      }
      const payload: unknown = await response.json().catch(() => undefined)
      const result = loginStartResult(payload)
      if (!response.ok || !result) throw new Error('Discord sign-in start failed')
      window.location.assign(result.url)
    } catch {
      setError('Discord 로그인을 시작하지 못했습니다. 설정을 확인한 뒤 다시 시도하십시오.')
      setIsStarting(false)
    }
  }

  return (
    <AppShell showNavigation={false}>
      <main className="page stack login-page">
        <Card className="stack-small">
          <CardHeader>
            <div className="app-brand login-brand"><Brand /></div>
            <p>Discord 서버에서 함께 게임할 친구를 모으고, 모두 가능한 시간에 약속을 잡습니다.</p>
            <h1 className="page-title">Discord로 로그인</h1>
            <p className="support-text">{enrollment === 'server' ? '초대한 서버의 Discord 계정으로 로그인하십시오. 가입 후 테스트 DM으로 알림 수신을 확인할 수 있습니다.' : enrollment === 'self' ? '가입 명령을 실행한 Discord 계정으로 로그인하면 해당 서버의 일반 회원으로 가입됩니다.' : enrollment === 'recruitment' ? '초대받은 Discord 계정으로 어셈블에 가입하면 초대받은 모집으로 이동합니다. 참가 여부는 거기서 직접 정할 수 있습니다.' : '처음이라면 서버의 지정 채널에서 /어셈블 가입을 실행하거나 받은 초대 링크를 여십시오. 이미 가입했다면 바로 로그인할 수 있습니다.'}</p>
          </CardHeader>
          <a href="/install">Discord 서버에 어셈블 추가</a>
          {enrollmentInvalid ? <p className="field-error" role="alert">초대 링크가 만료되었거나 이미 사용할 수 없습니다. 서버 지정 채널에서 /어셈블 가입을 다시 실행하거나 초대를 보낸 사람에게 새 링크를 요청하십시오.</p> : null}
          {oauthError === discordMembershipRequiredCode ? <p className="field-error" role="alert">이 Discord 계정은 초대받은 서버의 멤버가 아닙니다. 해당 Discord 서버에 먼저 가입한 뒤 받은 초대 링크를 다시 여십시오.</p> :
            oauthFailed ? <p className="field-error" role="alert">{enrollment === 'self' ? '가입을 완료하지 못했습니다. /어셈블 가입을 다시 실행하고 같은 Discord 계정으로 로그인하십시오.' : enrollment === 'recruitment' ? '초대를 완료하지 못했습니다. 방장이 선택한 Discord 계정으로 다시 로그인하십시오. 모집이 마감됐다면 방장에게 확인하십시오.' : 'Discord 로그인이 취소되었거나 완료되지 않았습니다. 다시 시도하십시오.'}</p> : null}
          {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
          {discordConfigured ? <Button disabled={!hydrated || isStarting} onClick={beginDiscordLogin}>{isStarting ? 'Discord 로그인으로 이동 중' : 'Discord로 로그인'}</Button> : <Card className="state-panel state-panel-error" role="alert"><h2 className="section-title">Discord 로그인을 아직 사용할 수 없습니다</h2><p className="support-text">운영자가 Discord 로그인 설정을 완료할 때까지 가입과 로그인은 시작할 수 없습니다.</p></Card>}
        </Card>
      </main>
    </AppShell>
  )
}
