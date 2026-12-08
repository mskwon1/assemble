import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppShell } from '../../components/layout/app-shell'
import { ConfirmAction, scheduleLabel } from '../../components/parties/party-ui'
import { Card } from '../../components/ui/card'
import type { ManagedRecruitment, ManagedState } from '../../modules/events/moderation.server'
import { getManagedRecruitments, moderateServerRecruitment } from '../../server/events.functions'
import { getViewer } from '../../server/identity.functions'

const labels = { active: '모집·약속', cancelled: '취소됨', removed: '제거됨' } as const
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' })

export const Route = createFileRoute('/admin/recruitments')({
  validateSearch: (search: Record<string, unknown>): { state?: ManagedState; page?: number } => ({
    ...(search.state === 'cancelled' || search.state === 'removed' ? { state: search.state } : {}),
    ...(typeof search.page === 'number' && Number.isSafeInteger(search.page) && search.page > 1 && search.page <= 1_000_000 ? { page: search.page } : {}),
  }),
  loaderDeps: ({ search }) => ({ state: search.state ?? 'active', page: search.page ?? 1 }),
  loader: { staleReloadMode: 'blocking', handler: async ({ deps }) => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/admin/recruitments' } })
    if (viewer.role !== 'admin') throw redirect({ to: '/' })
    const result = await getManagedRecruitments({ data: deps })
    if (!result.ok) throw new Error(result.message)
    return { viewer, ...result.value, ...deps }
  } },
  component: RecruitmentAdmin,
})

function RecruitmentAdmin() {
  const {viewer, items, state, page, hasNext} = Route.useLoaderData()
  const serverName = viewer.workspaces?.find(workspace => workspace.id === viewer.workspaceId)?.name
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [message, setMessage] = useState<string>()
  async function moderate(party: ManagedRecruitment, action: 'cancel'|'remove') {
    setError(undefined)
    setMessage(undefined)
    try {
      const result = await moderateServerRecruitment({ data: { eventId: party.id, commandId: crypto.randomUUID(), action } })
      if (!result.ok) { setError(result.message); return false }
      await router.invalidate()
      setMessage(`${party.gameName ?? '이름 없는 게임'} 모집을 ${action === 'cancel' ? '취소' : '제거'}했습니다.`)
      return true
    } catch {
      setError('처리 결과를 확인할 수 없습니다. 새로고침한 뒤 다시 확인하십시오.')
      return false
    }
  }
  return <AppShell viewer={viewer}>
    <main className="page stack settings-page">
      <header className="stack-small">
        <p className="eyebrow">{serverName ?? '현재 서버'} · 관리자 전용</p>
        <h1 className="page-title">모집 관리</h1>
        <Link className="directory-crosslink" to="/admin/invitations" search={{tab:'members'}}>회원·초대 현황</Link>
      </header>
      <nav aria-label="모집 관리 상태" className="moderation-filters">
        {(['active','cancelled','removed'] as const).map(filter => <Link key={filter} to="/admin/recruitments" search={filter === 'active' ? {} : {state:filter}} aria-current={filter === state ? 'page' : undefined} className={`button button-compact button-${filter === state ? 'primary' : 'secondary'}`}>{labels[filter]}</Link>)}
      </nav>
      {message && <p role="status" className="support-text">{message}</p>}
      {error && <p role="alert" className="field-error">{error}</p>}
      {items.length === 0 && <Card><p>표시할 모집이 없습니다.</p></Card>}
      {items.map(party => {
        const name = party.gameName ?? '이름 없는 게임'
        const reference = '#' + party.id.slice(0, 8)
        const subject = `${name} · 방장 ${party.hostName} · ${party.periodLabel} · ${reference}`
        return <Card className="moderation-row" key={party.id} aria-label={subject}>
          <div className="stack-small">
            <h2 className="section-title">{state === 'removed' ? name : <Link to="/parties/$eventId" params={{eventId:party.id}} className="party-card-link">{name}</Link>}</h2>
            <p className="support-text">{party.periodLabel} · 방장 {party.hostName} · {reference}</p>
            <p className="support-text">{state === 'active'
              ? `${scheduleLabel(party.phase)} · 생성 ${dateFormat.format(new Date(party.createdAt))}`
              : `${labels[state]} · ${party.handledBy ?? '처리자 미상'} ${party.handledAt ? dateFormat.format(new Date(party.handledAt)) : ''}`}</p>
          </div>
          {state !== 'removed' && <div className="moderation-actions">
            {state === 'active' && <ConfirmAction action={() => moderate(party,'cancel')} title="모집 취소" description={`${subject} 모집을 취소합니다. 참가자의 일정 조율이 종료되고 취소 기록이 남습니다.`} error={error}>모집 취소</ConfirmAction>}
            <ConfirmAction action={() => moderate(party,'remove')} title="모집 제거" destructive description={`${subject} 모집을 ${state === 'active' ? '취소하고 ' : ''}회원 목록과 공유 링크에서 숨깁니다. 관리자는 제거 기록을 확인할 수 있습니다.`} error={error}>제거</ConfirmAction>
          </div>}
        </Card>
      })}
      {(page > 1 || hasNext) && <nav className="moderation-filters" aria-label="모집 목록 페이지">
        {page > 1 && <Link className="button button-secondary" to="/admin/recruitments" search={{state,page:page-1}}>이전</Link>}
        {hasNext && <Link className="button button-secondary" to="/admin/recruitments" search={{state,page:page+1}}>다음</Link>}
      </nav>}
    </main>
  </AppShell>
}
