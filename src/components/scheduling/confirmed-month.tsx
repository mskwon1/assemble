import type { ViewContentInfo } from '@fullcalendar/react'
import { createContext, useContext, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { ConfirmedSchedule } from '../../modules/events/calendar'
import { toKstDateTime } from '../inputs/date-utils'
import { CalendarInspector, useCompactCalendar, HostFace, gameName, calendarDayLabel, type CalendarSelection } from './calendar-inspector'

import { groupDays } from './calendar-days'

export const CalendarItems = createContext<readonly ConfirmedSchedule[] | undefined>(undefined)
const weekdays = ['월', '화', '수', '목', '금', '토', '일']
function ConfirmedMonth({ first, end, month }: { readonly first: string; readonly end: string; readonly month: string }) {
  const items = useContext(CalendarItems)
  const days = useMemo(() => groupDays(items ?? [], first, end), [items, first, end])
  const today = toKstDateTime(new Date().toISOString()).slice(0, 10)
  const [focusDay, setFocusDay] = useState(days.has(today) ? today : month + '-01')
  const compact = useCompactCalendar()
  const agendaId = useId()
  const [agenda, setAgenda] = useState<CalendarSelection>()
  const [peek, setPeek] = useState<CalendarSelection>()
  const table = useRef<HTMLTableElement>(null)
  const dateKeys = Array.from(days.keys())
  const weeks = Array.from({ length: Math.ceil(dateKeys.length / 7) }, (_, i) => dateKeys.slice(i * 7, i * 7 + 7))

  function inspect(day: string, entries: readonly ConfirmedSchedule[], anchor: HTMLElement, eventId?: string) {
    if (eventId) {
      setPeek({ day, items: entries, anchor, eventId, surface: 'peek' })
      return
    }
    setPeek(undefined)
    setAgenda(current => !compact && current?.day === day ? undefined : { day, items: entries, anchor, surface: 'date-list' })
  }
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }
    const offset = offsets[event.key]
    if (!offset) return
    event.preventDefault()
    const next = dateKeys[dateKeys.indexOf(day) + offset]
    if (next) table.current?.querySelector<HTMLButtonElement>(`[data-calendar-day="${next}"]`)?.focus()
  }
  return <div className="calendar-month-layout">
    <table aria-label="월간 확정 일정" className="calendar-month" ref={table}>
      <thead><tr>{weekdays.map(weekday => <th key={weekday} scope="col">{weekday}</th>)}</tr></thead>
      <tbody>{weeks.map(week => <tr key={week[0]}>{week.map(day => {
        const entries = days.get(day)!
        const label = calendarDayLabel(day)
        return <td key={day} data-date={day} data-outside={day.slice(0, 7) !== month} data-selected={(peek?.day ?? agenda?.day) === day}>
          <button aria-label={label + (day === today ? ', 오늘' : '') + ', 확정 일정 ' + entries.length + '건'} aria-current={day === today ? 'date' : undefined}
            aria-haspopup={compact ? 'dialog' : undefined} aria-expanded={compact ? undefined : agenda?.day === day} aria-controls={agenda?.day === day && !compact ? agendaId : undefined} className="calendar-cell-date" disabled={!items} data-calendar-day={day} onFocus={() => setFocusDay(day)} onKeyDown={event => moveFocus(event, day)}
            onClick={event => inspect(day, entries, event.currentTarget, compact && entries.length === 1 ? entries[0]?.eventId : undefined)} tabIndex={focusDay === day ? 0 : -1} type="button">
            <span className="calendar-number">{Number(day.slice(-2))}</span>
            {day === today && <span className="calendar-today-label">오늘</span>}
            {entries.length > 0 && <span className="calendar-count">{entries.length}건</span>}
          </button>
          <div className="calendar-cell-entries">{entries.slice(0, 2).map(item => <button aria-haspopup="dialog" className="calendar-entry" type="button" key={item.eventId}
            aria-label={gameName(item) + ', 방장 ' + item.host.displayName} onClick={event => inspect(day, entries, event.currentTarget, item.eventId)}>
            <HostFace item={item} /><span className="calendar-game-name">{gameName(item)}</span>
          </button>)}
          {entries.length > 2 && <button aria-haspopup={compact ? 'dialog' : undefined} aria-expanded={compact ? undefined : agenda?.day === day} aria-controls={agenda?.day === day && !compact ? agendaId : undefined} className="calendar-more" type="button" onClick={event => inspect(day, entries, event.currentTarget)}>+{entries.length - 2}개 더</button>}
          </div>
        </td>
      })}</tr>)}</tbody>
    </table>
    {agenda && (!compact || !peek) && <CalendarInspector key={agenda.day} id={agendaId} selection={agenda} onClose={() => setAgenda(undefined)} />}
    {peek && <CalendarInspector key={peek.day + '/' + peek.eventId} selection={peek} onClose={() => setPeek(undefined)} />}
  </div>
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
