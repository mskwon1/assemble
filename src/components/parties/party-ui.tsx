import { Link } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { GameCover, type GameChoice } from '../games/game-picker'
import { SteamPriceLink } from '../games/steam-price'
import type { SteamPrice } from '../../modules/games/store-price'
import { Avatar } from '../ui/avatar'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

import { recruitmentModeLabel, type RecruitmentMode } from '../../modules/events/recruitment-mode'

export type Party = {
  readonly recruitmentMode: RecruitmentMode
  readonly invitationRequired: boolean
  readonly id: string
  readonly game: GameChoice & { readonly price?: SteamPrice | null }
  readonly host: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }
  readonly period: { readonly kind: 'undecided' } | { readonly kind: 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }
  readonly description: string | null
  readonly minimum: number
  readonly capacity: number
  readonly durationMinutes: number
  readonly recruitmentStatus: 'open' | 'closed'
  readonly phase: 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'
  readonly participantCount: number
  readonly joined: boolean
  readonly canJoin: boolean
  readonly canLeave: boolean
  readonly canClose: boolean
  readonly canCancel: boolean
  readonly canSetPeriod?: boolean
  readonly canReopen?: boolean
  readonly canAcceptFinalTime?: boolean
  readonly finalSchedule?: { readonly proposalId: string; readonly startsAt: string; readonly endsAt: string } | null
  readonly currentRoundId: string | null
  readonly cancelledAt: string | null
}

const korea = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })

export function gameName(game: GameChoice): string { return game.name ?? '이름 없는 게임' }
export function periodLabel(party: Party): string {
  if (party.period.kind === 'undecided') return '일정 미정'
  const startsAt = new Date(party.period.startsAt)
  const endsAt = new Date(party.period.endsAt)
  if (party.period.kind === 'month') return `${startsAt.toLocaleString('ko-KR', { year: 'numeric', month: 'long', timeZone: 'Asia/Seoul' })}`
  const end = new Date(endsAt.getTime() - 1)
  return `${korea.format(startsAt)}–${korea.format(end)}`
}
export function durationLabel(minutes: number): string { return minutes % 60 === 0 ? `${minutes / 60}시간` : `${Math.floor(minutes / 60)}시간 ${minutes % 60}분` }
export function scheduleLabel(phase: Party['phase']): string {
  if (phase === 'availability') return '시간 입력 중'
  if (phase === 'proposed') return '일정 동의 중'
  if (phase === 'final') return '일정 확정'
  if (phase === 'cancelled') return '전체 취소'
  return '조율 전'
}
export function recruitmentLabel(party: Pick<Party, 'phase' | 'recruitmentStatus'>): string {
  if (party.recruitmentStatus === 'closed') return '모집 마감'
  return party.phase === 'final' ? '추가 모집' : '모집 중'
}

export function PartyStatusPair({ party }: { readonly party: Party }) {
  const tone = party.phase === 'cancelled' ? 'error' : party.phase === 'availability' || party.phase === 'proposed' ? 'warning' : 'success'
  const schedule = party.period.kind === 'undecided' && party.recruitmentStatus === 'closed' && party.phase === 'uncoordinated' ? '기간 지정 대기' : scheduleLabel(party.phase)
  return <span className="party-status-pair"><Badge>{recruitmentModeLabel(party.recruitmentMode)}</Badge><Badge tone={tone}>{recruitmentLabel(party)}</Badge><Badge tone={tone}>{schedule}</Badge></span>
}

export function PartyCard({ party }: { readonly party: Party }) {
  return (
    <Card className="party-card">
      <div className="party-card-top">
        <div className="party-card-media"><GameCover game={party.game} /></div>
        <div className="party-card-main">
          <div className="party-card-heading">
            <h2 className="section-title"><Link to="/parties/$eventId" params={{ eventId: party.id }}>{gameName(party.game)}</Link></h2>
            <PartyStatusPair party={party} />
          </div>
          <SteamPriceLink appId={party.game.appId} price={party.game.price} />
          <div className="party-card-meta">
            <span className="party-card-meta-item"><Icon name="calendar" size={17} />{periodLabel(party)}</span>
            <span className="party-card-meta-item"><Icon name="clock" size={17} />{durationLabel(party.durationMinutes)} 플레이</span>
            <span className="party-card-meta-item"><Icon name="people" size={17} />{party.participantCount}/{party.capacity}명 참여 · 최소 {party.minimum}명</span>
          </div>
          {party.description ? <p className="party-card-description">{party.description}</p> : null}
        </div>
      </div>
      <footer className="party-card-footer">
        <div className="party-host party-card-host"><Avatar name={party.host.displayName} src={party.host.profileImageUrl ?? undefined} /><span>방장 {party.host.displayName}</span></div>
        <Link className="party-card-link" params={{ eventId: party.id }} to="/parties/$eventId">모집 보기 <Icon name="arrow-right" size={17} /></Link>
      </footer>
    </Card>
  )
}

export function ParticipantStack({ hostId, participants }: { readonly hostId: string; readonly participants: readonly { readonly id: string; readonly member: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }; readonly isHost: boolean }[] }) {
  return <ul aria-label="참가자 명단" className="participant-list">{participants.map((participant) => <li key={participant.id}><Avatar name={participant.member.displayName} src={participant.member.profileImageUrl ?? undefined} /><span>{participant.member.displayName}{participant.member.id === hostId || participant.isHost ? ' · 방장' : ''}</span></li>)}</ul>
}

export function ConfirmAction({
  action,
  children,
  description,
  disabled = false,
  error,
  title,
}: {
  readonly action: () => Promise<boolean | void>
  readonly children: ReactNode
  readonly description: string
  readonly disabled?: boolean
  readonly error?: string
  readonly title: string
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  async function confirm() {
    setPending(true)
    const completed = await action()
    setPending(false)
    if (completed !== false) setOpen(false)
  }
  return (
    <Dialog onOpenChange={setOpen} open={open}>
      <Button disabled={disabled} onClick={() => setOpen(true)} variant={title === '전체 취소' ? 'destructive' : 'secondary'}>{children}</Button>
      <DialogContent>
        <DialogTitle className="section-title">{title}</DialogTitle>
        <DialogDescription className="support-text">{description}</DialogDescription>
        {error ? <p className="field-error" role="alert">{error}</p> : null}
        <div className="dialog-actions">
          <DialogClose className="button button-secondary">돌아가기</DialogClose>
          <Button disabled={pending} onClick={confirm} variant={title === '전체 취소' ? 'destructive' : 'primary'}>{pending ? '처리 중' : title}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function CopyPartyLink({ disabled = false, eventId }: { readonly disabled?: boolean; readonly eventId: string }) {
  const [message, setMessage] = useState<string>()
  const path = `/parties/${eventId}`
  const [shareUrl, setShareUrl] = useState(path)
  useEffect(() => setShareUrl(new URL(path, window.location.origin).toString()), [path])
  async function copy() {
    try { await navigator.clipboard.writeText(shareUrl); setMessage('링크를 복사했어요.') } catch { setMessage('아래 링크를 선택해 직접 복사해 주세요.') }
  }
  return <div className="share-party"><Button disabled={disabled} onClick={copy} variant="secondary">링크 복사</Button>{message ? <p aria-live="polite" className="support-text">{message}</p> : null}<input aria-label="공유할 모집 링크" className="field-input" readOnly value={shareUrl} /></div>
}
