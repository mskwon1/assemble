import FullCalendar, { type CalendarRef } from '@fullcalendar/react'
import koLocale from '@fullcalendar/react/locales/ko'
import interactionPlugin from '@fullcalendar/react/interaction'
import classicTheme from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Dialog as PopoverDialog, Popover } from 'react-aria-components'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { normalizeRanges, paintRanges } from './paint-ranges'
import { Button } from '../ui/button'
import { DatePicker } from '../inputs/date-picker'
import { fromKstDateTime, toKstDateTime } from '../inputs/date-utils'
export { fromKstDateTime, toKstDateTime } from '../inputs/date-utils'
import { WeeklyAvailability } from './weekly-availability'
import { TimeRangePicker } from '../inputs/time-range-picker'

export type AvailabilityRange = { readonly startAt: string; readonly endAt: string }
type AvailabilityPeriod = { readonly kind: 'day' | 'week' | 'month'; readonly startsAt: string; readonly endsAt: string }
const shortWeekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'short' })
function rangeLabel(instant: string) { return toKstDateTime(instant).replace('T', ' ') + ' (' + shortWeekday.format(new Date(instant)) + ')' }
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
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState<string>()
  const [form, setForm] = useState<'add' | AvailabilityRange>()
  const [detail, setDetail] = useState<AvailabilityRange>()
  const [selectedSlot, setSelectedSlot] = useState<AvailabilityRange>()
  const anchor = useRef<HTMLElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const [history, setHistory] = useState<readonly { before: readonly AvailabilityRange[]; after: readonly AvailabilityRange[] }[]>([])
  const [calendarDate, setCalendarDate] = useState(toKstDateTime(period.startsAt).slice(0, 10))
  const [calendarReady, setCalendarReady] = useState(false)
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false)
  const [classic, setClassic] = useState(false)
  const singleDay = period.kind === 'day'
  const showPaint = calendarReady && desktop && !classic
  const calendar = useRef<CalendarRef>(null)
  const calendarDateRef = useRef(calendarDate)
  const calendarFrame = useRef<number | undefined>(undefined)
  useEffect(() => () => { if (calendarFrame.current !== undefined) cancelAnimationFrame(calendarFrame.current) }, [])
  useEffect(() => setCalendarReady(true), [])
  useEffect(() => {
    if (calendarReady && !showPaint) calendar.current?.getApi().changeView(desktop && !singleDay ? 'timeGridWeek' : 'timeGridDay')
  }, [calendarReady, desktop, showPaint, singleDay])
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
  function update(next: readonly AvailabilityRange[]) {
    if (disabled) return
    const after = normalizeRanges(next)
    setHistory(old => [...(old.at(-1)?.after === ranges ? old.slice(-19) : []), { before: ranges, after }])
    onChange(after)
  }
  const last = history.at(-1)
  function undo() {
    if (disabled || !last || last.after !== ranges) return
    setHistory(history.slice(0, -1))
    onChange(last.before)
  }
  function inspect(range: AvailabilityRange, element: HTMLElement, slot?: AvailabilityRange) {
    if (disabled) return
    setSelectedSlot(slot)
    anchor.current = element
    setDetail(range)
  }
  function closeDetail() {
    setDetail(undefined)
    requestAnimationFrame(() => (anchor.current?.isConnected ? anchor.current : addButton.current)?.focus({ preventScroll: true }))
  }
  function openForm(range?: AvailabilityRange) {
    setDetail(undefined)
    setForm(range ?? 'add')
    setStart(range ? toKstDateTime(range.startAt) : calendarDate + 'T')
    setEnd(range ? toKstDateTime(range.endAt) : '')
    setError(undefined)
  }
  function addOrUpdate() {
    if (!form || disabled || (form !== 'add' && !ranges.includes(form))) return
    const nextError = validationError(start, end, period)
    if (nextError) { setError(nextError); return }
    const range = { startAt: fromKstDateTime(start)!, endAt: fromKstDateTime(end)! }
    update(form === 'add' ? [...ranges, range] : ranges.map(current => current === form ? range : current))
    setForm(undefined)
    const api = calendar.current?.getApi()
    if (api) {
      api.gotoDate(start.slice(0, 10))
      requestAnimationFrame(() => api.scrollToTime(start.slice(11)))
    }
  }
  useEffect(() => {
    setDetail(undefined)
    setForm(undefined)
  }, [disabled, period.startsAt, period.endsAt])
  useEffect(() => setDetail(undefined), [showPaint, calendarDate])
  function calendarChange(index: number, startAt: string, endAt: string): boolean {
    const nextRange = { startAt, endAt }
    if (!validRange(nextRange, period)) return false
    update(index < 0 ? [...ranges, nextRange] : ranges.map((range, current) => current === index ? nextRange : range))
    return true
  }
  const formOpen = form !== undefined && !disabled && (form === 'add' || ranges.includes(form))
  const events = useMemo(() => [...commonWindows.map((range, index) => ({ id: `common-${index}`, start: range.startAt, end: range.endAt, title: '전원 공통', className: 'availability-calendar__common', durationEditable: false, editable: false, startEditable: false })), ...ranges.map((range, index) => ({ id: `mine-${index}`, start: range.startAt, end: range.endAt, title: '내 가능 시간', interactive: !disabled, editable: !disabled, className: 'availability-calendar__mine' }))], [commonWindows, disabled, ranges])
  return <section aria-label="내 가능한 시간" className="availability-editor stack-small">
    <div className="availability-editor-heading"><h2 className="section-title">내 시간표</h2>
      <div className="availability-editor-tools">
        {!showPaint && <Button compact variant="secondary" ref={addButton} disabled={disabled || !calendarReady} onClick={() => openForm()}>시간 추가</Button>}
        {desktop && calendarReady && <Button compact variant="ghost" onClick={() => setClassic(!classic)}>{showPaint ? '달력 보기' : singleDay ? '시간 칠하기' : '주간 칠하기'}</Button>}
      </div>
    </div>
    {!showPaint && <p className="support-text">한국 시간 · 한 칸 30분. 내 가능 시간을 누르면 구간을 확인하거나 삭제할 수 있습니다.</p>}
    {commonWindows.length > 0 ? <ul aria-label="달력 범례" className="availability-legend"><li className="availability-legend__mine">내 가능 시간 (편집 가능)</li><li className="availability-legend__common">전원 공통 시간 (읽기 전용)</li></ul> : null}
    {showPaint ? <div aria-busy="false" data-testid="availability-calendar"><WeeklyAvailability commonWindows={commonWindows} disabled={disabled} focusedRange={focusedRange} onChange={update} onInspect={inspect} period={period} ranges={ranges} /></div> : <>
    {!singleDay && <DatePicker disabled={disabled} label="달력 날짜로 이동" max={toKstDateTime(new Date(new Date(period.endsAt).getTime() - 1).toISOString()).slice(0, 10)} min={toKstDateTime(period.startsAt).slice(0, 10)} onChange={(next) => { const instant = fromKstDateTime(`${next}T00:00`); if (!instant || instant < period.startsAt || instant >= period.endsAt) return; calendarDateRef.current = next; setCalendarDate(next); calendar.current?.getApi().gotoDate(next) }} value={calendarDate} />}
    <div aria-busy={!calendarReady} className="availability-calendar" data-testid="availability-calendar">{calendarReady ? <FullCalendar allDaySlot={false} datesSet={({ start }) => syncCalendarDate(start)} editable={!disabled} eventOverlap events={events} firstDay={1} headerToolbar={singleDay ? { left: '', center: 'title', right: '' } : { left: 'prev,next today', center: 'title', right: 'timeGridDay,timeGridWeek' }} headerToolbarClass="availability-calendar__toolbar" height={528} initialDate={period.startsAt} initialView={singleDay ? 'timeGridDay' : 'timeGridWeek'} views={{ timeGridWeek: { displayEventEnd: false, eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false } } }} locale="ko" locales={[koLocale]} plugins={[timeGridPlugin, interactionPlugin, classicTheme]} ref={calendar} scrollTime="18:00:00" select={(selection) => { if (!disabled) calendarChange(-1, selection.start.toISOString(), selection.end.toISOString()); selection.view.calendar.unselect() }} selectLongPressDelay={280} selectable={!disabled} selectAllow={(selection) => !disabled && validRange({ startAt: selection.start.toISOString(), endAt: selection.end.toISOString() }, period)} eventClick={({ event, el }) => {
      const range = event.id.startsWith('mine-') && ranges[Number(event.id.slice(5))]
      if (range) inspect(range, el)
    }} eventDrop={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} eventResize={(change) => { if (!disabled && change.event.id.startsWith('mine-') && change.event.end && calendarChange(Number(change.event.id.slice(5)), change.event.start!.toISOString(), change.event.end.toISOString())) return; change.revert() }} slotDuration="00:30:00" snapDuration="00:30:00" timeZone="Asia/Seoul" validRange={{ start: period.startsAt, end: period.endsAt }} /> : <p className="availability-calendar-loading" role="status">달력을 준비하고 있습니다.</p>}</div>
    </>}
    <div className="week-paint-footer"><span className="support-text">{showPaint ? '한 칸 30분 · 한국 시간' : ''}</span>
      <Button compact variant="ghost" disabled={disabled || !last || last.after !== ranges} onClick={undo}>실행 취소</Button>
    </div>
    {detail && !disabled && ranges.includes(detail) && <Popover triggerRef={anchor} isOpen onOpenChange={open => { if (!open) closeDetail() }} placement="bottom" className="availability-detail-popover" offset={6}>
      <PopoverDialog aria-label="선택한 시간" className="stack-small">
        <strong>내 가능 시간</strong>
        <p>{rangeLabel(detail.startAt)} – {toKstDateTime(detail.startAt).slice(0, 10) === toKstDateTime(detail.endAt).slice(0, 10) ? toKstDateTime(detail.endAt).slice(11) : rangeLabel(detail.endAt)}</p>
        <div className="form-actions"><Button compact variant="secondary" onClick={() => openForm(detail)}>시간 조정</Button>
          {selectedSlot && (detail.startAt !== selectedSlot.startAt || detail.endAt !== selectedSlot.endAt) &&
            <Button compact variant="ghost" onClick={() => { update(paintRanges(ranges, [selectedSlot], true)); closeDetail() }}>이 칸만 지우기</Button>}
          <Button compact variant="destructive" onClick={() => { update(ranges.filter(range => range !== detail)); closeDetail() }}>구간 삭제</Button>
        </div>
      </PopoverDialog>
    </Popover>}
    <Dialog open={formOpen} onOpenChange={open => { if (!open) setForm(undefined) }}>
      <DialogContent described={false}><DialogTitle className="section-title">{form === 'add' ? '가능한 시간 추가' : '선택한 시간 조정'}</DialogTitle>
        {form && <TimeRangePicker disabled={disabled} durationMinutes={durationMinutes} end={end} error={error}
          max={toKstDateTime(period.endsAt)} min={toKstDateTime(period.startsAt)}
          onChange={(nextStart, nextEnd) => { setStart(nextStart); setEnd(nextEnd); setError(undefined) }} start={start} />}
        <div className="dialog-actions"><Button variant="ghost" onClick={() => setForm(undefined)}>취소</Button>
          <Button onClick={addOrUpdate}>{form === 'add' ? '추가' : '적용'}</Button></div>
      </DialogContent>
    </Dialog>
  </section>
}
