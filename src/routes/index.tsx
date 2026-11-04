import { createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { Card, CardHeader } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/' } })
    return viewer
  },
  component: Home,
})

function Home() {
  const viewer = Route.useLoaderData()
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header"><div><p className="eyebrow">친구들과 함께</p><h1 className="page-title">게임 약속</h1></div><Button aria-describedby="create-party-preparing" compact disabled>모집 만들기</Button></header>
        <p className="support-text" id="create-party-preparing">모집 만들기는 준비 중입니다.</p>
        <Card className="state-panel"><CardHeader><Badge tone="warning">응답 요청 없음</Badge><h2 className="section-title">아직 처리할 요청이 없어요</h2><p className="support-text">초대된 친구가 만든 모집에 참여하면 시간 입력과 일정 동의를 여기에서 안내합니다.</p></CardHeader><Button aria-describedby="browse-party-preparing" disabled variant="secondary">모집 살펴보기</Button><p className="support-text" id="browse-party-preparing">모집 목록은 준비 중입니다.</p></Card>
        <Card><CardHeader><Badge>서비스 준비 중</Badge><h2 className="section-title">친구의 게임 약속을 한곳에서</h2><p className="support-text">모집, 내 약속, 확정된 일정을 탭에서 확인할 수 있습니다.</p></CardHeader></Card>
      </main>
    </AppShell>
  )
}
