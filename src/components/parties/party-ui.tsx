import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { GameCover, type GameChoice } from '../games/game-picker'
import { GamePrice, GameStoreLink } from '../games/steam-price'
import type { SteamPrice } from '../../modules/games/store-price'
import { RosterPreview, type RosterMember } from './party-roster'
import type { PartyAction } from '../../modules/events/member-actions'
import { PartyProgress } from './party-progress'
export { scheduleLabel } from './party-progress'
import { Avatar } from '../ui/avatar'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Card } from '../ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

import { durationLabel } from '../../modules/events/availability-duration'
import { recruitmentModeLabel, type RecruitmentMode } from '../../modules/events/recruitment-mode'

export type Party = {
  readonly recruitmentMode: RecruitmentMode
  readonly invitationRequired: boolean
  readonly id: string
  readonly game: GameChoice & { readonly price?: SteamPrice | null }
  readonly host: { readonly id: string; readonly displayName: string; readonly profileImageUrl: string | null }
  readonly period: { readonly kind: 'undecided' } | { readonly kind: 'day' | 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }
  readonly description: string | null
  readonly minimum: number
  readonly capacity: number
  readonly durationMinutes: number
  readonly recruitmentStatus: 'open' | 'closed'
  readonly phase: 'uncoordinated' | 'availability' | 'proposed' | 'final' | 'cancelled'
  readonly nextActions?: readonly PartyAction[]
  readonly participantPreview?: readonly RosterMember[]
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
  if (party.period.kind === 'day') {
    const date = startsAt.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })
    const weekday = startsAt.toLocaleDateString('ko-KR', { weekday: 'short', timeZone: 'Asia/Seoul' })
    return `${date} (${weekday})`
  }
  if (party.period.kind === 'month') return `${startsAt.toLocaleString('ko-KR', { year: 'numeric', month: 'long', timeZone: 'Asia/Seoul' })}`
  const end = new Date(endsAt.getTime() - 1)
  return `${korea.format(startsAt)}–${korea.format(end)}`
}
export function recruitmentLabel(party: Pick<Party, 'phase' | 'recruitmentStatus'>): string {
  if (party.recruitmentStatus === 'closed') return '모집 마감'
  return party.phase === 'final' ? '추가 모집' : '모집 중'
}

export function PartyStatusPair({ party }: { readonly party: Party }) {
  const tone = party.phase === 'cancelled' ? 'error' : party.phase === 'availability' || party.phase === 'proposed' ? 'warning' : 'success'
  return <span className="party-status-pair"><Badge>{recruitmentModeLabel(party.recruitmentMode)}</Badge>{party.phase !== 'cancelled' && <Badge tone={tone}>{recruitmentLabel(party)}</Badge>}</span>
}

export function PartyCard({ party, children }: { readonly party: Party; readonly children?: ReactNode }) {
  return (
    <Card className="party-card">
      <div className="party-card-top">
        <div className="party-card-media"><GameCover game={party.game} /></div>
        <div className="party-card-main">
          <div className="party-card-heading">
            <div className="game-title-row"><h2 className="section-title"><Link className="card-detail-link" to="/parties/$eventId" params={{ eventId: party.id }}>{gameName(party.game)}</Link></h2><GameStoreLink officialUrl={party.game.officialUrl} appId={party.game.appId} name={gameName(party.game)} /></div>
            <PartyStatusPair party={party} />
          </div>
          {party.game.appId > 0 && <GamePrice price={party.game.price} />}
          <div className="party-card-meta">
            <span className="party-card-meta-item"><Icon name="calendar" size={17} />{periodLabel(party)}</span>
            <span className="party-card-meta-item"><Icon name="clock" size={17} />{durationLabel(party.durationMinutes)} 플레이</span>
            <span className="party-card-meta-item party-card-attendance"><Icon name="people" size={17} />{party.participantCount}/{party.capacity}명 참여 · 최소 {party.minimum}명</span>
          </div>
          {party.description ? <p className="party-card-description">{party.description}</p> : null}
        </div>
      </div>
      <PartyProgress compact party={party} />
      {children}
      <footer className="party-card-footer">
        <div className="party-host party-card-host"><Avatar name={party.host.displayName} src={party.host.profileImageUrl ?? undefined} /><span>방장 {party.host.displayName}</span></div>
        <RosterPreview eventId={party.id} count={party.participantCount} preview={party.participantPreview ?? []} />
        <Icon className="card-open-arrow" name="arrow-right" size={18} />
      </footer>
    </Card>
  )
}

export function ConfirmAction({
  action,
  children,
  description,
  disabled = false,
  error,
  title,
  hint,
}: {
  readonly action: () => Promise<boolean | void>
  readonly children: ReactNode
  readonly description: string
  readonly disabled?: boolean
  readonly error?: string
  readonly title: string
  readonly hint?: string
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
      <Button disabled={disabled} title={hint} onClick={() => setOpen(true)} variant={hint ? 'secondary' : title === '전체 취소' ? 'destructive' : 'secondary'}>{children}</Button>
      <DialogContent>
        <DialogTitle className="section-title">{title}</DialogTitle>
        <DialogDescription className="support-text">{hint ? hint + ' ' : ''}{description}</DialogDescription>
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
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(`/parties/${eventId}`, window.location.origin).href)
      setMessage('링크를 복사했습니다.')
    } catch { setMessage('복사할 수 없습니다. 브라우저 주소창에서 복사해 주십시오.') }
  }
  return <div className="share-party">
    <Button className="share-icon" aria-label="링크 복사" title="링크 복사" disabled={disabled} onClick={copy} variant="ghost"><Icon name="link" /></Button>
    <span role="status" className="share-feedback">{message}</span>
  </div>
}
