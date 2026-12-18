import { Icon } from '../../components/ui/icon'
import { DiscordLoginButton, PartyEntryNotice } from '../../components/discord-login-button'
import { DmNudge, rememberCreatedOffer, takeCreatedOffer } from '../../components/parties/dm-nudge'
import { Link, createFileRoute, isNotFound, isRedirect, notFound, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { durationLabel } from '../../modules/events/availability-duration'
import { ConfirmAction, CopyPartyLink, PartyStatusPair, gameName, periodLabel, type Party } from '../../components/parties/party-ui'
import { ParticipantStack } from '../../components/parties/party-roster'
import { PartyNextActions } from '../../components/parties/party-next-actions'
import { PartyProgress } from '../../components/parties/party-progress'
import { GameCover } from '../../components/games/game-picker'
import { GamePrice, GameStoreLink } from '../../components/games/steam-price'
import { HostTransferControls, type PendingHostTransfer } from '../../components/parties/host-transfer'
import { SetPeriodDialog } from '../../components/parties/set-period-dialog'
import { kstPeriodDefaults } from '../../components/parties/party-date'
import { DiscordEventPublication } from '../../components/parties/discord-event-publication'
import { RecruitmentInvites, type RecruitmentInvites as RecruitmentInvitesData } from '../../components/parties/recruitment-invites'
import { scheduleDateTimeLabel, ScheduleTimeFacts } from '../../components/scheduling/proposal-ui'
import { RescheduleDialog } from '../../components/scheduling/reschedule-dialog'
import { Badge } from '../../components/ui/badge'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { AppShell, type Viewer } from '../../components/layout/app-shell'
import { acceptRecruitmentFinalTime, cancelRecruitmentEvent, closeRecruitmentEvent, createFollowUp, getRecruitmentEvent, joinRecruitmentEvent, leaveRecruitmentEvent, listRecruitmentInvites, reopenRecruitmentEvent } from '../../server/events.functions'
import { getPartyShare, getViewer } from '../../server/identity.functions'
import { LoginCard } from '../../components/login-card'
import { shareMetadata } from '../../lib/share-metadata'
import shareImage from '../../assets/brand/invitation-share.png?url&no-inline'
import { requestHostTransfer } from '../../server/transfers.functions'
import { getEventPublication } from '../../server/discord-events.functions'
import type { EventPublication } from '../../modules/discord-events/types.js'

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
type ActionKind = 'follow-up' | 'accept-final' | 'cancel' | 'close' | 'join' | 'leave' | 'reopen' | 'reschedule' | 'host-transfer'
type DetailParty = Party & {
  readonly previousEventId: string | null
  readonly nextEventId: string | null
  readonly currentProposalId?: string | null
  readonly participants: readonly {
    readonly id: string
    readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }
    readonly isHost: boolean
  }[]
  readonly pendingHostTransfer: PendingHostTransfer | null
}

type PartyDetailData = {
  readonly share?: Awaited<ReturnType<typeof getPartyShare>>
  readonly viewer?: Viewer
  readonly defaults: ReturnType<typeof kstPeriodDefaults>
  readonly party?: DetailParty
  readonly error?: string
  readonly publication?: EventPublication
  readonly publicationError?: string
  readonly invites?: RecruitmentInvitesData
  readonly invitesError?: string
}

export const Route = createFileRoute('/parties/$eventId')({
  loader: async ({ params }): Promise<PartyDetailData> => {
    const defaults = kstPeriodDefaults(new Date())
    let viewer: Viewer | null = null
    try {
      if (!uuidPattern.test(params.eventId)) throw notFound()
      const [member, share] = await Promise.all([getViewer(), getPartyShare({ data: params.eventId }).catch(() => undefined)])
      viewer = member
      if (!viewer) {
        if (share) return { defaults, share }
        throw redirect({ to: '/login', search: { returnTo: `/parties/${params.eventId}` } })
      }
      const result = await getRecruitmentEvent({ data: { eventId: params.eventId } })
      if (!result.ok) return { viewer, defaults, error: result.message }
      if (!result.value) throw notFound()
      const publication = await getEventPublication({ data: { eventId: params.eventId } })
      const invites = result.value.host.id === viewer.id
        ? await listRecruitmentInvites({ data: { eventId: params.eventId } })
        : undefined
      return {
        viewer,
        share,
        defaults,
        party: result.value,
        ...(publication.ok ? { publication: publication.value } : { publicationError: publication.message }),
        ...(invites?.ok ? { invites: invites.value } : invites ? { invitesError: invites.message } : {}),
      }
    } catch (error) {
      if (isRedirect(error) || isNotFound(error)) throw error
      return { viewer: viewer ?? undefined, defaults, error: '요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.' }
    }
  },
  headers: () => ({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' }),
  head: ({ loaderData, params }) => {
    const share = loaderData?.share
    if (!share) return {}
    return shareMetadata({
      title: share.title, content: share.content, alt: share.alt,
      image: new URL(share.imagePath ?? shareImage, share.origin).href,
      url: new URL('/parties/' + params.eventId, share.origin).href,
    })
  },
  component: PartyDetail,
  notFoundComponent: MissingParty,
})

function PartyDetail() {
  const { defaults, error, invites, invitesError, party, publication, publicationError, viewer, share } = Route.useLoaderData()
  const { eventId } = Route.useParams()
  if (!viewer && share) return <LoginCard discordConfigured={share.discordConfigured} signedIn={false} search={{ returnTo: '/parties/' + eventId }} />
  if (error || !party || !viewer) return <AppShell viewer={viewer}><main className="page stack party-detail-page"><Card className="state-panel state-panel-error"><h1 className="page-title">모집을 불러오지 못했습니다</h1><p className="support-text">{error ?? '모집을 찾을 수 없습니다.'}</p><a className="button button-secondary" href={`/parties/${eventId}`}>다시 시도</a><PartyListLink /></Card></main></AppShell>
  return <PartyDetailBody key={viewer.id + party.id} defaults={defaults} invites={invites} invitesError={invitesError} party={party} publication={publication} publicationError={publicationError} viewer={viewer} />
}

function PartyDetailBody({ defaults, invites, invitesError, party, publication, publicationError, viewer }: { readonly defaults: ReturnType<typeof kstPeriodDefaults>; readonly invites?: RecruitmentInvitesData; readonly invitesError?: string; readonly party: DetailParty; readonly publication?: EventPublication; readonly publicationError?: string; readonly viewer: Viewer }) {
  const router = useRouter()
  const version = Route.useLoaderData().share?.version
  const command = useRef<Partial<Record<ActionKind, string>>>({})
  const [hydrated, setHydrated] = useState(false)
  const [message, setMessage] = useState<string>()
  const [offer, setOffer] = useState<'created' | 'joined'>()
  useEffect(() => { if (takeCreatedOffer(viewer.id, party.id)) setOffer('created') }, [viewer.id, party.id])
  const [pending, setPending] = useState<ActionKind>()
  useEffect(() => setHydrated(true), [])
  const id = (kind: ActionKind) => command.current[kind] ??= crypto.randomUUID()
  const busy = !hydrated || Boolean(pending)
  const schedule = party.finalSchedule
  const scheduleText = schedule ? `시작 ${scheduleDateTimeLabel(schedule.startsAt)} · 종료 ${scheduleDateTimeLabel(schedule.endsAt)} · ${durationLabel(party.durationMinutes)}` : undefined
  const canUseProposalPage = party.joined && Boolean(party.currentProposalId)
  const hasScheduleTask = party.nextActions?.some(action => action.kind !== 'transfer')
  const participationId = party.participants.find(participant => participant.member.id === viewer.id)?.id
  const hostTransferCandidates = party.host.id === viewer.id
    ? party.participants.filter((participant) => participant.member.id !== viewer.id).map((participant) => ({
      participationId: participant.id,
      memberId: participant.member.id,
      displayName: participant.member.displayName,
      profileImageUrl: participant.member.profileImageUrl,
    }))
    : []

  async function perform(kind: 'cancel' | 'close' | 'join' | 'leave' | 'reopen'): Promise<boolean> {
    setPending(kind); setMessage(undefined)
    const data = { commandId: id(kind), eventId: party.id }
    try {
      const response = kind === 'join' ? await joinRecruitmentEvent({ data }) : kind === 'leave' ? await leaveRecruitmentEvent({ data: { ...data, expectedParticipationId: participationId } }) : kind === 'close' ? await closeRecruitmentEvent({ data }) : kind === 'reopen' ? await reopenRecruitmentEvent({ data }) : await cancelRecruitmentEvent({ data })
      if (!response.ok) { setMessage(response.message); return false }
      await router.invalidate({ sync: true })
      if (kind === 'join' && response.value.dmNudge) setOffer('joined')
      delete command.current[kind]
      return true
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.'); return false } finally { setPending(undefined) }
  }
  async function followUp(): Promise<boolean> {
    setPending('follow-up'); setMessage(undefined)
    try {
      const response = await createFollowUp({ data: { commandId: id('follow-up'), eventId: party.id } })
      if (!response.ok) { setMessage(response.message); return false }
      await router.invalidate({ sync: true })
      if (response.value.dmNudge) rememberCreatedOffer(viewer.id, response.value.eventId)
      await router.navigate({ to: '/parties/$eventId', params: { eventId: response.value.eventId } })
      return true
    } catch { setMessage('다음 약속을 열지 못했습니다. 같은 버튼으로 다시 시도하십시오.'); return false }
    finally { setPending(undefined) }
  }
  async function acceptFinal(): Promise<boolean> {
    if (!schedule) return false
    setPending('accept-final'); setMessage(undefined)
    try {
      const response = await acceptRecruitmentFinalTime({ data: { commandId: id('accept-final'), eventId: party.id, proposalId: schedule.proposalId } })
      if (!response.ok) { setMessage(response.message); return false }
      await router.invalidate({ sync: true })
      if (response.value.dmNudge) setOffer('joined')
      return true
    } catch { setMessage('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.'); return false } finally { setPending(undefined) }
  }
  async function requestTransfer(targetParticipationId: string, commandId: string): Promise<true | string> {
    setPending('host-transfer'); setMessage(undefined)
    try {
      const response = await requestHostTransfer({ data: { commandId, eventId: party.id, targetParticipationId } })
      if (!response.ok) { setMessage(response.message); return response.message }
      window.location.reload(); return true
    } catch { const error = '네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.'; setMessage(error); return error } finally { setPending(undefined) }
  }

  return (
    <AppShell viewer={viewer}>
      <main className="page stack party-detail-page">
        {offer ? <DmNudge memberId={viewer.id} created={offer === 'created'} /> : null}
        <Card className="party-detail stack">
          <div className="party-detail-intro">
            <header className="party-detail-header">
              <div className="party-detail-art"><GameCover game={party.game} /></div>
              <div className="party-detail-heading">
                <div className="game-title-row"><h1 className="page-title">{gameName(party.game)}</h1><GameStoreLink officialUrl={party.game.officialUrl} appId={party.game.appId} name={gameName(party.game)} /></div>
                <div className="party-detail-meta">
                  <PartyStatusPair party={party} />
                  {party.game.appId > 0 && <GamePrice price={party.game.price} />}
                </div>
                <CopyPartyLink disabled={!hydrated} eventId={party.id} version={version} />
              </div>
            </header>
            <PartyProgress party={party} />
          </div>
          <PartyNextActions eventId={party.id} actions={party.nextActions} defaults={defaults} disabled={busy} />
          <dl className="party-detail-facts">
            <div><dt>플레이 기간</dt><dd>{periodLabel(party)}</dd></div>
            <div><dt>플레이 시간</dt><dd>{durationLabel(party.durationMinutes)}</dd></div>
            <div><dt>참여 인원</dt><dd>{party.participantCount}/{party.capacity}명 · 최소 {party.minimum}명</dd></div>
            {party.description ? <div className="detail-description"><dt>모집 설명</dt><dd>{party.description}</dd></div> : null}
          </dl>
          {party.previousEventId || party.nextEventId ? <nav aria-label="이어지는 약속" className="dialog-actions">
            {party.previousEventId ? <Link className="button button-ghost" to="/parties/$eventId" params={{ eventId: party.previousEventId }}>이전 약속 보기</Link> : null}
            {party.nextEventId ? <Link className="button button-secondary" to="/parties/$eventId" params={{ eventId: party.nextEventId }}>다음 약속 보기</Link> : null}
          </nav> : null}
          {!hasScheduleTask && <ScheduleStatus party={party} schedule={schedule} scheduleText={scheduleText} canUseProposalPage={canUseProposalPage} />}
          {party.phase === 'final' && publication ? <DiscordEventPublication publication={publication} onRefresh={() => window.location.reload()} pending={!hydrated} /> : null}
          {party.phase === 'final' && publicationError ? <Card aria-labelledby="discord-event-publication-error" className="state-panel state-panel-error"><h2 className="section-title" id="discord-event-publication-error">Discord 예약 이벤트 상태를 불러오지 못했습니다</h2><p className="support-text">{publicationError}</p><Button disabled={!hydrated} onClick={() => window.location.reload()} variant="secondary">다시 시도</Button></Card> : null}
          {party.phase === 'cancelled' ? <p className="state-panel state-panel-error">이 모집은 전체 취소되었습니다. 새 참가나 시간 입력은 할 수 없습니다.</p> : null}
          {message ? <p className="field-error" role="alert">{message} {message.includes('Discord 알림 수신') ? <Link to="/settings" search={{ party: party.id }}>Discord 수신 설정 열기</Link> : null} <a href={`/parties/${party.id}`}>최신 상태 새로고침</a></p> : null}
          <section className="stack-small">
            <h2 className="section-title">참가자</h2>
            <ParticipantStack detail participants={party.participants} />
          </section>
          {party.host.id === viewer.id && invites && (party.recruitmentStatus === 'open' || invites.invitations.length > 0) ? <RecruitmentInvites openForInvites={party.recruitmentStatus === 'open'} disabled={busy} eventId={party.id} invites={invites} /> : null}
          {party.host.id === viewer.id && invitesError ? <section className="state-panel state-panel-error" aria-labelledby="recruitment-invite-error"><h2 className="section-title" id="recruitment-invite-error">친구 초대를 불러오지 못했습니다</h2><p className="support-text">{invitesError}</p><Button disabled={!hydrated} onClick={() => window.location.reload()} variant="secondary">다시 시도</Button></section> : null}
          <section aria-label="모집 행동" className="party-actions">
            {!hasScheduleTask && party.phase === 'availability' && party.joined && party.currentRoundId ? <Link className="button button-secondary" params={{ eventId: party.id }} search={{ roundId: party.currentRoundId }} to="/parties/$eventId/availability">내 시간표 보기</Link> : null}
            {party.canJoin ? <Button disabled={busy} onClick={() => void perform('join')}>{pending === 'join' ? '참가 처리 중' : '참가하기'}</Button> : null}
            {party.canAcceptFinalTime && schedule ? <ConfirmAction action={acceptFinal} description={`${scheduleText}에 참가하고 일정 동의를 기록합니다. 현재 참여 인원은 ${party.participantCount}/${party.capacity}명입니다. 이미 확정한 시간은 바뀌지 않습니다.`} disabled={busy} error={message} title="이 시간에 동의하고 참가">이 시간에 동의하고 참가</ConfirmAction> : null}
            {party.canLeave && participationId ? <ConfirmAction key={participationId} action={() => perform('leave')} description="참가를 취소하면 방장에게 알려 드리고 이후 시간 입력 요청을 받지 않습니다." disabled={busy} error={message} title="참가 취소">참가 취소</ConfirmAction> : null}
            {party.canClose ? <ConfirmAction action={() => perform('close')} description={party.phase === 'final' ? '추가 모집만 마감합니다. 이미 확정한 시간과 기존 참가자의 동의는 그대로 유지됩니다.' : party.period.kind === 'undecided' ? '모집만 마감합니다. 기간을 정할 때까지 시간 입력 요청은 보내지 않습니다.' : '현재 참가자 전원에게 가능한 시간 입력을 요청합니다. 최소 희망 인원보다 적어도 마감할 수 있습니다.'} disabled={busy} error={message} title="모집 마감">모집 마감</ConfirmAction> : null}
            {party.canReopen ? <ConfirmAction action={() => perform('reopen')} description={party.phase === 'final' ? `${scheduleText}은 유지됩니다. 새 참가자만 이 시간에 동의하고 참가합니다.` : party.period.kind === 'undecided' ? '빈자리를 모집합니다. 다시 마감해도 방장이 기간을 정할 때까지 시간 입력 요청은 보내지 않습니다.' : '모집을 다시 열고 이전 시간 요청을 닫습니다. 모집이 마감되면 전원이 가능한 시간을 다시 제출해야 합니다. 기존 입력은 초안으로 남습니다.'} disabled={busy} error={message} title="빈자리 모집 열기">빈자리 모집 열기</ConfirmAction> : null}
            {party.phase === 'final' && schedule && party.host.id === viewer.id && !party.nextEventId ? <ConfirmAction
              title="같은 멤버로 다음 약속 만들기" disabled={busy} error={message} action={followUp}
              description="같은 게임과 플레이 시간으로 새 약속을 만듭니다. 현재 참가 중인 활성 멤버는 모두 참가한 상태로 시작하고, 이번에 쉬는 사람은 새 약속에서 불참할 수 있습니다. 다음 화면에서 기간을 정하면 시간 조율을 시작합니다."
            >같은 멤버로 다음 약속 만들기</ConfirmAction> : null}
            {party.host.id === viewer.id && party.recruitmentStatus === 'open' && party.phase === 'uncoordinated' && <Link className="button button-secondary" to="/parties/$eventId/edit" params={{ eventId: party.id }}><Icon name="edit" size={16} />모집 수정</Link>}
            {party.canSetPeriod && !hasScheduleTask ? <SetPeriodDialog closed={party.recruitmentStatus === 'closed'} defaults={defaults} disabled={busy} eventId={party.id} /> : null}
            {party.phase === 'final' && schedule && party.host.id === viewer.id && party.period.kind !== 'undecided' ? <RescheduleDialog disabled={busy} durationMinutes={party.durationMinutes} eventId={party.id} finalSchedule={schedule} onPendingChange={(isPending) => setPending(isPending ? 'reschedule' : undefined)} period={party.period} /> : null}
            {party.host.id === viewer.id && party.phase !== 'cancelled' && hostTransferCandidates.length > 0 ? <HostTransferControls candidates={hostTransferCandidates} disabled={busy} onRequest={requestTransfer} pendingTransfer={party.pendingHostTransfer} /> : null}
            {party.canCancel ? <ConfirmAction action={() => perform('cancel')} hint={hostTransferCandidates.length ? undefined : '방장을 넘길 참가자가 없습니다.'} description="현재 참가자 모두에게 전체 취소 안내를 보냅니다. 전체 취소 후에는 다시 모집을 열 수 없습니다." disabled={busy} error={message} title="전체 취소">전체 취소</ConfirmAction> : null}
            {!party.canJoin && !party.canAcceptFinalTime && !party.canLeave && !party.canClose && !party.canReopen && !party.canSetPeriod && !(party.phase === 'final' && schedule && party.host.id === viewer.id) && !party.canCancel && !(party.phase === 'availability' && party.joined) ? <p className="support-text">{party.invitationRequired && party.recruitmentStatus === 'open' ? '방장이 초대한 회원만 참가할 수 있습니다.' : '지금 할 수 있는 모집 작업이 없습니다. 최신 상태를 확인하십시오.'}</p> : null}
          </section>
        </Card>
        <PartyListLink />
      </main>
    </AppShell>
  )
}

function ScheduleStatus({ party, schedule, scheduleText, canUseProposalPage }: { readonly party: DetailParty; readonly schedule: Party['finalSchedule']; readonly scheduleText: string | undefined; readonly canUseProposalPage: boolean }) {
  if (party.period.kind === 'undecided' && party.recruitmentStatus === 'closed' && party.phase === 'uncoordinated') return <p className="state-panel state-panel-loading">모집이 마감되었습니다. 방장이 시간 입력 기간을 정하면 조율을 시작합니다.</p>
  if (party.phase === 'availability') return <p className="state-panel state-panel-loading">모집이 마감되었습니다. 현재 일정은 시간 조율 중입니다.</p>
  if (party.phase === 'proposed' && party.currentProposalId) return <section className="state-panel state-panel-loading"><p>참가자들의 일정 동의를 기다리고 있습니다.</p>{canUseProposalPage ? <Link className="button button-primary" params={{ eventId: party.id, proposalId: party.currentProposalId }} to="/parties/$eventId/proposals/$proposalId">일정 동의 보기</Link> : <p className="support-text">현재 참가자들이 제안된 시간을 확인하고 있습니다.</p>}</section>
  if (party.phase === 'final' && scheduleText && schedule) return <section className="state-panel state-panel-loading"><p>시간이 정해졌습니다.</p><dl className="proposal-summary"><ScheduleTimeFacts durationMinutes={party.durationMinutes} endsAt={schedule.endsAt} startsAt={schedule.startsAt} /></dl>{canUseProposalPage && party.currentProposalId ? <Link className="button button-secondary" params={{ eventId: party.id, proposalId: party.currentProposalId }} to="/parties/$eventId/proposals/$proposalId">확정 일정 보기</Link> : null}</section>
  return null
}

function PartyListLink() {
  return <Link className="button button-secondary party-list-return" to="/parties"><Icon name="arrow-left" size={18} />모집 목록으로</Link>
}

function MissingParty() {
  const { eventId } = Route.useParams()
  return <main className="page stack party-detail-page"><Card className="state-panel">
    <Badge tone="warning">모집을 찾을 수 없음</Badge>
    <h1 className="page-title">이 모집은 없거나 볼 수 없습니다</h1>
    <p className="support-text">링크가 오래되었거나 권한이 바뀌었을 수 있습니다.</p>
    {uuidPattern.test(eventId) && <>
      <p>다른 서버의 모집이라면 해당 Discord 서버에 가입한 계정으로 계속해 주세요.</p>
      <PartyEntryNotice />
      <DiscordLoginButton partyEntry returnTo={'/parties/' + eventId} />
    </>}
    <PartyListLink />
  </Card></main>
}
