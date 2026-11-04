import { createFileRoute } from '@tanstack/react-router'
import { AppShell } from '../components/layout/app-shell'
import { Card } from '../components/ui/card'

export const Route = createFileRoute('/calendar')({ component: Calendar })

function Calendar() {
  return <AppShell><main className="page stack"><header><p className="eyebrow">함께 보는 일정</p><h1 className="page-title">캘린더</h1></header><Card className="state-panel"><h2 className="section-title">확정된 일정이 없어요</h2><p className="support-text">전원 동의로 확정된 게임 약속만 이곳에 표시됩니다.</p></Card></main></AppShell>
}
