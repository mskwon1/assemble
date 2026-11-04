import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { PartyCard, type Party } from '../components/parties/party-ui'
import { Card } from '../components/ui/card'
import { listRecruitmentEvents } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/')({
  loader: async (): Promise<{ readonly viewer: Viewer; readonly parties: readonly Party[]; readonly error?: string }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/' } })
    const result = await listRecruitmentEvents()
    return result.ok ? { viewer, parties: result.value } : { viewer, parties: [], error: result.message }
  },
  component: Home,
})

function Home() {
  const { error, parties, viewer } = Route.useLoaderData()
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header"><div><p className="eyebrow">친구들과 함께</p><h1 className="page-title">게임 약속</h1></div><Link className="button button-primary" to="/parties/new">모집 만들기</Link></header>
        {error ? <Card className="state-panel state-panel-error"><h2 className="section-title">모집을 불러오지 못했어요</h2><p className="support-text">{error}</p><Link className="button button-secondary" to="/">다시 시도</Link></Card> : null}
        {!error && parties.length === 0 ? <Card className="state-panel"><h2 className="section-title">열린 모집이 없어요</h2><p className="support-text">첫 게임 약속을 만들어 친구들에게 링크를 보내 보세요.</p><Link className="button button-secondary" to="/parties/new">모집 만들기</Link></Card> : null}
        {parties.length ? <section aria-label="열린 모집" className="party-list">{parties.map((party) => <PartyCard key={party.id} party={party} />)}</section> : null}
      </main>
    </AppShell>
  )
}
