import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { recruitmentLabel, scheduleLabel } from '../components/parties/party-ui'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog'
import { getViewer } from '../server/identity.functions'
import { getHostTransferView, respondHostTransfer } from '../server/transfers.functions'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type TransferView = {
  readonly status: 'current' | 'stale'
  readonly eventId: string
  readonly transferId: string
  readonly gameName: string | null
  readonly fromHost: { readonly memberId: string; readonly displayName: string }
  readonly target: { readonly participationId: string; readonly memberId: string; readonly displayName: string }
  readonly transferStatus: 'pending' | 'accepted' | 'rejected' | 'superseded' | 'cancelled'
  readonly phase: 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'
  readonly recruitmentStatus: 'open' | 'closed'
  readonly canRespond: boolean
}
type View = TransferView | { readonly status: 'forbidden' } | { readonly status: 'unavailable' | 'load-failure'; readonly eventId: string; readonly transferId: string }
type Current = TransferView & { readonly status: 'current' }
type Pending = 'accept' | 'reject' | undefined

export const Route = createFileRoute('/parties_/$eventId/transfers/$transferId')({
  loader: async ({ params }): Promise<{ readonly viewer: Viewer; readonly view: View }> => {
    const viewer = await getViewer()
    const target = `/parties/${params.eventId}/transfers/${params.transferId}`
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: target } })
    if (!uuid.test(params.eventId) || !uuid.test(params.transferId)) return { viewer, view: { ...params, status: 'unavailable' } }
    try {
      const result = await getHostTransferView({ data: params })
      return { viewer, view: result.ok ? result.value ?? { ...params, status: 'unavailable' } : { ...params, status: 'load-failure' } }
    } catch { return { viewer, view: { ...params, status: 'load-failure' } } }
  },
  component: HostTransferPage,
})

function isCurrent(view: View): view is Current { return view.status === 'current' }

function HostTransferPage() {
  const loaded = Route.useLoaderData()
  const params = Route.useParams()
  const navigate = useNavigate()
  const [view, setView] = useState<View>(loaded.view)
  useEffect(() => setView(loaded.view), [loaded.view])
  async function refresh() {
    try {
      const result = await getHostTransferView({ data: params })
      if (!result.ok || !result.value) return false
      setView(result.value)
      return true
    } catch { return false }
  }
  if (!isCurrent(view)) return <TransferState eventId={params.eventId} onRetry={refresh} view={view} viewer={loaded.viewer} />
  return <CurrentTransfer navigate={navigate} onRefresh={refresh} view={view} viewer={loaded.viewer} />
}

function TransferState({ eventId, onRetry, view, viewer }: { readonly eventId: string; readonly onRetry: () => Promise<boolean>; readonly view: Exclude<View, Current>; readonly viewer: Viewer }) {
  const [pending, setPending] = useState(false)
  const stale = view.status === 'stale'
  const forbidden = view.status === 'forbidden'
  const title = view.status === 'load-failure' ? '방장 요청을 불러오지 못했습니다' : stale ? '이 방장 요청은 더 이상 응답할 수 없습니다' : forbidden ? '방장 요청 응답 권한이 없습니다' : '방장 요청을 찾을 수 없습니다'
  const description = view.status === 'load-failure' ? '연결을 확인한 뒤 다시 시도하십시오.' : stale ? '대상이 떠났거나 다시 참여했거나, 요청이 교체·처리·취소되었습니다. 최신 모집 상태를 확인하십시오.' : forbidden ? '현재 방장과 요청을 받은 정확한 참가자만 이 요청을 볼 수 있습니다.' : '링크가 오래되었거나 요청이 취소되었습니다.'
  return <AppShell showNavigation={false} viewer={viewer}><main className="page stack"><Card className="state-panel state-panel-error"><h1 className="page-title">{title}</h1><p className="support-text">{description}</p>{view.status === 'load-failure' ? <Button disabled={pending} onClick={async () => { setPending(true); await onRetry(); setPending(false) }}>{pending ? '불러오는 중' : '다시 시도'}</Button> : null}<Link className="button button-secondary" params={{ eventId }} to="/parties/$eventId">최신 모집 보기</Link></Card></main></AppShell>
}

function CurrentTransfer({ navigate, onRefresh, view, viewer }: { readonly navigate: ReturnType<typeof useNavigate>; readonly onRefresh: () => Promise<boolean>; readonly view: Current; readonly viewer: Viewer }) {
  const [hydrated, setHydrated] = useState(false)
  const [pending, setPending] = useState<Pending>()
  const [message, setMessage] = useState<string>()
  const [rejectOpen, setRejectOpen] = useState(false)
  const commands = useRef(new Map<'accept' | 'reject', string>())
  useEffect(() => setHydrated(true), [])
  const locked = !hydrated || Boolean(pending)

  async function respond(answer: 'accept' | 'reject') {
    const commandId = commands.current.get(answer) ?? crypto.randomUUID()
    commands.current.set(answer, commandId)
    setPending(answer); setMessage(undefined)
    try {
      const result = await respondHostTransfer({ data: { commandId, eventId: view.eventId, transferId: view.transferId, answer } })
      if (!result.ok) { setMessage(result.message); return }
      commands.current.delete(answer)
      await navigate({ params: { eventId: result.value.eventId }, to: '/parties/$eventId' })
    } catch { setMessage('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.') } finally { setPending(undefined); setRejectOpen(false) }
  }

  return <AppShell showNavigation={false} viewer={viewer}><div className="focus-shell"><header className="focus-header"><Link className="back-link" params={{ eventId: view.eventId }} to="/parties/$eventId">모집으로</Link><div><strong>{view.gameName}</strong><p className="support-text">방장 양도 요청</p></div></header><main className="page stack"><Card className="stack"><h1 className="page-title">방장을 맡아 주십시오</h1><dl className="proposal-summary"><div><dt>요청한 방장</dt><dd>{view.fromHost.displayName}</dd></div><div><dt>요청받은 사람</dt><dd>{view.target.displayName}</dd></div><div><dt>모집 상태</dt><dd>{recruitmentLabel(view)}</dd></div><div><dt>일정 상태</dt><dd>{scheduleLabel(view.phase)}</dd></div></dl><p className="support-text">수락은 방장 관리 권한만 바꿉니다. 참가 취소, 일정 동의, 시간 입력 동의는 되지 않으며 현재 일정과 모집 상태도 바뀌지 않습니다.</p></Card>{message ? <p className="field-error" role="alert">{message} <Button compact disabled={locked} onClick={() => void onRefresh()} variant="ghost">최신 상태 확인</Button></p> : null}{!view.canRespond ? <Card className="state-panel state-panel-error"><h2 className="section-title">이 요청에는 응답할 수 없습니다</h2><p className="support-text">현재 대상 참가자와 요청 상태가 바뀌었을 수 있습니다. 최신 모집을 확인하십시오.</p><Link className="button button-secondary" params={{ eventId: view.eventId }} to="/parties/$eventId">최신 모집 보기</Link></Card> : null}</main>{view.canRespond ? <div className="focus-action-bar"><div className="proposal-actions"><Button disabled={locked} onClick={() => void respond('accept')}>{pending === 'accept' ? '방장 변경 중' : '방장 맡기'}</Button><Button disabled={locked} onClick={() => setRejectOpen(true)} variant="secondary">거절</Button></div></div> : null}</div><Dialog onOpenChange={(open) => { if (!locked) setRejectOpen(open) }} open={rejectOpen}><DialogContent><DialogTitle className="section-title">방장 요청을 거절하시겠습니까?</DialogTitle><DialogDescription className="support-text">현재 방장은 그대로 유지됩니다. 이 요청만 종료되고 약속의 참가나 일정에는 영향이 없습니다.</DialogDescription><div className="dialog-actions"><Button disabled={locked} onClick={() => setRejectOpen(false)} variant="secondary">돌아가기</Button><Button disabled={locked} onClick={() => void respond('reject')}>{pending === 'reject' ? '거절 처리 중' : '거절하기'}</Button></div></DialogContent></Dialog></AppShell>
}
