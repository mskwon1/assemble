import { Avatar } from '../components/ui/avatar'
import { Link, createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppShell } from '../components/layout/app-shell'
import { PartyCard } from '../components/parties/party-ui'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Icon } from '../components/ui/icon'
import { PartyNextActions } from '../components/parties/party-next-actions'
import { kstPeriodDefaults } from '../components/parties/party-date'
import { listMyRecruitmentEvents, listRecruitmentEvents } from '../server/events.functions'
import { getViewer } from '../server/identity.functions'
import { getDiscordReadiness } from '../server/discord.functions'
import { listAvailabilityRequests } from '../server/availability.functions'
import { listProposalRequests } from '../server/proposals.functions'
import { listHostTransferRequests } from '../server/transfers.functions'

import { playPeriodLabel } from '../modules/events/play-period-label'

const inputDeadlineFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
})

const previewLimit = 3

function sectionFailure() {
  return { ok: false as const, message: '연결을 확인한 뒤 다시 시도해 주십시오.' }
}

export const Route = createFileRoute('/')({
  loader: async () => {
    const viewer = await getViewer()
    if (!viewer) throw redirect({ to: '/login', search: { returnTo: '/' } })
    const [open, mine, availability, proposals, transfers, dm] = await Promise.all([
      listRecruitmentEvents().catch(sectionFailure),
      listMyRecruitmentEvents().catch(sectionFailure),
      listAvailabilityRequests().catch(sectionFailure),
      listProposalRequests().catch(sectionFailure),
      listHostTransferRequests().catch(sectionFailure),
      getDiscordReadiness().catch(() => undefined),
    ])
    const now = new Date()
    const myParties = mine.ok ? mine.value
      .filter(party => party.phase !== 'cancelled' && (!party.finalSchedule || Date.parse(party.finalSchedule.endsAt) > now.getTime()))
      .sort((a, b) => {
        if (a.finalSchedule && b.finalSchedule) return a.finalSchedule.startsAt.localeCompare(b.finalSchedule.startsAt)
        return Number(Boolean(b.finalSchedule)) - Number(Boolean(a.finalSchedule))
      }) : []
    return {
      showDmNudge: dm?.status === 'awaiting-consent',
      viewer, myParties, defaults: kstPeriodDefaults(now), myError: mine.ok ? undefined : mine.message,
      openParties: open.ok ? open.value.filter(party => !mine.ok || !party.joined).slice(0, previewLimit) : [],
      anyOpen: open.ok && open.value.length > 0, error: open.ok ? undefined : open.message,
      requests: availability.ok ? availability.value : [], requestsError: availability.ok ? undefined : availability.message,
      proposalRequests: proposals.ok ? proposals.value : [], proposalRequestsError: proposals.ok ? undefined : proposals.message,
      hostTransferRequests: transfers.ok ? transfers.value : [], hostTransferRequestsError: transfers.ok ? undefined : transfers.message,
    }
  },
  component: Home,
})

function Home() {
  const {
    error,
    openParties, anyOpen, myParties, myError, defaults, showDmNudge,
    requests: initialRequests,
    requestsError: initialRequestsError,
    proposalRequests: initialProposalRequests,
    proposalRequestsError: initialProposalRequestsError,
    hostTransferRequests: initialHostTransferRequests,
    hostTransferRequestsError: initialHostTransferRequestsError,
    viewer,
  } = Route.useLoaderData()
  const workspaceName = viewer.workspaces.find(server => server.id === viewer.workspaceId)?.name ?? 'Discord 서버'
  const router = useRouter()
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
      setRequestsError('시간 입력 요청을 다시 불러오지 못했습니다.')
    } finally {
      setRetryingRequests(false)
    }
  }
  const retryProposalRequests = async () => {
    setRetryingProposalRequests(true)
    try { const result = await listProposalRequests(); if (result.ok) { setProposalRequests(result.value); setProposalRequestsError(undefined) } else setProposalRequestsError(result.message) } catch { setProposalRequestsError('일정 동의 요청을 다시 불러오지 못했습니다.') } finally { setRetryingProposalRequests(false) }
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
      setHostTransferRequestsError('방장 요청을 다시 불러오지 못했습니다.')
    } finally {
      setRetryingHostTransferRequests(false)
    }
  }
  const requestedIds = new Set([...requests, ...proposalRequests, ...hostTransferRequests].map(request => request.eventId))
  const upcoming = myParties.filter(party => !requestedIds.has(party.id)).slice(0, previewLimit)
  return (
    <AppShell viewer={viewer}>
      <main className="page stack">
        <header className="app-header home-hero">
          <div className="home-hero-copy">
            <h1 className="page-title">어셈블</h1>
            <div className="party-host" aria-label="현재 서버"><Avatar name={workspaceName} src={viewer.workspaceIconUrl ?? undefined} initialCount={1} /><span>{workspaceName}</span></div>
            <Link className="guide-link" to="/guide">이용 가이드</Link>
          </div>
          <Link className="button button-primary home-create-action" to="/parties/new">
            <Icon name="plus" size={19} /> 모집 만들기
          </Link>
        </header>
        {requestsError ? (
          <section aria-label="시간 입력 요청" className="stack-small">
            <Card className="state-panel state-panel-error">
              <h2 className="section-title">
                시간 입력 요청을 불러오지 못했습니다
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
        {proposalRequestsError ? <section aria-label="일정 동의 요청" className="stack-small"><Card className="state-panel state-panel-error"><h2 className="section-title">일정 동의 요청을 불러오지 못했습니다</h2><p className="support-text">{proposalRequestsError}</p><Button disabled={!hydrated || retryingProposalRequests} onClick={retryProposalRequests} variant="secondary">{retryingProposalRequests ? '다시 불러오는 중' : '다시 시도'}</Button></Card></section> : null}
        {hostTransferRequestsError ? <section aria-label="방장 요청" className="stack-small"><Card className="state-panel state-panel-error"><h2 className="section-title">방장 요청을 불러오지 못했습니다</h2><p className="support-text">{hostTransferRequestsError}</p><Button disabled={!hydrated || retryingHostTransferRequests} onClick={retryHostTransferRequests} variant="secondary">{retryingHostTransferRequests ? '다시 불러오는 중' : '다시 시도'}</Button></Card></section> : null}
        {requests.length ? (
          <section aria-label="시간 입력 요청" className="request-list stack-small">
            <div className="home-section-header">
              <div className="home-section-copy"><p className="eyebrow">응답이 필요합니다</p><h2 className="section-title">내 시간 입력 요청</h2></div>
            </div>
            {requests.map((request) => {
              const titleId = `request-title-${request.roundId}`
              const contextId = `request-context-${request.roundId}`
              const actionId = `request-action-${request.roundId}`
              return (
                <Card aria-labelledby={titleId} className="request-card" key={request.roundId}>
                  <span className="request-card-icon"><Icon name="calendar" size={24} /></span>
                  <div className="request-card-copy">
                    <h3 className="request-game-title" id={titleId}>
                      <Link className="card-detail-link" params={{ eventId: request.eventId }} to="/parties/$eventId">
                        {request.gameName ?? '이름 없는 게임'}
                      </Link>
                      {request.showReference && <small> #{request.eventId.slice(0, 8)}</small>}
                    </h3>
                    <p className="request-context support-text" id={contextId}>
                      <span>플레이 기간 {playPeriodLabel(request.period)}</span>
                      <span>방장 {request.hostName}</span>
                    </p>
                    <p className="support-text request-card-deadline">
                      입력 마감 <time dateTime={request.deadlineAt}>{inputDeadlineFormat.format(new Date(request.deadlineAt))}</time>
                    </p>
                  </div>
                  <Link
                    aria-describedby={contextId}
                    aria-labelledby={`${actionId} ${titleId}`}
                    className="button button-primary request-card-action"
                    params={{ eventId: request.eventId }}
                    search={{ roundId: request.roundId }}
                    to="/parties/$eventId/availability"
                  >
                    <span id={actionId}>가능한 시간 입력</span> <Icon name="arrow-right" size={18} />
                  </Link>
                </Card>
              )
            })}
          </section>
        ) : null}
        {proposalRequests.length ? <section aria-label="일정 동의 요청" className="request-list stack-small"><div className="home-section-header"><div className="home-section-copy"><p className="eyebrow">확인 대기 중</p><h2 className="section-title">내 일정 동의 요청</h2></div></div>{proposalRequests.map((request) => <Card className="request-card" key={request.proposalId}><span className="request-card-icon"><Icon name="clock" size={24} /></span><div className="request-card-copy"><strong>{myParties.find(party => party.id === request.eventId)?.game.name ?? '제안된 시간을 확인하십시오'}</strong><p className="support-text request-card-deadline">응답 기한 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.deadlineAt))}</p></div><Link className="button button-primary request-card-action" params={{ eventId: request.eventId, proposalId: request.proposalId }} to="/parties/$eventId/proposals/$proposalId">일정 동의 <Icon name="arrow-right" size={18} /></Link></Card>)}</section> : null}
        {hostTransferRequests.length ? <section aria-label="방장 요청" className="stack-small"><h2 className="section-title">내 방장 요청</h2>{hostTransferRequests.map((request) => <Card className="party-card" key={request.transferId}><div className="stack-small"><h3 className="section-title">{request.gameName ?? '게임 약속'}</h3><p className="support-text">{request.fromDisplayName}님이 방장을 맡아 달라고 요청했습니다.</p><p className="support-text">요청 {new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(request.createdAt))}</p></div><Link className="button button-primary" params={{ eventId: request.eventId, transferId: request.transferId }} to="/parties/$eventId/transfers/$transferId">방장 요청 보기</Link></Card>)}</section> : null}
        {showDmNudge && <Card className="request-card" aria-labelledby="home-dm-nudge">
          <span className="request-card-icon"><Icon name="invite" size={24} /></span>
          <div className="request-card-copy">
            <h2 className="section-title" id="home-dm-nudge">Discord로 알림 받기</h2>
            <p className="support-text">이 서버의 모집 초대와 일정 알림을 DM으로 받을 수 있습니다.</p>
          </div>
          <Link className="button button-secondary request-card-action" to="/settings" hash="discord-delivery-title">
            DM 수신 설정 <Icon name="arrow-right" size={18} />
          </Link>
        </Card>}
        <section aria-label="내 약속" className="stack-small">
          <div className="home-section-header">
            <h2 className="section-title">내 약속</h2>
            <Link className="guide-link" to="/me/parties">내 약속 전체 보기</Link>
          </div>
          {myError ? <Card className="state-panel state-panel-error"><h3 className="section-title">내 약속을 불러오지 못했습니다</h3>
            <p className="support-text">{myError}</p><Button variant="secondary" onClick={() => void router.invalidate()}>다시 시도</Button>
          </Card> : upcoming.length ? <div className="party-list">{upcoming.map(party =>
            <PartyCard key={party.id} party={party}>
              <PartyNextActions eventId={party.id} actions={party.nextActions} defaults={defaults} disabled={!hydrated} />
            </PartyCard>)}</div> : <Card className="state-panel"><p>미리 볼 약속이 없습니다.</p></Card>}
        </section>
        <section aria-label="열린 모집" className="stack-small">
          <div className="home-section-header">
            <h2 className="section-title">열린 모집</h2>
            <Link className="guide-link" to="/parties">모집 전체 보기</Link>
          </div>
          {error ? <Card className="state-panel state-panel-error"><h3 className="section-title">모집을 불러오지 못했습니다</h3>
            <p className="support-text">{error}</p><Button variant="secondary" onClick={() => void router.invalidate()}>다시 시도</Button>
          </Card> : openParties.length ? <div className="party-list">{openParties.map(party =>
            <PartyCard key={party.id} party={party} />)}</div> : <Card className="state-panel">
            <h3 className="section-title">{anyOpen ? '현재 열린 모집에 모두 참가하고 있습니다' : '열린 모집이 없습니다'}</h3>
          </Card>}
        </section>
      </main>
    </AppShell>
  )
}
