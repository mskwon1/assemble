import FullCalendar, { type CalendarRef } from '@fullcalendar/react'
import koLocale from '@fullcalendar/react/locales/ko'
import interactionPlugin from '@fullcalendar/react/interaction'
import classicTheme from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '../ui/button'
import { DatePicker } from '../inputs/date-picker'
import { fromKstDateTime, toKstDateTime } from '../inputs/date-utils'
export { fromKstDateTime, toKstDateTime } from '../inputs/date-utils'
import { WeeklyAvailability } from './weekly-availability'
import { TimeRangePicker } from '../inputs/time-range-picker'

export type AvailabilityRange = { readonly startAt: string; readonly endAt: string }
type AvailabilityPeriod = { readonly startsAt: string; readonly endsAt: string }
const shortWeekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'short' })
function rangeLabel(instant: string) { return toKstDateTime(instant).replace('T', ' ') + ' (' + shortWeekday.format(new Date(instant)) + ')' }
function ordered(ranges: readonly AvailabilityRange[]): readonly AvailabilityRange[] { return [...ranges].sort((left, right) => left.startAt.localeCompare(right.startAt)) }
function isHalfHour(value: string): boolean { return new Date(value).getTime() % 1_800_000 === 0 }
function inPeriod(range: AvailabilityRange, period: AvailabilityPeriod): boolean { return range.startAt >= period.startsAt && range.endAt <= period.endsAt && range.startAt < range.endAt }
function validRange(range: AvailabilityRange, period: AvailabilityPeriod): boolean { return isHalfHour(range.startAt) && isHalfHour(range.endAt) && inPeriod(range, period) }
function validationError(start: string, end: string, period: AvailabilityPeriod): string | undefined {
  const startAt = fromKstDateTime(start); const endAt = fromKstDateTime(end)
  if (!startAt || !endAt || !inPeriod({ startAt, endAt }, period)) return '실제 날짜의 플레이 기간 안 시작·종료 시간을 입력하십시오.'
  if (!isHalfHour(startAt) || !isHalfHour(endAt)) return '시간은 30분 단위여야 합니다.'
  return undefined
}

const desktopQuery = '(min-width: 1024px)'
function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia(desktopQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}
function isDesktop() { return window.matchMedia(desktopQuery).matches }

export function AvailabilityEditor({ commonWindows, disabled, durationMinutes, focusedRange, ranges, onChange, period }: { readonly commonWindows: readonly AvailabilityRange[]; readonly disabled: boolean; readonly durationMinutes: number; readonly focusedRange?: AvailabilityRange; readonly ranges: readonly AvailabilityRange[]; readonly onChange: (ranges: readonly AvailabilityRange[]) => void; readonly period: AvailabilityPeriod }) {
  const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [editing, setEditing] = useState<number>(); const [error, setError] = useState<string>()
  const [calendarDate, setCalendarDate] = useState(toKstDateTime(period.startsAt).slice(0, 10))
  const [calendarReady, setCalendarReady] = useState(false)
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false)
  const [classic, setClassic] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const manualId = useId()
  const manualPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (manualOpen && editing !== undefined) manualPanel.current?.focus()
  }, [editing, manualOpen])
  const showPaint = calendarReady && desktop && !classic
  const calendar = useRef<CalendarRef>(null)
  const calendarDateRef = useRef(calendarDate)
  const calendarFrame = useRef<number | undefined>(undefined)
  useEffect(() => () => { if (calendarFrame.current !== undefined) cancelAnimationFrame(calendarFrame.current) }, [])
  useEffect(() => setCalendarReady(true), [])
  useEffect(() => {
    if (calendarReady && !showPaint) calendar.current?.getApi().changeView(desktop ? 'timeGridWeek' : 'timeGridDay')
  }, [calendarReady, desktop, showPaint])
  useEffect(() => {
    if (!calendarReady || !focusedRange) return
    const api = calendar.current?.getApi()
    api?.gotoDate(focusedRange.startAt)
    api?.scrollToTime(toKstDateTime(focusedRange.startAt).slice(11))
  }, [calendarReady, focusedRange])
  useEffect(() => {
    const next = toKstDateTime(period.startsAt).slice(0, 10)
    calendarDateRef.current = next
    setCalendarDate(next)
  }, [period.startsAt])
  const syncCalendarDate = useCallback((start: Date) => {
    const current = calendar.current?.getApi().getDate() ?? start
    const first = toKstDateTime(period.startsAt).slice(0, 10)
    const last = toKstDateTime(new Date(new Date(period.endsAt).getTime() - 1).toISOString()).slice(0, 10)
    const visible = toKstDateTime(current.toISOString()).slice(0, 10)
    const next = visible < first ? first : visible > last ? last : visible
    if (next === calendarDateRef.current) return
    calendarDateRef.current = next
    if (calendarFrame.current !== undefined) cancelAnimationFrame(calendarFrame.current)
    calendarFrame.current = requestAnimationFrame(() => { calendarFrame.current = undefined; setCalendarDate(next) })
  }, [period.endsAt, period.startsAt])
  const update = (next: readonly AvailabilityRange[]) => { setEditing(undefined); onChange(ordered(next)) }
  function clearForm() { setStart(''); setEnd(''); setEditing(undefined); setError(undefined) }
  function addOrUpdate() {
    const nextError = validationError(start, end, period); if (nextError) { setError(nextError); return }
    const range = { startAt: fromKstDateTime(start)!, endAt: fromKstDateTime(end)! }
    update(editing === undefined ? [...ranges, range] : ranges.map((current, index) => index === editing ? range : current)); clearForm()
  }
  function edit(index: number) { const range = ranges[index]!; setManualOpen(true); setEditing(index); setStart(toKstDateTime(range.startAt)); setEnd(toKstDateTime(range.endAt)); setError(undefined) }
  function calendarChange(index: number, startAt: string, endAt: string): boolean {
    const nextRange = { startAt, endAt }
    if (!validRange(nextRange, period)) return false
    update(index < 0 ? [...ranges, nextRange] : ranges.map((range, current) => current === index ? nextRange : range))
    return true
  }
  const events = useMemo(() => [...commonWindows.map((range, index) => ({ id: `common-${index}`, start: range.startAt, end: range.endAt, title: '전원 공통', className: 'availability-calendar__common', durationEditable: false, editable: false, startEditable: false })), ...ranges.map((range, index) => ({ id: `mine-${index}`, start: range.startAt, end: range.endAt, title: '내 가능 시간', editable: !disabled, className: 'availability-calendar__mine' }))], [commonWindows, disabled, ranges])
  return <section aria-label="내 가능한 시간" className="availability-editor stack-small">
    <div className="availability-editor-heading"><h2 className="section-title">내 가능한 시간</h2>
      <div className="availability-editor-tools">
        <Button compact variant="ghost" disabled={!calendarReady} aria-controls={manualId} aria-expanded={manualOpen} onClick={() => setManualOpen(!manualOpen)}>직접 입력</Button>
        {desktop && calendarReady ? <Button compact variant="ghost" onClick={() => setClassic(!classic)}>{showPaint ? '달력 보기' : '주간 칠하기'}</Button> : null}
      </div>
    </div>
    <div id={manualId} hidden={!manualOpen} ref={manualPanel} role="region" aria-label="직접 입력" tabIndex={-1}>
      <div className="stack-small">
        <h3 className="field-label">내가 선택한 시간</h3>
        {ranges.length === 0 ? <p className="support-text">아직 선택한 시간이 없습니다.</p> : null}
        <ul aria-label="입력한 가능 시간" className="availability-range-list">{ranges.map((range, index) => <li key={`${range.startAt}-${range.endAt}`}><span><time dateTime={range.startAt}>{rangeLabel(range.startAt)}</time> – <time dateTime={range.endAt}>{rangeLabel(range.endAt)}</time></span><span className="availability-range-actions"><Button compact disabled={disabled} onClick={() => edit(index)} variant="ghost">수정</Button><Button compact disabled={disabled} onClick={() => { update(ranges.filter((_, current) => current !== index)); if (editing === index) clearForm() }} variant="ghost">삭제</Button></span></li>)}</ul>
        <TimeRangePicker
          disabled={disabled}
          durationMinutes={durationMinutes}
          end={end}
          error={error}
          max={toKstDateTime(period.endsAt)}
          min={toKstDateTime(period.startsAt)}
          onChange={(nextStart, nextEnd) => { setStart(nextStart); setEnd(nextEnd); setError(undefined) }}
          start={start}
        />
        <div className="form-actions"><Button disabled={disabled} onClick={addOrUpdate} variant="secondary">{editing === undefined ? '직접 시간 추가' : '시간 수정'}</Button>{editing === undefined ? null : <Button disabled={disabled} onClick={clearForm} variant="ghost">수정 취소</Button>}</div>
      </div>
    </div>
    {!showPaint ? <p className="support-text">한국 시간 기준 30분 단위입니다. 달력과 직접 입력은 같은 초안을 편집합니다.</p> : null}
    {!showPaint || commonWindows.length ? <ul aria-label="달력 범례" className="availability-legend"><li className="availability-legend__mine">내 가능 시간 (편집 가능)</li><li className="availability-legend__common">전원 공통 시간 (읽기 전용)</li></ul> : null}
    {showPaint ? <div aria-busy="false" data-testid="availability-calendar"><WeeklyAvailability commonWindows={commonWindows} disabled={disabled} focusedRange={focusedRange} onChange={next => { if (editing !== undefined) clearForm(); onChange(next) }} period={period} ranges={ranges} /></div> : <>
    <DatePicker disabled={disabled} label="달력 날짜로 이동" max={toKstDateTime(new Date(new Date(period.endsAt).getTime() - 1).toISOString()).slice(0, 10)} min={toKstDateTime(period.startsAt).slice(0, 10)} onChange={(next) => { const instant = fromKstDateTime(`${next}T00:00`); if (!instant || instant < period.startsAt || instant >= period.endsAt) return; calendarDateRef.current = next; setCalendarDate(next); calendar.current?.getApi().gotoDate(next) }} value={calendarDate} />
    <div aria-busy={!calendarReady} className="availability-calendar" data-testid="availability-calendar">{calendarReady ? <FullCalendar allDaySlot={false} datesSet={({ start }) => syncCalendarDate(start)} editable={!disabled} eventOverlap events={events} firstDay={1} headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek' }} headerToolbarClass="availability-calendar__toolbar" height={528} initialDate={period.startsAt} initialView="timeGridWeek" views={{ timeGridWeek: { displayEventEnd: false, eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false } } }} locale="ko" locales={[koLocale]} plugins={[timeGridPlugin, interactionPlugin, classicTheme]} ref={calendar} scrollTime="18:00:00" select={(selection) => { if (!disabled) calendarChange(-1, selection.start.toISOString(), selection.end.toISOString()); selection.view.calendar.unselect() }} selectable={!disabled} selectAllow={(selection) => !disabled && validRange({ startAt: selection.start.toISOString(), endAt: selection.end.toISOString() }, period)} eventClick={(click) => { if (!disabled && click.event.id.startsWith('mine-')) edit(Number(click.event.id.slice(5))) }} eventDrop={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} eventResize={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} slotDuration="00:30:00" snapDuration="00:30:00" timeZone="Asia/Seoul" validRange={{ start: period.startsAt, end: period.endsAt }} /> : <p className="availability-calendar-loading" role="status">달력을 준비하고 있습니다.</p>}</div>
    </>}
  </section>
}
