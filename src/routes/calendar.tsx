import { createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/calendar')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/calendar' } })
    return viewer
  },
  component: Calendar,
})

function Calendar() {
  const viewer = Route.useLoaderData()
  return <AppShell viewer={viewer}><main className="page stack"><header><p className="eyebrow">함께 보는 일정</p><h1 className="page-title">캘린더</h1></header><Card className="state-panel"><h2 className="section-title">확정된 일정이 없어요</h2><p className="support-text">전원 동의로 확정된 게임 약속만 이곳에 표시됩니다.</p></Card></main></AppShell>
}
