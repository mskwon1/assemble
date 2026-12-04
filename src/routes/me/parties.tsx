import { createFileRoute, redirect } from '@tanstack/react-router'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { PartyCard, type Party } from '../../components/parties/party-ui'
import { useEffect, useState } from 'react'
import { kstPeriodDefaults, type KstPeriodDefaults } from '../../components/parties/party-date'
import { PartyNextActions } from '../../components/parties/party-next-actions'
import { Card } from '../../components/ui/card'
import { listMyRecruitmentEvents } from '../../server/events.functions'
import { getViewer } from '../../server/identity.functions'

export const Route = createFileRoute('/me/parties')({
  loader: async (): Promise<{ readonly viewer: Viewer; readonly parties: readonly Party[]; readonly defaults: KstPeriodDefaults; readonly error?: string }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/me/parties' } })
    const result = await listMyRecruitmentEvents()
    const defaults = kstPeriodDefaults(new Date())
    return result.ok ? { viewer, defaults, parties: result.value } : { viewer, defaults, parties: [], error: result.message }
  },
  component: MyParties,
})

function MyParties() {
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => setHydrated(true), [])
  const { defaults, error, parties, viewer } = Route.useLoaderData()
  const active = parties.filter((party) => party.phase !== 'cancelled')
  const cancelled = parties.filter((party) => party.phase === 'cancelled')
  return <AppShell viewer={viewer}><main className="page stack"><header><p className="eyebrow">내 일정</p><h1 className="page-title">내 약속</h1></header>{error ? <Card className="state-panel state-panel-error"><h2 className="section-title">내 약속을 불러오지 못했습니다</h2><p className="support-text">{error}</p></Card> : null}{!error && active.length === 0 ? <Card className="state-panel"><h2 className="section-title">아직 참가한 약속이 없습니다</h2><p className="support-text">모집 탭에서 친구가 만든 게임 약속을 확인할 수 있습니다.</p></Card> : null}{active.length ? <section aria-label="진행 중인 약속" className="party-list">{active.map((party) => <PartyCard key={party.id} party={party}><PartyNextActions eventId={party.id} actions={party.nextActions} defaults={defaults} disabled={!hydrated} /></PartyCard>)}</section> : null}{cancelled.length ? <section className="stack-small" aria-labelledby="cancelled-parties"><h2 className="section-title" id="cancelled-parties">종료된 약속</h2><div className="party-list">{cancelled.map((party) => <PartyCard key={party.id} party={party} />)}</div></section> : null}</main></AppShell>
}
