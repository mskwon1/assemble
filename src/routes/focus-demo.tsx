import { createFileRoute, Link, redirect } from '@tanstack/react-router'
import { type Viewer } from '../components/layout/app-shell'
import { Button } from '../components/ui/button'
import { Field } from '../components/ui/field'
import { getViewer } from '../server/identity.functions'

export const Route = createFileRoute('/focus-demo')({
  loader: async (): Promise<Viewer> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/focus-demo' } })
    return viewer
  },
  component: FocusDemo,
})

function FocusDemo() {
  return (
    <div className="focus-shell">
      <header className="focus-header">
        <Link aria-label="검토 화면으로 돌아가기" className="button button-ghost button-compact" to="/ui">←</Link>
        <strong>시간 입력</strong>
      </header>
      <main className="page stack">
        <div>
          <p className="eyebrow">집중 입력 화면</p>
          <h1 className="page-title">가능한 시간을 알려 주십시오</h1>
        </div>
        <p className="support-text">이 화면은 하단 행동 영역만 사용하며 주요 탐색 탭을 함께 표시하지 않습니다.</p>
        <Field hint="30분 단위로 입력합니다." id="availability-time" label="가능한 시간" placeholder="예: 토요일 19:00" />
      </main>
      <footer className="focus-action-bar"><Button>초안 저장</Button></footer>
    </div>
  )
}
