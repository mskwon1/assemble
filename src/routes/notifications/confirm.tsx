import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { Button } from '../../components/ui/button'
import { Card, CardHeader } from '../../components/ui/card'
import { safeReturnTo } from '../../lib/safe-return-to'
import { getViewer } from '../../server/identity.functions'
import { confirmDiscordTest } from '../../server/discord.functions'

type ConfirmationData = { readonly viewer: Viewer }
type ConfirmationSearch = { readonly token?: string }

function searchValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.find((item): item is string => typeof item === 'string')
  return undefined
}

export const Route = createFileRoute('/notifications/confirm')({
  loader: async ({ location }): Promise<ConfirmationData> => {
    const viewer = await getViewer()
    if (!viewer) {
      const returnTo = safeReturnTo(`${location.pathname}${location.searchStr}`)
      throw redirect({ to: '/login', search: { returnTo } })
    }
    return { viewer }
  },
  validateSearch: (search: Record<string, unknown>): ConfirmationSearch => ({ token: searchValue(search.token) }),
  component: DiscordConfirmation,
})

function DiscordConfirmation() {
  const { viewer } = Route.useLoaderData()
  const { token } = Route.useSearch()
  const navigate = useNavigate()
  const [error, setError] = useState<string>()
  const [isConfirming, setIsConfirming] = useState(false)
  const tokenIsPresent = typeof token === 'string' && /^[A-Za-z0-9_-]{32,}$/.test(token)

  async function confirm() {
    if (!token) return
    setError(undefined)
    setIsConfirming(true)
    try {
      await confirmDiscordTest({ data: { token } })
      await navigate({ replace: true, to: '/settings' })
    } catch {
      setError('이 확인 링크를 사용할 수 없습니다. 로그인한 계정, Discord 수신 동의와 링크 유효 시간을 확인해 주세요.')
      setIsConfirming(false)
    }
  }

  return <AppShell showNavigation={false} viewer={viewer}><main className="page stack confirmation-page"><Card className="stack-small"><CardHeader><p className="eyebrow">Discord 수신 확인</p><h1 className="page-title">테스트 DM을 받았나요?</h1><p className="support-text">로그인한 본인이 확인하면 Discord 수신 준비가 완료됩니다. 이 링크는 한 번만 사용할 수 있어요.</p></CardHeader>{!tokenIsPresent ? <p className="field-error" role="alert">이 확인 링크를 사용할 수 없습니다. 설정에서 테스트 DM을 다시 보내 주세요.</p> : null}{error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}<Button disabled={!tokenIsPresent || isConfirming} onClick={confirm}>{isConfirming ? '확인 중' : '수신 확인 완료'}</Button></Card></main></AppShell>
}
