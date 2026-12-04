import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { ProposalScheduleSummary, ResponseProgress, ScheduleTimeFacts, kstDateTimeLabel } from '../components/scheduling/proposal-ui'
import { DeadlinePicker } from '../components/inputs/deadline-picker'
import { Button } from '../components/ui/button'
import { Avatar } from '../components/ui/avatar'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { getViewer } from '../server/identity.functions'
import { answerProposal, getProposalView, updateProposalDeadline } from '../server/proposals.functions'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type ServerView = Awaited<ReturnType<typeof getProposalView>> extends { readonly ok: true; readonly value: infer Value } | { readonly ok: false } ? Value : never
type View = NonNullable<ServerView> | { readonly status: 'unavailable' | 'load-failure'; readonly eventId: string; readonly proposalId: string }
type Current = Extract<NonNullable<ServerView>, { readonly status: 'current' }>
type Pending = 'agree' | 'reject' | 'deadline' | 'refresh' | undefined

export const Route = createFileRoute('/parties_/$eventId/proposals/$proposalId')({
  loader: async ({ params }): Promise<{ readonly viewer: Viewer; readonly view: View }> => {
    const viewer = await getViewer()
    const target = `/parties/${params.eventId}/proposals/${params.proposalId}`
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: target } })
    if (!uuid.test(params.eventId) || !uuid.test(params.proposalId)) return { viewer, view: { eventId: params.eventId, proposalId: params.proposalId, status: 'unavailable' } }
    try {
      const result = await getProposalView({ data: params })
      return { viewer, view: result.ok ? result.value ?? { ...params, status: 'unavailable' } : { ...params, status: 'load-failure' } }
    } catch { return { viewer, view: { ...params, status: 'load-failure' } } }
  },
  component: ProposalPage,
})

function isCurrent(view: View): view is Current { return view.status === 'current' }

function commandId(ref: React.MutableRefObject<Map<string, { readonly id: string; readonly payload: string }>>, kind: string, payload: unknown) {
  const serialized = JSON.stringify(payload)
  const prior = ref.current.get(kind)
  if (prior?.payload === serialized) return prior.id
  const id = crypto.randomUUID()
  ref.current.set(kind, { id, payload: serialized })
  return id
}

function ProposalPage() {
  const loaded = Route.useLoaderData()
  const navigate = useNavigate()
  const [view, setView] = useState<View>(loaded.view)
  useEffect(() => setView(loaded.view), [loaded.view])
  async function refresh() {
    try {
      const result = await getProposalView({ data: { eventId: loaded.view.eventId, proposalId: loaded.view.proposalId } })
      if (!result.ok || !result.value) return false
      setView(result.value)
      return true
    } catch { return false }
  }
  if (!isCurrent(view)) return <ProposalState view={view} viewer={loaded.viewer} onRetry={refresh} />
  return <CurrentProposal key={view.proposalId} navigate={navigate} onRefresh={refresh} view={view} viewer={loaded.viewer} />
}

function ParticipantResponses({ participants, participationId }: Pick<Current, 'participants' | 'participationId'>) {
  return <ul className="proposal-roster" aria-label="참가자별 응답">
    {participants.map(({ member, answer, participationId: id }) => <li key={id}>
      <span aria-hidden="true"><Avatar name={member.displayName} src={member.profileImageUrl ?? undefined} /></span>
      <span className="proposal-member">{member.displayName}{id === participationId && <small>나</small>}</span>
      <span className="proposal-answer" data-answer={answer ?? 'pending'}>{answer === 'agree' ? '동의' : answer === 'reject' ? '거절' : '미응답'}</span>
    </li>)}
  </ul>
}

function ProposalState({ onRetry, view, viewer }: { readonly onRetry: () => Promise<boolean>; readonly view: Exclude<View, Current>; readonly viewer: Viewer }) {
  const [pending, setPending] = useState(false)
  if (view.status === 'rejected') return <AppShell showNavigation={false} viewer={viewer}><main className="page stack">
    <Card className="stack-small"><p className="support-text">{view.gameName ?? '게임 약속'}</p><h1 className="page-title">재조율로 종료된 제안입니다</h1>
      <dl className="proposal-summary"><ScheduleTimeFacts durationMinutes={view.durationMinutes} startsAt={view.startsAt} endsAt={view.endsAt} /></dl>
    </Card><Card className="stack-small">
      <h2 className="section-title">종료 당시 응답</h2>
      <ParticipantResponses participants={view.participants} participationId={view.participationId} />
      {view.currentProposalId && <Link className="button button-secondary" params={{ eventId: view.eventId, proposalId: view.currentProposalId }} to="/parties/$eventId/proposals/$proposalId">현재 일정 보기</Link>}
      <Link className="back-link" params={{ eventId: view.eventId }} to="/parties/$eventId">모집으로 돌아가기</Link>
    </Card></main></AppShell>
  const stale = view.status === 'stale'
  const forbidden = view.status === 'forbidden'
  const terminal = stale && view.reason === 'terminal'
  const title = view.status === 'load-failure' ? '일정 제안을 불러오지 못했습니다' : terminal ? '이 약속은 취소되었습니다' : stale ? (view.currentProposalId ? '새 일정 제안이 있습니다' : '종료된 일정 제안입니다') : forbidden ? '일정 동의 권한이 없습니다' : '일정 제안을 찾을 수 없습니다'
  const description = view.status === 'load-failure' ? '연결을 확인한 뒤 다시 시도하십시오.' : terminal ? '취소된 약속에는 응답하거나 기한을 바꿀 수 없습니다.' : stale ? '이 제안의 응답이 종료되었습니다. 모집에서 현재 일정을 확인하십시오.' : forbidden ? '현재 참가자만 일정에 응답할 수 있습니다.' : '링크가 오래되었거나 제안이 취소되었습니다.'
  return <AppShell showNavigation={false} viewer={viewer}><main className="page stack"><Card className="state-panel state-panel-error"><h1 className="page-title">{title}</h1><p className="support-text">{description}</p>{view.status === 'load-failure' ? <Button disabled={pending} onClick={async () => { setPending(true); await onRetry(); setPending(false) }}>{pending ? '불러오는 중' : '다시 시도'}</Button> : null}{stale && !terminal && view.currentProposalId ? <Link className="button button-primary" params={{ eventId: view.eventId, proposalId: view.currentProposalId }} to="/parties/$eventId/proposals/$proposalId">현재 일정 보기</Link> : null}<Link className="button button-secondary" params={{ eventId: view.eventId }} to="/parties/$eventId">모집으로 돌아가기</Link></Card></main></AppShell>
}

function CurrentProposal({ navigate, onRefresh, view, viewer }: { readonly navigate: ReturnType<typeof useNavigate>; readonly onRefresh: () => Promise<boolean>; readonly view: Current; readonly viewer: Viewer }) {
  const [hydrated, setHydrated] = useState(false)
  const [pending, setPending] = useState<Pending>()
  const [message, setMessage] = useState<string>()
  const [rejectOpen, setRejectOpen] = useState(false)
  const [deadlineOpen, setDeadlineOpen] = useState(false)
  const [deadline, setDeadline] = useState(kstDateTimeLabel(view.deadlineAt).replace(' ', 'T'))
  const [deadlineError, setDeadlineError] = useState<string>()
  const attempts = useRef(new Map<string, { readonly id: string; readonly payload: string }>())
  useEffect(() => setHydrated(true), [])
  const locked = !hydrated || Boolean(pending)
  const hasStarted = new Date(view.startsAt) <= new Date()
  const expired = new Date(view.deadlineAt) <= new Date()
  const respond = async (answer: 'agree' | 'reject') => {
    const payload = { answer, eventId: view.eventId, participationId: view.participationId, proposalId: view.proposalId }
    setPending(answer); setMessage(undefined)
    try {
      const result = await answerProposal({ data: { ...payload, commandId: commandId(attempts, answer, payload) } })
      if (!result.ok) { setMessage(result.message); return }
      attempts.current.delete(answer)
      if (result.value.phase === 'availability') await navigate({ params: { eventId: view.eventId }, search: { roundId: result.value.roundId }, to: '/parties/$eventId/availability' })
      else if (!(await onRefresh())) setMessage('응답은 저장됐지만 최신 화면을 불러오지 못했습니다.')
    } catch { setMessage('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.') } finally { setPending(undefined); setRejectOpen(false) }
  }
  const changeDeadline = async () => {
    const deadlineAt = fromKst(deadline)
    if (!deadlineAt) { setDeadlineError('한국 시간 날짜와 시간을 모두 입력하십시오.'); return }
    if (new Date(deadlineAt) <= new Date() || new Date(deadlineAt) > new Date(view.startsAt)) { setDeadlineError('시작 전의 미래 기한을 입력하십시오.'); return }
    const payload = { deadlineAt, eventId: view.eventId, proposalId: view.proposalId }
    setPending('deadline'); setMessage(undefined)
    try {
      const result = await updateProposalDeadline({ data: { ...payload, commandId: commandId(attempts, 'deadline', payload) } })
      if (!result.ok) setDeadlineError(result.message)
      else { attempts.current.delete('deadline'); setDeadlineOpen(false); if (!(await onRefresh())) setMessage('기한은 변경됐지만 최신 화면을 불러오지 못했습니다.') }
    } catch { setDeadlineError('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.') } finally { setPending(undefined) }
  }
  async function refreshResponses() {
    setPending('refresh'); setMessage(undefined)
    try {
      if (!(await onRefresh())) setMessage('참가자 응답을 불러오지 못했습니다.')
    } finally { setPending(undefined) }
  }
  const mine = view.participants.find((participant) => participant.participationId === view.participationId)?.answer
  const title = view.phase === 'final' ? '시간이 정해졌습니다'
    : mine === 'agree' ? '이 시간에 동의했습니다'
    : hasStarted ? '약속 시작 시간이 지났습니다'
    : expired ? '응답 기한이 지났습니다' : '이 시간에 동의하십니까?'
  return <AppShell showNavigation={false} viewer={viewer}><div className="focus-shell">
    <header className="focus-header"><Link className="back-link" params={{ eventId: view.eventId }} to="/parties/$eventId">모집으로</Link><div><strong>{view.game.name ?? '게임 약속'}</strong><p className="support-text">일정 동의</p></div></header>
    <main className="page stack">
      <Card className="stack"><h1 className="page-title">{title}</h1>
        <ProposalScheduleSummary durationMinutes={view.durationMinutes} schedule={view} />
        <p className="support-text">{view.phase === 'final' ? '현재 참가자 전원이 동의했습니다.' : hasStarted ? '시작 시간이 지났습니다. 가능한 시간을 다시 받거나 약속을 취소하십시오.' : expired ? '응답 기한이 지났습니다. 자동으로 동의 처리하지 않았습니다.' : '현재 참가자 전원이 동의하면 시간이 정해집니다.'}</p>
      </Card>
      <Card className="stack-small"><h2 className="section-title">참가자 응답</h2>
        <div className="proposal-response-tools">
          <ResponseProgress agreedCount={view.agreedCount} requiredCount={view.requiredCount} />
          {view.phase === 'proposed' && <Button compact disabled={locked} onClick={refreshResponses} variant="ghost">현황 새로고침</Button>}
        </div>
        <ParticipantResponses participants={view.participants} participationId={view.participationId} />
      </Card>
      {message && <p className="field-error" role="alert">{message} <Button compact disabled={locked} onClick={onRefresh} variant="ghost">최신 상태 확인</Button></p>}
    </main>{view.phase === 'proposed' ? <div className="focus-action-bar"><div className="proposal-actions">{mine === null && (view.actions.canAgree || expired || hasStarted) ? <Button disabled={locked || expired || hasStarted} onClick={() => respond('agree')}>{pending === 'agree' ? '동의 처리 중' : '동의'}</Button> : null}{view.actions.canReject ? <Button disabled={locked} onClick={() => setRejectOpen(true)} variant="secondary">{mine === 'agree' ? '가능한 시간 다시 받기' : '거절하고 재조율'}</Button> : null}{view.actions.canChangeDeadline ? <Button disabled={locked || hasStarted} onClick={() => { setDeadlineError(undefined); setDeadlineOpen(true) }} variant="ghost">응답 기한 변경</Button> : null}</div></div> : null}</div><Dialog onOpenChange={(open) => { if (!locked) setRejectOpen(open) }} open={rejectOpen}><DialogContent><DialogTitle className="section-title">가능한 시간을 다시 받으시겠습니까?</DialogTitle><DialogDescription className="support-text">이 제안을 닫고 참가자 전원에게 가능한 시간을 다시 요청합니다. 기존 시간은 초안으로 남고 다시 제출해야 합니다.</DialogDescription><div className="dialog-actions"><Button disabled={locked} onClick={() => setRejectOpen(false)} variant="secondary">돌아가기</Button><Button disabled={locked} onClick={() => respond('reject')}>재조율하기</Button></div></DialogContent></Dialog><Dialog onOpenChange={(open) => { if (!locked) setDeadlineOpen(open) }} open={deadlineOpen}><DialogContent><DialogTitle className="section-title">응답 기한 변경</DialogTitle><DialogDescription className="support-text">현재 기한: {kstDateTimeLabel(view.deadlineAt)}. 미응답자가 응답할 수 있는 시간이 바뀝니다.</DialogDescription><DeadlinePicker disabled={locked} error={deadlineError} label="새 기한 (한국 시간)" onChange={setDeadline} value={deadline} /><div className="dialog-actions"><Button disabled={locked} onClick={() => setDeadlineOpen(false)} variant="secondary">취소</Button><Button disabled={locked} onClick={changeDeadline}>{pending === 'deadline' ? '변경 중' : '기한 변경'}</Button></div></DialogContent></Dialog></AppShell>
}

function fromKst(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined
  const instant = new Date(`${value}:00+09:00`)
  return Number.isNaN(instant.getTime()) ? undefined : instant.toISOString()
}
