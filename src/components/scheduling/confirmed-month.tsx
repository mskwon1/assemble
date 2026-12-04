import type { ViewContentInfo } from '@fullcalendar/react'
import { Link } from '@tanstack/react-router'
import { createContext, useContext, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { ConfirmedSchedule } from '../../modules/events/calendar'
import { nextDate, toKstDateTime } from '../inputs/date-utils'
import { Avatar } from '../ui/avatar'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '../ui/dialog'
import { Icon } from '../ui/icon'

export const CalendarItems = createContext<readonly ConfirmedSchedule[] | undefined>(undefined)
const weekdays = ['월', '화', '수', '목', '금', '토', '일']
const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })
const fullDateTime = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' })
const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' })

function gameName(item: ConfirmedSchedule) { return item.game.name ?? '이름 없는 게임' }
function timeRange(item: ConfirmedSchedule) {
  const start = new Date(item.startsAt)
  const end = new Date(item.endsAt)
  const firstDay = toKstDateTime(item.startsAt).slice(0, 10)
  if (firstDay === toKstDateTime(item.endsAt).slice(0, 10)) {
    return labelDay(firstDay) + ' ' + time.format(start) + '–' + time.format(end)
  }
  return fullDateTime.format(start) + '–' + fullDateTime.format(end)
}
function labelDay(day: string) { return dateLabel.format(new Date(day + 'T00:00:00+09:00')) }

function groupDays(items: readonly ConfirmedSchedule[], first: string, end: string) {
  const days = new Map<string, ConfirmedSchedule[]>()
  for (let day = first; day < end; day = nextDate(day)) days.set(day, [])
  // The calendar query orders by start time and event ID. Only group the visible overlap.
  for (const item of items) {
    const starts = toKstDateTime(item.startsAt).slice(0, 10)
    const last = toKstDateTime(new Date(Date.parse(item.endsAt) - 1).toISOString()).slice(0, 10)
    for (let day = starts < first ? first : starts; day <= last && day < end; day = nextDate(day)) days.get(day)?.push(item)
  }
  return days
}

function HostFace({ item }: { readonly item: ConfirmedSchedule }) {
  return <Avatar initialCount={1} name={item.host.displayName} src={item.host.profileImageUrl ?? undefined} />
}

type Selection = { day: string; eventId?: string; fromList?: boolean }

function DayInspector({ selection, items, onSelect, onClose }: {
  readonly selection: Selection
  readonly items: readonly ConfirmedSchedule[]
  readonly onSelect: (selection: Selection) => void
  readonly onClose: () => void
}) {
  const item = items.find(event => event.eventId === selection.eventId)
  const header = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  function openEvent(eventId: string) {
    onSelect({ day: selection.day, eventId, fromList: true })
    header.current?.querySelector('button')?.focus()
  }
  function backToList() {
    onSelect({ day: selection.day })
    requestAnimationFrame(() => list.current?.querySelector<HTMLButtonElement>(`button[data-event-id="${item?.eventId}"]`)?.focus())
  }
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="calendar-inspector" described={false} dismissOnBackdrop>
      <div className="calendar-inspector-head" ref={header}>
        <div aria-live="polite">
          <span className="calendar-caption">{item ? labelDay(selection.day) : '확정 일정 ' + items.length + '건'}</span>
          <DialogTitle className="section-title">{item ? gameName(item) : labelDay(selection.day)}</DialogTitle>
        </div>
        <DialogClose className="button button-secondary button-compact">닫기</DialogClose>
      </div>
      {item ? <>
        <dl className="calendar-facts">
          <div><dt>플레이 시간</dt><dd>{timeRange(item)}</dd></div>
          <div><dt>방장</dt><dd><HostFace item={item} /><span>{item.host.displayName}</span></dd></div>
          <div><dt>참가 인원</dt><dd>{item.activeParticipantCount}/{item.maximum}명 · 최소 {item.minimum}명</dd></div>
        </dl>
        <div className="calendar-inspector-actions">
          {selection.fromList && <button className="button button-secondary" onClick={backToList} type="button"><Icon name="chevron-left" size={16} />날짜 목록</button>}
          <Link className="button button-primary" params={{ eventId: item.eventId }} to="/parties/$eventId">모집 상세<Icon name="arrow-right" size={16} /></Link>
        </div>
      </> : items.length ? <ul className="calendar-agenda" ref={list}>{items.map(event =>
        <li key={event.eventId}><button type="button" onClick={() => openEvent(event.eventId)} data-event-id={event.eventId}>
          <span className="calendar-agenda-time">{toKstDateTime(event.startsAt).slice(0, 10) < selection.day ? '이어짐' : time.format(new Date(event.startsAt))}</span>
          <span className="calendar-agenda-name">{gameName(event)}</span><HostFace item={event} />
        </button></li>)}</ul> : <p className="support-text">확정된 일정이 없습니다.</p>}
    </DialogContent>
  </Dialog>
}

function ConfirmedMonth({ first, end, month }: { readonly first: string; readonly end: string; readonly month: string }) {
  const items = useContext(CalendarItems)
  const days = useMemo(() => groupDays(items ?? [], first, end), [items, first, end])
  const today = toKstDateTime(new Date().toISOString()).slice(0, 10)
  const [focusDay, setFocusDay] = useState(days.has(today) ? today : month + '-01')
  const [selection, setSelection] = useState<Selection>()
  const table = useRef<HTMLTableElement>(null)
  const dateKeys = Array.from(days.keys())
  const weeks = Array.from({ length: Math.ceil(dateKeys.length / 7) }, (_, i) => dateKeys.slice(i * 7, i * 7 + 7))

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const next = dateKeys[dateKeys.indexOf(day) + offset]
    if (next) table.current?.querySelector<HTMLButtonElement>(`[data-calendar-day="${next}"]`)?.focus()
  }
  return <>
    <table aria-label="월간 확정 일정" className="calendar-month" ref={table}>
      <thead><tr>{weekdays.map(weekday => <th key={weekday} scope="col">{weekday}</th>)}</tr></thead>
      <tbody>{weeks.map(week => <tr key={week[0]}>{week.map(day => {
        const entries = days.get(day)!
        const label = labelDay(day)
        return <td key={day} data-date={day} data-outside={day.slice(0, 7) !== month} data-selected={selection?.day === day}>
          <button aria-label={label + (day === today ? ', 오늘' : '') + ', 확정 일정 ' + entries.length + '건'} aria-current={day === today ? 'date' : undefined}
            aria-haspopup="dialog" className="calendar-cell-date" disabled={!items} data-calendar-day={day} onFocus={() => setFocusDay(day)} onKeyDown={event => moveFocus(event, day)}
            onClick={() => setSelection({ day, eventId: entries.length === 1 ? entries[0]?.eventId : undefined })} tabIndex={focusDay === day ? 0 : -1} type="button">
            <span className="calendar-number">{Number(day.slice(-2))}</span>
            {day === today && <span className="calendar-today-label">오늘</span>}
            {entries.length > 0 && <span className="calendar-count">{entries.length}건</span>}
          </button>
          <div className="calendar-cell-entries">{entries.slice(0, 2).map(item => <button aria-haspopup="dialog" className="calendar-entry" type="button" key={item.eventId}
            aria-label={gameName(item) + ', 방장 ' + item.host.displayName} onClick={() => setSelection({ day, eventId: item.eventId })}>
            <HostFace item={item} /><span className="calendar-game-name">{gameName(item)}</span>
          </button>)}
          {entries.length > 2 && <button aria-haspopup="dialog" className="calendar-more" type="button" onClick={() => setSelection({ day })}>+{entries.length - 2}개 더</button>}
          </div>
        </td>
      })}</tr>)}</tbody>
    </table>
    {selection && <DayInspector selection={selection} items={days.get(selection.day) ?? []} onSelect={setSelection} onClose={() => setSelection(undefined)} />}
  </>
}

export const monthViews = {
  confirmedMonth: {
    type: 'dayGridMonth',
    fixedWeekCount: false,
    content: ({ dateProfile }: ViewContentInfo) => {
      const first = dateProfile.renderRange.start.toISOString().slice(0, 10)
      const end = dateProfile.renderRange.end.toISOString().slice(0, 10)
      const month = dateProfile.currentRange.start.toISOString().slice(0, 7)
      return <ConfirmedMonth key={month} first={first} end={end} month={month} />
    },
  },
}
