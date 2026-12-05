import { Link } from '@tanstack/react-router'
import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Dialog as PopoverDialog, Popover } from 'react-aria-components'
import type { ConfirmedSchedule } from '../../modules/events/calendar'
import { toKstDateTime } from '../inputs/date-utils'
import { Avatar } from '../ui/avatar'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

const compactQuery = '(max-width: 767px), (pointer: coarse) and (max-width: 1023px)'
function subscribeCompact(notify: () => void) {
  const media = window.matchMedia(compactQuery)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
export function useCompactCalendar() {
  return useSyncExternalStore(subscribeCompact, () => window.matchMedia(compactQuery).matches, () => false)
}

const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })
const fullDateTime = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
export const calendarTime = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' })

export function gameName(item: ConfirmedSchedule) { return item.game.name ?? '이름 없는 게임' }
function timeRange(item: ConfirmedSchedule) {
  const start = new Date(item.startsAt)
  const end = new Date(item.endsAt)
  const firstDay = toKstDateTime(item.startsAt).slice(0, 10)
  if (firstDay === toKstDateTime(item.endsAt).slice(0, 10)) {
    return calendarDayLabel(firstDay) + ' ' + calendarTime.format(start) + '–' + calendarTime.format(end)
  }
  return fullDateTime.format(start) + '–' + fullDateTime.format(end)
}
export function calendarDayLabel(day: string) { return dateLabel.format(new Date(day + 'T00:00:00+09:00')) }

export function HostFace({ item }: { readonly item: ConfirmedSchedule }) {
  return <Avatar initialCount={1} name={item.host.displayName} src={item.host.profileImageUrl ?? undefined} />
}

export type CalendarSelection = {
  day: string
  items: readonly ConfirmedSchedule[]
  eventId?: string
  anchor: HTMLElement
  surface: 'peek' | 'date-list'
}

export function CalendarInspector({ selection, onClose, id }: {
  readonly id?: string
  readonly selection: CalendarSelection
  readonly onClose: () => void
}) {
  const { items } = selection
  const [eventId, setEventId] = useState(selection.eventId)
  const item = items.find(event => event.eventId === eventId)
  const compact = useCompactCalendar()
  const anchored = selection.surface === 'peek' && !compact
  const inline = selection.surface === 'date-list' && !compact
  const trigger = useMemo(() => ({ current: selection.anchor }), [selection.anchor])
  const header = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const aside = useRef<HTMLElement>(null)
  useLayoutEffect(() => { if (inline) aside.current?.focus({ preventScroll: true }) }, [inline, selection.day])
  const titleId = useId()
  const title = item ? gameName(item) : calendarDayLabel(selection.day)

  function close() {
    onClose()
    requestAnimationFrame(() => { if (trigger.current.isConnected) trigger.current.focus({ preventScroll: true }) })
  }
  function openEvent(id: string) {
    setEventId(id)
    header.current?.querySelector('button')?.focus()
  }
  const returnToEvent = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (eventId || !returnToEvent.current) return
    list.current?.querySelector<HTMLButtonElement>(`button[data-event-id="${returnToEvent.current}"]`)?.focus()
    returnToEvent.current = undefined
  }, [eventId])
  function backToList() {
    returnToEvent.current = eventId
    setEventId(undefined)
  }
  const content = <>
    <div className="calendar-inspector-head" ref={header}>
      <div aria-live="polite">
        <span className="calendar-caption">{item ? calendarDayLabel(selection.day) : (selection.surface === 'peek' ? '겹친 일정 ' : '확정 일정 ') + items.length + '건'}</span>
        {!compact
          ? <h2 className="section-title" id={titleId}>{title}</h2>
          : <DialogTitle className="section-title">{title}</DialogTitle>}
      </div>
      <button className="button button-secondary button-compact" onClick={close} type="button">닫기</button>
    </div>
    {item ? <>
      <dl className="calendar-facts">
        <div><dt>플레이 시간</dt><dd>{timeRange(item)}</dd></div>
        <div><dt>방장</dt><dd><HostFace item={item} /><span>{item.host.displayName}</span></dd></div>
        <div><dt>참가 인원</dt><dd>{item.activeParticipantCount}/{item.maximum}명 · 최소 {item.minimum}명</dd></div>
      </dl>
      <div className="calendar-inspector-actions">
        {!selection.eventId && <button className="button button-secondary" onClick={backToList} type="button"><Icon name="chevron-left" size={16} />{selection.surface === 'peek' ? '겹친 일정 목록' : '날짜 목록'}</button>}
        <Link className="button button-primary" params={{ eventId: item.eventId }} to="/parties/$eventId">모집 상세<Icon name="arrow-right" size={16} /></Link>
      </div>
    </> : items.length ? <ul className="calendar-agenda" ref={list}>{items.map(event =>
      <li key={event.eventId}><button type="button" onClick={() => openEvent(event.eventId)} data-event-id={event.eventId}>
        <span className="calendar-agenda-time">{toKstDateTime(event.startsAt).slice(0, 10) < selection.day ? '이어짐' : calendarTime.format(new Date(event.startsAt))}</span>
        <span className="calendar-agenda-name">{gameName(event)}</span><HostFace item={event} />
      </button></li>)}</ul> : <p className="support-text">확정된 일정이 없습니다.</p>}
  </>
  if (inline) return <aside ref={aside} id={id} className="calendar-date-aside" tabIndex={-1} aria-labelledby={titleId}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>{content}</aside>
  if (anchored) return <Popover triggerRef={trigger} isOpen onOpenChange={open => { if (!open) close() }}
    placement="right top" offset={8} containerPadding={12} className="calendar-event-popover">
    <PopoverDialog aria-labelledby={titleId} className="calendar-popover-body">{content}</PopoverDialog>
  </Popover>
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className="calendar-inspector" described={false} dismissOnBackdrop>{content}</DialogContent>
  </Dialog>
}
