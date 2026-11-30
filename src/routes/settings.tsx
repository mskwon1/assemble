import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardHeader } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'
import { getDiscordReadiness, sendDiscordTest, setDiscordConsent } from '../server/discord.functions'
import { getRecentNotificationFailure } from '../server/notifications.functions'

type SettingsData = {
  readonly recentNotificationFailure: Awaited<ReturnType<typeof getRecentNotificationFailure>>
  readonly readiness: Awaited<ReturnType<typeof getDiscordReadiness>>
  readonly viewer: Viewer
}

type FailureCode = 'configuration' | 'dm-blocked' | 'forbidden' | 'network' | 'rate-limited' | 'server' | 'timeout' | 'unauthorized'

function failureMessage(code: FailureCode, retryAfterSeconds?: number): string {
  switch (code) {
    case 'configuration': return 'Discord 봇 설정이 아직 완료되지 않았습니다. 운영자에게 알려 주십시오.'
    case 'dm-blocked': return 'Discord에서 이 앱의 DM을 받을 수 없습니다. 개인정보와 서버 DM 설정을 확인하십시오.'
    case 'forbidden': return 'Discord가 테스트 DM 전송을 허용하지 않았습니다. 설정을 확인한 뒤 다시 시도하십시오.'
    case 'network': return 'Discord 연결에 실패했습니다. 네트워크를 확인한 뒤 다시 시도하십시오.'
    case 'rate-limited': return retryAfterSeconds ? `${retryAfterSeconds}초 뒤에 다시 시도하십시오.` : '잠시 뒤에 다시 시도하십시오.'
    case 'timeout': return 'Discord 응답이 늦어 테스트 DM을 보내지 못했습니다. 잠시 후 다시 시도하십시오.'
    case 'unauthorized': return 'Discord 봇 인증 정보를 확인해야 합니다. 운영자에게 알려 주십시오.'
    case 'server': return '테스트 DM을 보내지 못했습니다. 잠시 후 다시 시도하십시오.'
  }
}

function presentation(readiness: SettingsData['readiness']): { readonly description: string; readonly label: string; readonly tone: 'error' | 'success' | 'warning' } {
  switch (readiness.status) {
    case 'awaiting-consent': return { description: '테스트 DM을 보내려면 Discord 알림 수신에 동의하십시오.', label: '수신 동의 필요', tone: 'warning' }
    case 'awaiting-confirmation': return { description: 'Discord DM에서 받은 링크를 열어 수신을 확인하십시오.', label: '수신 확인 필요', tone: 'warning' }
    case 'delivery-failed': return { description: readiness.deliveryFailure ? failureMessage(readiness.deliveryFailure.code, readiness.deliveryFailure.retryAfterSeconds) : '테스트 DM을 보내지 못했습니다.', label: '테스트 DM 실패', tone: 'error' }
    case 'ready': return { description: 'Discord 테스트 DM 수신을 확인했습니다.', label: '수신 준비 완료', tone: 'success' }
  }
}

function notificationFailureMessage(code: string): string {
  switch (code) {
    case 'configuration':
    case 'unauthorized': return 'Discord 알림 설정을 확인해야 합니다. 잠시 후에도 계속되면 운영자에게 알려 주십시오.'
    case 'dm-blocked':
    case 'forbidden': return 'Discord에서 이 앱의 DM을 받을 수 없습니다. 개인정보와 서버 DM 설정을 확인하십시오.'
    case 'network':
    case 'server':
    case 'timeout': return 'Discord 알림을 보내지 못했습니다. 잠시 후 다시 확인하십시오.'
    case 'rate-limited': return 'Discord 알림을 잠시 보낼 수 없습니다. 잠시 후 다시 확인하십시오.'
    default: return '최근 Discord 알림을 보내지 못했습니다. Discord 수신 설정을 확인하십시오.'
  }
}

function notificationFailureTime(occurredAt: string): string {
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  }).format(new Date(occurredAt))
}

export const Route = createFileRoute('/settings')({
  validateSearch: (search: Record<string, unknown>): { party?: string } => typeof search.party === 'string' && /^[0-9a-f-]{36}$/i.test(search.party) ? { party: search.party } : {},
  loader: {
    staleReloadMode: 'blocking',
    handler: async (): Promise<SettingsData> => {
      const viewer = await getViewer()
      if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/settings' } })
      const [readiness, recentNotificationFailure] = await Promise.all([getDiscordReadiness(), getRecentNotificationFailure()])
      return { readiness, recentNotificationFailure, viewer }
    },
  },
  component: Settings,
})

function Settings() {
  const initial = Route.useLoaderData()
  const { party } = Route.useSearch()
  const [readiness, setReadiness] = useState(initial.readiness)
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [pendingAction, setPendingAction] = useState<'consent' | 'test'>()
  const current = presentation(readiness)
  const consented = readiness.status !== 'awaiting-consent'

  async function changeConsent(next: boolean) {
    setError(undefined)
    setMessage(undefined)
    setPendingAction('consent')
    try {
      setReadiness(await setDiscordConsent({ data: { consented: next } }))
      setMessage(next ? 'Discord 알림 수신에 동의했습니다. 이제 테스트 DM을 보낼 수 있습니다.' : 'Discord 알림 수신 동의를 철회했습니다.')
    } catch {
      setError(next ? '수신 동의를 저장하지 못했습니다. 다시 시도하십시오.' : '수신 동의를 철회하지 못했습니다. 다시 시도하십시오.')
    } finally {
      setPendingAction(undefined)
    }
  }

  async function requestTest() {
    setError(undefined)
    setMessage(undefined)
    setPendingAction('test')
    try {
      const next = await sendDiscordTest()
      setReadiness(next)
      if (next.status === 'delivery-failed' && next.deliveryFailure) {
        setError(failureMessage(next.deliveryFailure.code, next.deliveryFailure.retryAfterSeconds))
      } else {
        setMessage('테스트 DM을 보냈습니다. Discord에서 받은 링크를 열어 수신을 확인하십시오.')
      }
    } catch {
      setError('테스트 DM을 요청하지 못했습니다. 잠시 후 다시 시도하십시오.')
    } finally {
      setPendingAction(undefined)
    }
  }

  return (
    <AppShell viewer={initial.viewer}>
      <main className="page stack settings-page">
        <header className="stack-small">
          <p className="eyebrow">내 계정</p>
          <h1 className="page-title">내 설정</h1>
          <p className="support-text">친구들에게는 내 Discord 이름과 프로필 사진이 보입니다.</p>
          {party ? <Link className="button button-secondary" to="/parties/$eventId" params={{ eventId: party }}>초대받은 모집으로 돌아가기</Link> : null}
          <Link className="guide-link" to="/guide">이용 가이드</Link>
        </header>
        <Card className="stack-small">
          <CardHeader><h2 className="section-title">Discord 프로필</h2><p className="support-text">{initial.viewer.displayName}</p></CardHeader>
          <Badge tone="success">Discord 로그인 연결됨</Badge>
        </Card>
        <Card aria-labelledby="discord-delivery-title" className="stack-small">
          <CardHeader><div className="settings-title-row"><h2 className="section-title" id="discord-delivery-title">Discord 수신 준비</h2><Badge tone={current.tone}>{current.label}</Badge></div><p className="support-text">{current.description}</p></CardHeader>
          {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
          {message ? <p aria-live="polite" className="support-text">{message}</p> : null}
          <div className="settings-actions">
            {!consented ? <Button disabled={pendingAction !== undefined} onClick={() => changeConsent(true)}>{pendingAction === 'consent' ? '동의 저장 중' : 'DM 수신에 동의'}</Button> : null}
            {consented ? <Button disabled={pendingAction !== undefined} onClick={() => changeConsent(false)} variant="secondary">{pendingAction === 'consent' ? '철회 중' : '수신 동의 철회'}</Button> : null}
            {consented ? <Button disabled={pendingAction !== undefined} onClick={requestTest} variant="secondary">{pendingAction === 'test' ? '테스트 DM 요청 중' : readiness.status === 'delivery-failed' ? '테스트 DM 재시도' : readiness.status === 'ready' ? '테스트 DM 다시 보내기' : '테스트 DM 보내기'}</Button> : null}
          </div>
        </Card>
        {initial.recentNotificationFailure ? <Card aria-labelledby="notification-failure-title" className="stack-small">
          <CardHeader><div className="settings-title-row"><h2 className="section-title" id="notification-failure-title">최근 Discord 알림 실패</h2><Badge tone="error">확인 필요</Badge></div><p className="support-text">{notificationFailureMessage(initial.recentNotificationFailure.code)}</p></CardHeader>
          <p className="support-text">발생 시각: {notificationFailureTime(initial.recentNotificationFailure.occurredAt)}</p>
        </Card> : null}
      </main>
    </AppShell>
  )
}
