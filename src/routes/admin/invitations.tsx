import { createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card, CardHeader } from '../../components/ui/card'
import { getViewer, issueInvitation, listInvitations, revokeInvitation } from '../../server/identity.functions'

type Invitation = {
  readonly consumedAt: string | null
  readonly expiresAt: string
  readonly id: string
  readonly revokedAt: string | null
}

type InvitationAdminData = {
  readonly invitations: readonly Invitation[]
  readonly viewer: Viewer
}

function invitationStatus(invitation: Invitation): { readonly label: string; readonly tone: 'neutral' | 'success' | 'warning' } {
  if (invitation.revokedAt) return { label: '회수됨', tone: 'neutral' }
  if (invitation.consumedAt) return { label: '사용됨', tone: 'success' }
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) return { label: '만료됨', tone: 'warning' }
  return { label: '사용 가능', tone: 'warning' }
}

function dateTime(value: string): string {
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(value))
}

export const Route = createFileRoute('/admin/invitations')({
  loader: async (): Promise<InvitationAdminData> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/admin/invitations' } })
    if (viewer.role !== 'admin') throw redirect({ to: '/' })
    return { invitations: await listInvitations(), viewer }
  },
  component: InvitationAdmin,
})

function InvitationAdmin() {
  const initial = Route.useLoaderData()
  const [invitations, setInvitations] = useState(initial.invitations)
  const [issuedUrl, setIssuedUrl] = useState<string>()
  const [message, setMessage] = useState<string>()
  const [error, setError] = useState<string>()
  const [isIssuing, setIsIssuing] = useState(false)
  const [revokingId, setRevokingId] = useState<string>()

  async function issue() {
    setError(undefined)
    setMessage(undefined)
    setIsIssuing(true)
    try {
      const invitation = await issueInvitation()
      setIssuedUrl(invitation.url)
      setInvitations((current) => [{ consumedAt: null, expiresAt: invitation.expiresAt, id: invitation.id, revokedAt: null }, ...current])
      setMessage('새 초대를 발급했습니다. 아래 링크는 지금 한 번만 표시됩니다.')
    } catch {
      setError('초대를 발급하지 못했습니다. 권한과 연결 상태를 확인한 뒤 다시 시도해 주세요.')
    } finally {
      setIsIssuing(false)
    }
  }

  async function copyIssuedUrl() {
    if (!issuedUrl) return
    try {
      await navigator.clipboard.writeText(issuedUrl)
      setMessage('초대 링크를 복사했습니다. 안전한 개인 메시지로만 공유해 주세요.')
    } catch {
      setError('자동으로 복사하지 못했습니다. 링크를 선택해 직접 복사해 주세요.')
    }
  }

  async function revoke(invitationId: string) {
    setError(undefined)
    setMessage(undefined)
    setRevokingId(invitationId)
    try {
      await revokeInvitation({ data: { invitationId } })
      setInvitations((current) => current.map((invitation) => invitation.id === invitationId ? { ...invitation, revokedAt: new Date().toISOString() } : invitation))
      setMessage('초대를 회수했습니다.')
    } catch {
      setError('초대를 회수하지 못했습니다. 이미 사용되었거나 상태가 바뀌었을 수 있습니다.')
    } finally {
      setRevokingId(undefined)
    }
  }

  return (
    <AppShell viewer={initial.viewer}>
      <main className="page stack">
        <header className="stack-small"><p className="eyebrow">관리자 전용</p><h1 className="page-title">초대 관리</h1><p className="support-text">초대 링크는 발급 직후에만 표시됩니다. 목록에는 링크나 토큰을 저장하지 않습니다.</p></header>
        <Card className="stack-small">
          <CardHeader><h2 className="section-title">새 친구 초대</h2><p className="support-text">초대는 7일 동안 한 번만 사용할 수 있습니다.</p></CardHeader>
          <Button disabled={isIssuing} onClick={issue}>{isIssuing ? '초대 발급 중' : '초대 발급'}</Button>
          {message ? <p aria-live="polite" className="support-text">{message}</p> : null}
          {error ? <p aria-live="polite" className="field-error" role="alert">{error}</p> : null}
          {issuedUrl ? <div className="issued-invitation"><label className="field" htmlFor="issued-invitation-url"><span className="field-label">방금 발급한 초대 링크</span><input className="field-input" id="issued-invitation-url" readOnly value={issuedUrl} /></label><Button onClick={copyIssuedUrl} variant="secondary">링크 복사</Button><p className="support-text">복사가 되지 않으면 위 링크를 직접 선택해 복사할 수 있습니다. 이 화면을 벗어나면 다시 볼 수 없습니다.</p></div> : null}
        </Card>
        <section aria-labelledby="invitation-list-title" className="stack-small"><h2 className="section-title" id="invitation-list-title">발급한 초대</h2>{invitations.length === 0 ? <Card className="state-panel"><p>아직 발급한 초대가 없어요.</p></Card> : <div className="invitation-list">{invitations.map((invitation) => { const status = invitationStatus(invitation); const canRevoke = !invitation.consumedAt && !invitation.revokedAt && new Date(invitation.expiresAt).getTime() > Date.now(); return <Card className="invitation-row" key={invitation.id}><div className="stack-small"><Badge tone={status.tone}>{status.label}</Badge><p>만료: {dateTime(invitation.expiresAt)}</p></div>{canRevoke ? <Button compact disabled={revokingId === invitation.id} onClick={() => revoke(invitation.id)} variant="destructive">{revokingId === invitation.id ? '회수 중' : '회수'}</Button> : null}</Card> })}</div>}</section>
      </main>
    </AppShell>
  )
}
