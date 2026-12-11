import { createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppShell } from '../components/layout/app-shell'
import { Brand } from '../components/layout/brand'
import { DiscordLoginButton, PartyEntryNotice } from '../components/discord-login-button'
import { Card, CardHeader } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { loginErrorCode, loginFeedback } from '../lib/login-feedback'
import { partyDestination } from '../lib/enrollment'
import { kakaoReturnTo } from '../lib/kakao-browser'
import { getLoginAvailability } from '../server/identity.functions'

type LoginSearch = {
  readonly external?: string
  readonly flow?: string
  readonly enrollment?: string
  readonly error?: string
  readonly returnTo?: string
}

function searchValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return undefined
  return value.find((item): item is string => typeof item === 'string')
}

export const Route = createFileRoute('/login')({
  loaderDeps: ({ search }) => ({
    destination: search.external === 'kakao' && !search.error && !search.flow && !search.enrollment
      ? kakaoReturnTo(search.returnTo) : undefined,
  }),
  loader: async ({ deps }) => {
    const availability = await getLoginAvailability()
    if (availability.signedIn && deps.destination) throw redirect({ href: deps.destination, replace: true })
    return availability
  },
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    external: searchValue(search.external),
    flow: searchValue(search.flow),
    enrollment: searchValue(search.enrollment),
    error: loginErrorCode(search.error),
    returnTo: searchValue(search.returnTo),
  }),
  component: Login,
})

function PartyServerIcon({ path }: { path: string }) {
  const image = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth > 0) setLoaded(true)
  }, [])
  return <img ref={image} className="avatar login-server-icon" alt="모집 서버 아이콘"
    src={'/share/party-' + path.slice('/parties/'.length) + '.png'} referrerPolicy="no-referrer"
    width={48} height={48} decoding="async" onLoad={() => setLoaded(true)}
    style={{ visibility: loaded ? 'visible' : 'hidden' }} />
}

function SignupHelp() {
  const [result, setResult] = useState('')
  async function copyCommand() {
    try {
      await navigator.clipboard.writeText('/어셈블 가입')
      setResult('가입 명령어를 복사했습니다.')
    } catch {
      setResult('위 명령어를 직접 입력해 주세요.')
    }
  }
  return <div className="stack-small">
    <p>링크가 없다면 Discord 서버의 지정 채널에서 <code>/어셈블 가입</code>을 실행한 뒤 ‘어셈블 가입하기’를 눌러 주세요.</p>
    <Button onClick={copyCommand}>가입 명령어 복사</Button>
    {result && <p className="support-text" role="status">{result}</p>}
  </div>
}

function loginInstructions(enrollment?: string) {
  if (enrollment === 'server') return '초대한 서버의 Discord 계정으로 로그인하십시오. 가입 후 테스트 DM으로 알림 수신을 확인할 수 있습니다.'
  if (enrollment === 'self') return '가입 명령을 실행한 Discord 계정으로 로그인하면 해당 서버의 일반 회원으로 가입됩니다.'
  if (enrollment === 'recruitment') return '초대받은 Discord 계정으로 어셈블에 가입하면 초대받은 모집으로 이동합니다. 참가 여부는 거기서 직접 정할 수 있습니다.'
  return '처음이라면 모집 링크나 초대 링크를 열거나, 서버의 지정 채널에서 /어셈블 가입을 실행해 주세요.'
}

function Login() {
  const { discordConfigured, signedIn } = Route.useLoaderData()
  const { enrollment, error: oauthError, returnTo, flow } = Route.useSearch()
  const enrollmentInvalid = enrollment === 'invalid' || oauthError === 'auth_invite_unavailable'
  const party = !enrollment && !flow && partyDestination(returnTo)
  const signup = !party && oauthError === 'auth_signup_required'
  const oauthFailed = Boolean(oauthError)
  const unavailable = oauthError === 'auth_party_unavailable'
  const inactive = oauthError === 'auth_inactive_member'
  const title = unavailable ? '모집을 열 수 없습니다' : inactive ? '회원 자격을 확인해 주세요'
    : signup ? '어셈블 가입이 필요합니다' : enrollmentInvalid ? '초대 링크를 확인해 주세요'
    : party ? '모집 보기' : 'Discord로 로그인'
  const error = party && oauthError === 'auth_signup_required' ? undefined : oauthError

  return (
    <AppShell showNavigation={false}>
      <main className="page stack login-page">
        <Card className="stack-small">
          <CardHeader>
            <div className="app-brand login-brand">
              <Brand />
              {party && !unavailable && !inactive && !enrollmentInvalid && <PartyServerIcon key={party} path={party} />}
            </div>
            {!party && !oauthFailed && !enrollmentInvalid && <p>Discord 서버에서 함께 게임할 친구를 모으고, 모두 가능한 시간에 약속을 잡습니다.</p>}
            <h1 className="page-title">{title}</h1>
            {error ? <p className={signup ? undefined : 'field-error'} role="alert">{loginFeedback(error, enrollment)}</p>
              : enrollmentInvalid ? <p className="field-error" role="alert">{loginFeedback('auth_invite_unavailable')}</p>
              : !party && <p className="support-text">{loginInstructions(enrollment)}</p>}
            {party && !unavailable && !inactive && <>
              <p>해당 Discord 서버에 가입한 계정으로 계속해 주세요.</p>
              <PartyEntryNotice />
            </>}
          </CardHeader>
          {signup && <SignupHelp />}
          {unavailable ? <a className="button button-secondary" href="/">홈으로 이동</a>
            : enrollmentInvalid || signup || inactive ? <a className="button button-secondary" href={party ? '/login?' + new URLSearchParams({ returnTo: party }) : '/login'}>다른 계정으로 로그인</a> : discordConfigured ? (
            <DiscordLoginButton
              partyEntry={Boolean(party)}
              enrollment={enrollment}
              flow={flow}
              returnTo={returnTo}
              kakaoEntry={signedIn || enrollment || flow || oauthFailed ? undefined : { returnTo }}
            />
          ) : (
            <Card className="state-panel state-panel-error" role="alert">
              <h2 className="section-title">Discord 로그인을 아직 사용할 수 없습니다</h2>
              <p className="support-text">운영자가 Discord 로그인 설정을 완료할 때까지 가입과 로그인은 시작할 수 없습니다.</p>
            </Card>
          )}
          {!oauthFailed && !enrollment && !flow && !party && <a href="/install">Discord 서버에 어셈블 추가</a>}
        </Card>
      </main>
    </AppShell>
  )
}
