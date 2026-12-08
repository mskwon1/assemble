import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { AppShell } from '../../components/layout/app-shell'
import { PartyCard } from '../../components/parties/party-ui'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { Icon } from '../../components/ui/icon'
import { listRecruitmentEvents } from '../../server/events.functions'
import { getViewer } from '../../server/identity.functions'

export const Route = createFileRoute('/parties/')({
  loader: async () => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/parties' } })
    const result = await listRecruitmentEvents().catch(() => ({ ok: false as const, message: '연결을 확인한 뒤 다시 시도해 주십시오.' }))
    return { viewer, result }
  },
  component: RecruitmentList,
})

function RecruitmentList() {
  const { viewer, result } = Route.useLoaderData()
  const router = useRouter()
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header home-hero">
          <h1 className="page-title">열린 모집</h1>
          <Link className="button button-primary home-create-action" to="/parties/new">
            <Icon name="plus" size={19} /> 모집 만들기
          </Link>
        </header>
        {!result.ok ? (
          <Card className="state-panel state-panel-error">
            <h2 className="section-title">모집을 불러오지 못했습니다</h2>
            <p className="support-text">{result.message}</p>
            <Button variant="secondary" onClick={() => void router.invalidate()}>다시 시도</Button>
          </Card>
        ) : result.value.length ? (
          <div className="party-list">
            {result.value.map(party => <PartyCard key={party.id} party={party} />)}
          </div>
        ) : (
          <Card className="state-panel">
            <h2 className="section-title">열린 모집이 없습니다</h2>
            <p className="support-text">새 약속을 만들고 친구에게 링크를 보내십시오.</p>
          </Card>
        )}
      </main>
    </AppShell>
  )
}
