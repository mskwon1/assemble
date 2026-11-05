import { Link, createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { ConfirmAction, CopyPartyLink, ParticipantStack, PartyStatusPair, durationLabel, gameName, periodLabel, type Party } from '../../components/parties/party-ui'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { cancelRecruitmentEvent, closeRecruitmentEvent, getRecruitmentEvent, joinRecruitmentEvent, leaveRecruitmentEvent } from '../../server/events.functions'
import { getViewer } from '../../server/identity.functions'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type DetailParty = Party & {
  readonly currentProposalId?: string | null
  readonly participants: readonly { readonly id: string; readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly isHost: boolean }[]
}

export const Route = createFileRoute('/parties/$eventId')({
  loader: async ({ params }): Promise<{ readonly viewer: Viewer; readonly party?: DetailParty; readonly error?: string }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: `/parties/${params.eventId}` } })
    if (!uuidPattern.test(params.eventId)) throw notFound()
    const result = await getRecruitmentEvent({ data: { eventId: params.eventId } })
    if (!result.ok) return { viewer, error: result.message }
    if (!result.value) throw notFound()
    return { viewer, party: result.value }
  },
  component: PartyDetail,
  notFoundComponent: MissingParty,
})

function PartyDetail() {
  const { error, party, viewer } = Route.useLoaderData()
  const { eventId } = Route.useParams()
  if (error || !party) return <AppShell viewer={viewer}><main className="page stack"><Card className="state-panel state-panel-error"><h1 className="page-title">모집을 불러오지 못했어요</h1><p className="support-text">{error ?? '모집을 찾을 수 없습니다.'}</p><a className="button button-secondary" href={`/parties/${eventId}`}>다시 시도</a><Link className="button button-ghost" to="/">모집 목록으로</Link></Card></main></AppShell>
  return <PartyDetailBody party={party} viewer={viewer} />
}

function PartyDetailBody({ party, viewer }: { readonly party: DetailParty; readonly viewer: Viewer }) {
  const eventIdForAction = party.id
  const command = useRef<Record<string, string>>({})
  const [hydrated, setHydrated] = useState(false)
  const [message, setMessage] = useState<string>()
  const [pending, setPending] = useState<string>()
  useEffect(() => setHydrated(true), [])
  function id(kind: string): string { return command.current[kind] ??= crypto.randomUUID() }
  async function perform(kind: 'join' | 'leave' | 'close' | 'cancel') {
    setPending(kind); setMessage(undefined)
    const data = { commandId: id(kind), eventId: eventIdForAction }
    try {
      const response = kind === 'join' ? await joinRecruitmentEvent({ data }) : kind === 'leave' ? await leaveRecruitmentEvent({ data }) : kind === 'close' ? await closeRecruitmentEvent({ data }) : await cancelRecruitmentEvent({ data })
      if (!response.ok) { setMessage(response.message); return }
      window.location.reload()
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도해 주세요. 같은 요청으로 다시 시도합니다.') } finally { setPending(undefined) }
  }
  return <AppShell viewer={viewer}><main className="page stack"><Link className="back-link" to="/">모집 목록으로</Link><Card className="party-detail stack"><div className="party-detail-header"><div className="stack-small"><p className="eyebrow">게임 모집</p><h1 className="page-title">{gameName(party.game)}</h1><PartyStatusPair party={party} /></div><CopyPartyLink disabled={!hydrated} eventId={party.id} /></div><dl className="party-detail-facts"><div><dt>모집 기간</dt><dd>{periodLabel(party)}</dd></div><div><dt>플레이 시간</dt><dd>{durationLabel(party.durationMinutes)}</dd></div><div><dt>참여 인원</dt><dd>{party.participantCount}/{party.capacity}명 · 최소 {party.minimum}명</dd></div></dl>{party.phase === 'availability' ? <p className="state-panel state-panel-loading">모집이 마감됐어요. 현재 일정은 시간 조율 중입니다.</p> : null}{(party.phase === 'proposed' || party.phase === 'final') && party.currentProposalId ? <section className="state-panel state-panel-loading"><p>{party.phase === 'final' ? '시간이 정해졌어요.' : '현재 제안에 동의해 주세요.'}</p><Link className="button button-primary" params={{ eventId: party.id, proposalId: party.currentProposalId }} to="/parties/$eventId/proposals/$proposalId">{party.phase === 'final' ? '확정 일정 보기' : '일정 동의 보기'}</Link></section> : null}{party.phase === 'cancelled' ? <p className="state-panel state-panel-error">이 모집은 전체 취소되었어요. 새 참가나 시간 입력은 할 수 없습니다.</p> : null}{message ? <p className="field-error" role="alert">{message}{message.includes('Discord') ? <> <Link to="/settings">Discord 수신 설정 확인</Link></> : null} <a href={`/parties/${party.id}`}>최신 상태 새로고침</a></p> : null}<section className="stack-small"><h2 className="section-title">참가자</h2><ParticipantStack hostId={party.host.id} participants={party.participants} /></section><section aria-label="모집 행동" className="party-actions">{party.phase === 'availability' && party.joined && party.currentRoundId ? <Link className="button button-primary" params={{ eventId: party.id }} search={{ roundId: party.currentRoundId }} to="/parties/$eventId/availability">가능한 시간 입력</Link> : null}{party.canJoin ? <Button disabled={!hydrated || pending === 'join'} onClick={() => perform('join')}>{pending === 'join' ? '참가 처리 중' : '참가하기'}</Button> : null}{party.canLeave ? <ConfirmAction action={() => perform('leave')} description="참가를 취소하면 방장에게 알려 드리고 이후 시간 입력 요청을 받지 않아요." disabled={!hydrated || Boolean(pending)} title="참가 취소">참가 취소</ConfirmAction> : null}{party.canClose ? <ConfirmAction action={() => perform('close')} description="현재 참가자 전원에게 가능한 시간 입력을 요청합니다. 최소 희망 인원보다 적어도 마감할 수 있어요." disabled={!hydrated || Boolean(pending)} title="모집 마감">모집 마감</ConfirmAction> : null}{party.canCancel ? <ConfirmAction action={() => perform('cancel')} description="현재 참가자 모두에게 전체 취소 안내를 보냅니다. 전체 취소 후에는 다시 모집을 열 수 없어요." disabled={!hydrated || Boolean(pending)} title="전체 취소">전체 취소</ConfirmAction> : null}{!party.canJoin && !party.canLeave && !party.canClose && !party.canCancel && !(party.phase === 'availability' && party.joined) ? <p className="support-text">지금 할 수 있는 모집 작업이 없어요. 최신 상태를 확인해 주세요.</p> : null}</section></Card></main></AppShell>
}

function MissingParty() { return <main className="page stack"><Card className="state-panel"><Badge tone="warning">모집을 찾을 수 없음</Badge><h1 className="page-title">이 모집은 없거나 볼 수 없어요</h1><p className="support-text">링크가 오래되었거나 권한이 바뀌었을 수 있습니다.</p><Link className="button button-secondary" to="/">모집 목록으로</Link></Card></main> }
