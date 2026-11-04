import { createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { Card } from '../../components/ui/card'
import { getViewer } from '../../server/identity.functions'

export const Route = createFileRoute('/me/parties')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/me/parties' } })
    return viewer
  },
  component: MyParties,
})

function MyParties() {
  const viewer = Route.useLoaderData()
  return <AppShell viewer={viewer}><main className="page stack"><header><p className="eyebrow">내 일정</p><h1 className="page-title">내 약속</h1></header><Card className="state-panel"><h2 className="section-title">아직 참가한 약속이 없어요</h2><p className="support-text">모집 탭에서 친구가 만든 게임 약속을 확인할 수 있습니다.</p></Card></main></AppShell>
}
