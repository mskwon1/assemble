import FullCalendar, { type CalendarRef } from '@fullcalendar/react'
import koLocale from '@fullcalendar/react/locales/ko'
import interactionPlugin from '@fullcalendar/react/interaction'
import classicTheme from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../ui/button'
import { DatePicker } from '../inputs/date-picker'
import { TimeRangePicker } from '../inputs/time-range-picker'

export type AvailabilityRange = { readonly startAt: string; readonly endAt: string }
type AvailabilityPeriod = { readonly startsAt: string; readonly endsAt: string }
const kst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function toKstDateTime(value: string): string {
  const parts = Object.fromEntries(kst.formatToParts(new Date(value)).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
export function fromKstDateTime(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return undefined
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  if ([year, month, day, hour, minute].some((part) => Number.isNaN(part)) || month! < 1 || month! > 12 || day! < 1 || hour! > 23 || minute! > 59) return undefined
  const wallClock = new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!))
  if (wallClock.getUTCFullYear() !== year || wallClock.getUTCMonth() !== month! - 1 || wallClock.getUTCDate() !== day || wallClock.getUTCHours() !== hour || wallClock.getUTCMinutes() !== minute) return undefined
  return new Date(wallClock.getTime() - 9 * 60 * 60 * 1_000).toISOString()
}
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

export function AvailabilityEditor({ commonWindows, disabled, durationMinutes, focusedRange, ranges, onChange, period }: { readonly commonWindows: readonly AvailabilityRange[]; readonly disabled: boolean; readonly durationMinutes: number; readonly focusedRange?: AvailabilityRange; readonly ranges: readonly AvailabilityRange[]; readonly onChange: (ranges: readonly AvailabilityRange[]) => void; readonly period: AvailabilityPeriod }) {
  const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [editing, setEditing] = useState<number>(); const [error, setError] = useState<string>()
  const [calendarDate, setCalendarDate] = useState(toKstDateTime(period.startsAt).slice(0, 10))
  const [calendarReady, setCalendarReady] = useState(false)
  const calendar = useRef<CalendarRef>(null)
  const calendarDateRef = useRef(calendarDate)
  const calendarFrame = useRef<number | undefined>(undefined)
  useEffect(() => () => { if (calendarFrame.current !== undefined) cancelAnimationFrame(calendarFrame.current) }, [])
  const responsiveView = useRef<'timeGridDay' | 'timeGridWeek' | undefined>(undefined)
  useEffect(() => setCalendarReady(true), [])
  useEffect(() => {
    if (!calendarReady) return
    const setView = () => {
      const nextView = window.innerWidth < 1024 ? 'timeGridDay' : 'timeGridWeek'
      if (responsiveView.current === nextView) return
      responsiveView.current = nextView
      calendar.current?.getApi().changeView(nextView)
    }
    setView(); window.addEventListener('resize', setView)
    return () => window.removeEventListener('resize', setView)
  }, [calendarReady])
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
  function edit(index: number) { const range = ranges[index]!; setEditing(index); setStart(toKstDateTime(range.startAt)); setEnd(toKstDateTime(range.endAt)); setError(undefined) }
  function calendarChange(index: number, startAt: string, endAt: string): boolean {
    const nextRange = { startAt, endAt }
    if (!validRange(nextRange, period)) return false
    update(index < 0 ? [...ranges, nextRange] : ranges.map((range, current) => current === index ? nextRange : range))
    return true
  }
  const events = useMemo(() => [...commonWindows.map((range, index) => ({ id: `common-${index}`, start: range.startAt, end: range.endAt, title: '전원 공통', className: 'availability-calendar__common', durationEditable: false, editable: false, startEditable: false })), ...ranges.map((range, index) => ({ id: `mine-${index}`, start: range.startAt, end: range.endAt, title: '내 가능 시간', editable: !disabled, className: 'availability-calendar__mine' }))], [commonWindows, disabled, ranges])
  return <section aria-label="내 가능한 시간" className="availability-editor stack-small">
    <div><h2 className="section-title">내 가능한 시간</h2><p className="support-text">한국 시간 기준 30분 단위입니다. 달력과 직접 입력은 같은 초안을 편집합니다.</p><ul aria-label="달력 범례" className="availability-legend"><li className="availability-legend__mine">보라색: 내 가능 시간 (편집 가능)</li><li className="availability-legend__common">초록색 띠: 전원 공통 시간 (읽기 전용)</li></ul></div>
    <DatePicker disabled={disabled} label="달력 날짜로 이동" max={toKstDateTime(new Date(new Date(period.endsAt).getTime() - 1).toISOString()).slice(0, 10)} min={toKstDateTime(period.startsAt).slice(0, 10)} onChange={(next) => { const instant = fromKstDateTime(`${next}T00:00`); if (!instant || instant < period.startsAt || instant >= period.endsAt) return; calendarDateRef.current = next; setCalendarDate(next); calendar.current?.getApi().gotoDate(next) }} value={calendarDate} />
    <div aria-busy={!calendarReady} className="availability-calendar" data-testid="availability-calendar">{calendarReady ? <FullCalendar allDaySlot={false} datesSet={({ start }) => syncCalendarDate(start)} editable={!disabled} eventOverlap events={events} firstDay={1} headerToolbar={{ left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek' }} headerToolbarClass="availability-calendar__toolbar" height={528} initialDate={period.startsAt} initialView="timeGridWeek" views={{ timeGridWeek: { displayEventEnd: false, eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false } } }} locale="ko" locales={[koLocale]} plugins={[timeGridPlugin, interactionPlugin, classicTheme]} ref={calendar} scrollTime="18:00:00" select={(selection) => { if (!disabled) calendarChange(-1, selection.start.toISOString(), selection.end.toISOString()); selection.view.calendar.unselect() }} selectable={!disabled} selectAllow={(selection) => !disabled && validRange({ startAt: selection.start.toISOString(), endAt: selection.end.toISOString() }, period)} eventClick={(click) => { if (!disabled && click.event.id.startsWith('mine-')) edit(Number(click.event.id.slice(5))) }} eventDrop={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} eventResize={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} slotDuration="00:30:00" snapDuration="00:30:00" timeZone="Asia/Seoul" validRange={{ start: period.startsAt, end: period.endsAt }} /> : <p className="availability-calendar-loading" role="status">달력을 준비하고 있습니다.</p>}</div>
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
    <ul aria-label="입력한 가능 시간" className="availability-range-list">{ranges.map((range, index) => <li key={`${range.startAt}-${range.endAt}`}><span>{toKstDateTime(range.startAt).replace('T', ' ')}–{toKstDateTime(range.endAt).replace('T', ' ')}</span><span className="availability-range-actions"><Button compact disabled={disabled} onClick={() => edit(index)} variant="ghost">수정</Button><Button compact disabled={disabled} onClick={() => { update(ranges.filter((_, current) => current !== index)); if (editing === index) clearForm() }} variant="ghost">삭제</Button></span></li>)}</ul>
  </section>
}
