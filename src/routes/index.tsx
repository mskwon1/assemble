import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { PartyCard, type Party } from '../components/parties/party-ui'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Icon } from '../components/ui/icon'
import { listRecruitmentEvents } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'
import { listAvailabilityRequests } from '../server/availability.functions'
import { listProposalRequests } from '../server/proposals.functions'
import { listHostTransferRequests } from '../server/transfers.functions'

type AvailabilityRequest = {
  readonly eventId: string
  readonly roundId: string
  readonly deadlineAt: string
}
type ProposalRequest = { readonly eventId: string; readonly proposalId: string; readonly deadlineAt: string }
type HostTransferRequest = { readonly eventId: string; readonly transferId: string; readonly createdAt: string; readonly gameName: string | null; readonly fromDisplayName: string }

export const Route = createFileRoute('/')({
  loader: async (): Promise<{
    readonly viewer: Viewer
    readonly parties: readonly Party[]
    readonly requests: readonly AvailabilityRequest[]
    readonly proposalRequests: readonly ProposalRequest[]
    readonly hostTransferRequests: readonly HostTransferRequest[]
    readonly error?: string
    readonly requestsError?: string
    readonly proposalRequestsError?: string
    readonly hostTransferRequestsError?: string
  }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/' } })
    const result = await listRecruitmentEvents()
    const requests = await listAvailabilityRequests()
    const proposalRequests = await listProposalRequests()
    const hostTransferRequests = await listHostTransferRequests()
    return result.ok
      ? {
          viewer,
          parties: result.value,
          requests: requests.ok ? requests.value : [],
          proposalRequests: proposalRequests.ok ? proposalRequests.value : [],
          hostTransferRequests: hostTransferRequests.ok ? hostTransferRequests.value : [],
          ...(requests.ok ? {} : { requestsError: requests.message }),
          ...(proposalRequests.ok ? {} : { proposalRequestsError: proposalRequests.message }),
          ...(hostTransferRequests.ok ? {} : { hostTransferRequestsError: hostTransferRequests.message }),
        }
      : {
          viewer,
          parties: [],
          requests: requests.ok ? requests.value : [],
          proposalRequests: proposalRequests.ok ? proposalRequests.value : [],
          hostTransferRequests: hostTransferRequests.ok ? hostTransferRequests.value : [],
          error: result.message,
          ...(requests.ok ? {} : { requestsError: requests.message }),
          ...(proposalRequests.ok ? {} : { proposalRequestsError: proposalRequests.message }),
          ...(hostTransferRequests.ok ? {} : { hostTransferRequestsError: hostTransferRequests.message }),
        }
  },
  component: Home,
})

function Home() {
  const {
    error,
    parties,
    requests: initialRequests,
    requestsError: initialRequestsError,
    proposalRequests: initialProposalRequests,
    proposalRequestsError: initialProposalRequestsError,
    hostTransferRequests: initialHostTransferRequests,
    hostTransferRequestsError: initialHostTransferRequestsError,
    viewer,
  } = Route.useLoaderData()
  const [requests, setRequests] = useState(initialRequests)
  const [requestsError, setRequestsError] = useState(initialRequestsError)
  const [retryingRequests, setRetryingRequests] = useState(false)
  const [proposalRequests, setProposalRequests] = useState(initialProposalRequests)
  const [proposalRequestsError, setProposalRequestsError] = useState(initialProposalRequestsError)
  const [retryingProposalRequests, setRetryingProposalRequests] = useState(false)
  const [hostTransferRequests, setHostTransferRequests] = useState(initialHostTransferRequests)
  const [hostTransferRequestsError, setHostTransferRequestsError] = useState(initialHostTransferRequestsError)
  const [retryingHostTransferRequests, setRetryingHostTransferRequests] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    setHydrated(true)
    setRequests(initialRequests)
    setRequestsError(initialRequestsError)
    setProposalRequests(initialProposalRequests)
    setProposalRequestsError(initialProposalRequestsError)
    setHostTransferRequests(initialHostTransferRequests)
    setHostTransferRequestsError(initialHostTransferRequestsError)
  }, [initialHostTransferRequests, initialHostTransferRequestsError, initialProposalRequests, initialProposalRequestsError, initialRequests, initialRequestsError])
  const retryRequests = async () => {
    setRetryingRequests(true)
    try {
      const result = await listAvailabilityRequests()
      if (result.ok) {
        setRequests(result.value)
        setRequestsError(undefined)
      } else setRequestsError(result.message)
    } catch {
      setRequestsError('시간 입력 요청을 다시 불러오지 못했어요.')
    } finally {
      setRetryingRequests(false)
    }
  }
  const retryProposalRequests = async () => {
    setRetryingProposalRequests(true)
    try { const result = await listProposalRequests(); if (result.ok) { setProposalRequests(result.value); setProposalRequestsError(undefined) } else setProposalRequestsError(result.message) } catch { setProposalRequestsError('일정 동의 요청을 다시 불러오지 못했어요.') } finally { setRetryingProposalRequests(false) }
  }
  const retryHostTransferRequests = async () => {
    setRetryingHostTransferRequests(true)
    try {
      const result = await listHostTransferRequests()
      if (result.ok) {
        setHostTransferRequests(result.value)
        setHostTransferRequestsError(undefined)
      } else setHostTransferRequestsError(result.message)
    } catch {
      setHostTransferRequestsError('방장 요청을 다시 불러오지 못했어요.')
    } finally {
      setRetryingHostTransferRequests(false)
    }
  }
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header home-hero">
          <div className="home-hero-copy">
            <p className="eyebrow">친구들과 함께</p>
            <h1 className="page-title">게임 약속</h1>
            <p className="support-text home-intro">이번 주에 함께 놀 시간을 편하게 맞춰 보세요.</p>
          </div>
          <Link className="button button-primary home-create-action" to="/parties/new">
            <Icon name="plus" size={19} /> 모집 만들기
          </Link>
        </header>
        {error ? (
          <Card className="state-panel state-panel-error">
            <h2 className="section-title">모집을 불러오지 못했어요</h2>
            <p className="support-text">{error}</p>
            <Link className="button button-secondary" to="/">
              다시 시도
            </Link>
          </Card>
        ) : null}
        {requestsError ? (
          <section aria-label="시간 입력 요청" className="stack-small">
            <Card className="state-panel state-panel-error">
              <h2 className="section-title">
                시간 입력 요청을 불러오지 못했어요
              </h2>
              <p className="support-text">{requestsError}</p>
              <Button
                disabled={!hydrated || retryingRequests}
                onClick={retryRequests}
                variant="secondary"
              >
                {retryingRequests ? '다시 불러오는 중' : '다시 시도'}
              </Button>
            </Card>
          </section>
        ) : null}
        {proposalRequestsError ? <section aria-label="일정 동의 요청" className="stack-small"><Card className="state-panel state-panel-error"><h2 className="section-title">일정 동의 요청을 불러오지 못했어요</h2><p className="support-text">{proposalRequestsError}</p><Button disabled={!hydrated || retryingProposalRequests} onClick={retryProposalRequests} variant="secondary">{retryingProposalRequests ? '다시 불러오는 중' : '다시 시도'}</Button></Card></section> : null}
        {hostTransferRequestsError ? <section aria-label="방장 요청" className="stack-small"><Card className="state-panel state-panel-error"><h2 className="section-title">방장 요청을 불러오지 못했어요</h2><p className="support-text">{hostTransferRequestsError}</p><Button disabled={!hydrated || retryingHostTransferRequests} onClick={retryHostTransferRequests} variant="secondary">{retryingHostTransferRequests ? '다시 불러오는 중' : '다시 시도'}</Button></Card></section> : null}
        {requests.length ? (
          <section aria-label="시간 입력 요청" className="request-list stack-small">
            <div className="home-section-header">
              <div className="home-section-copy"><p className="eyebrow">응답이 필요해요</p><h2 className="section-title">내 시간 입력 요청</h2></div>
            </div>
            {requests.map((request) => <Card className="request-card" key={request.roundId}>
              <span className="request-card-icon"><Icon name="calendar" size={24} /></span>
              <div className="request-card-copy">
                <strong>가능한 시간을 알려 주세요</strong>
                <p className="support-text request-card-deadline">기한 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.deadlineAt))}</p>
              </div>
              <Link
                className="button button-primary request-card-action"
                params={{ eventId: request.eventId }}
                search={{ roundId: request.roundId }}
                to="/parties/$eventId/availability"
              >
                가능한 시간 입력 <Icon name="arrow-right" size={18} />
              </Link>
            </Card>)}
          </section>
        ) : null}
        {proposalRequests.length ? <section aria-label="일정 동의 요청" className="request-list stack-small"><div className="home-section-header"><div className="home-section-copy"><p className="eyebrow">확인을 기다려요</p><h2 className="section-title">내 일정 동의 요청</h2></div></div>{proposalRequests.map((request) => <Card className="request-card" key={request.proposalId}><span className="request-card-icon"><Icon name="clock" size={24} /></span><div className="request-card-copy"><strong>제안된 시간을 확인해 주세요</strong><p className="support-text request-card-deadline">응답 기한 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.deadlineAt))}</p></div><Link className="button button-primary request-card-action" params={{ eventId: request.eventId, proposalId: request.proposalId }} to="/parties/$eventId/proposals/$proposalId">일정 동의 <Icon name="arrow-right" size={18} /></Link></Card>)}</section> : null}
        {hostTransferRequests.length ? <section aria-label="방장 요청" className="stack-small"><h2 className="section-title">내 방장 요청</h2>{hostTransferRequests.map((request) => <Card className="party-card" key={request.transferId}><div className="stack-small"><h3 className="section-title">{request.gameName ?? '게임 약속'}</h3><p className="support-text">{request.fromDisplayName}님이 방장을 맡아 달라고 요청했어요.</p><p className="support-text">요청 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.createdAt))}</p></div><Link className="button button-primary" params={{ eventId: request.eventId, transferId: request.transferId }} to="/parties/$eventId/transfers/$transferId">방장 요청 보기</Link></Card>)}</section> : null}
        {!error && parties.length === 0 ? (
          <Card className="state-panel">
            <h2 className="section-title">열린 모집이 없어요</h2>
            <p className="support-text">
              첫 게임 약속을 만들어 친구들에게 링크를 보내 보세요.
            </p>
            <Link className="button button-secondary" to="/parties/new">
              모집 만들기
            </Link>
          </Card>
        ) : null}
        {parties.length ? (
          <section aria-label="열린 모집" className="stack-small">
            <div className="home-section-header">
              <div className="home-section-copy"><p className="eyebrow">함께할 게임을 골라요</p><h2 className="section-title">열린 모집</h2><p className="support-text">참가할 모집을 열어 보고, 지금 가능한 친구들과 시간을 맞춰요.</p></div>
            </div>
            <div className="party-list">{parties.map((party) => <PartyCard key={party.id} party={party} />)}</div>
          </section>
        ) : null}
      </main>
    </AppShell>
  )
}
