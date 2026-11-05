import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell, type Viewer } from '../components/layout/app-shell'
import { PartyCard, type Party } from '../components/parties/party-ui'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { listRecruitmentEvents } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'
import { listAvailabilityRequests } from '../server/availability.functions'
import { listProposalRequests } from '../server/proposals.functions'

type AvailabilityRequest = {
  readonly eventId: string
  readonly roundId: string
  readonly deadlineAt: string
}
type ProposalRequest = { readonly eventId: string; readonly proposalId: string; readonly deadlineAt: string }

export const Route = createFileRoute('/')({
  loader: async (): Promise<{
    readonly viewer: Viewer
    readonly parties: readonly Party[]
    readonly requests: readonly AvailabilityRequest[]
    readonly proposalRequests: readonly ProposalRequest[]
    readonly error?: string
    readonly requestsError?: string
    readonly proposalRequestsError?: string
  }> => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/' } })
    const result = await listRecruitmentEvents()
    const requests = await listAvailabilityRequests()
    const proposalRequests = await listProposalRequests()
    return result.ok
      ? {
          viewer,
          parties: result.value,
          requests: requests.ok ? requests.value : [],
          proposalRequests: proposalRequests.ok ? proposalRequests.value : [],
          ...(requests.ok ? {} : { requestsError: requests.message }),
          ...(proposalRequests.ok ? {} : { proposalRequestsError: proposalRequests.message }),
        }
      : {
          viewer,
          parties: [],
          requests: requests.ok ? requests.value : [],
          proposalRequests: proposalRequests.ok ? proposalRequests.value : [],
          error: result.message,
          ...(requests.ok ? {} : { requestsError: requests.message }),
          ...(proposalRequests.ok ? {} : { proposalRequestsError: proposalRequests.message }),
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
    viewer,
  } = Route.useLoaderData()
  const [requests, setRequests] = useState(initialRequests)
  const [requestsError, setRequestsError] = useState(initialRequestsError)
  const [retryingRequests, setRetryingRequests] = useState(false)
  const [proposalRequests, setProposalRequests] = useState(initialProposalRequests)
  const [proposalRequestsError, setProposalRequestsError] = useState(initialProposalRequestsError)
  const [retryingProposalRequests, setRetryingProposalRequests] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    setHydrated(true)
    setRequests(initialRequests)
    setRequestsError(initialRequestsError)
    setProposalRequests(initialProposalRequests)
    setProposalRequestsError(initialProposalRequestsError)
  }, [initialProposalRequests, initialProposalRequestsError, initialRequests, initialRequestsError])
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
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header">
          <div>
            <p className="eyebrow">친구들과 함께</p>
            <h1 className="page-title">게임 약속</h1>
          </div>
          <Link className="button button-primary" to="/parties/new">
            모집 만들기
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
        {requests.length ? (
          <section aria-label="시간 입력 요청" className="stack-small">
            <h2 className="section-title">내 시간 입력 요청</h2>
            {requests.map((request) => (
              <Card className="party-card" key={request.roundId}>
                <p className="support-text">
                  기한{' '}
                  {new Intl.DateTimeFormat('ko-KR', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Seoul',
                  }).format(new Date(request.deadlineAt))}
                </p>
                <Link
                  className="button button-primary"
                  params={{ eventId: request.eventId }}
                  search={{ roundId: request.roundId }}
                  to="/parties/$eventId/availability"
                >
                  가능한 시간 입력
                </Link>
              </Card>
            ))}
          </section>
        ) : null}
        {proposalRequests.length ? <section aria-label="일정 동의 요청" className="stack-small"><h2 className="section-title">내 일정 동의 요청</h2>{proposalRequests.map((request) => <Card className="party-card" key={request.proposalId}><p className="support-text">응답 기한 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.deadlineAt))}</p><Link className="button button-primary" params={{ eventId: request.eventId, proposalId: request.proposalId }} to="/parties/$eventId/proposals/$proposalId">일정 동의</Link></Card>)}</section> : null}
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
          <section aria-label="열린 모집" className="party-list">
            {parties.map((party) => (
              <PartyCard key={party.id} party={party} />
            ))}
          </section>
        ) : null}
      </main>
    </AppShell>
  )
}
