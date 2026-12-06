import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { durationLabel } from '../../modules/events/availability-duration'
import { mondayFor, toKstDateTime } from '../inputs/date-utils'
import { Button } from '../ui/button'
import { Icon } from '../ui/icon'
import type { AvailabilityRange } from './availability-editor'
import { paintRanges } from './paint-ranges'

const halfHour = 1_800_000
const dayLength = 48 * halfHour
const weekdays = ['월', '화', '수', '목', '금', '토', '일']
const kstWeekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'short' })
const bands = { afternoon: [24, 48], evening: [36, 60], morning: [0, 12], daytime: [12, 36] } as const
type Band = keyof typeof bands
type Cell = { day: number; slot: number }
type Stroke = { origin: Cell; end: Cell; erase: boolean; pointer: number; base: readonly AvailabilityRange[] }
type Props = {
  ranges: readonly AvailabilityRange[]
  commonWindows: readonly AvailabilityRange[]
  disabled: boolean
  period: { kind: 'day' | 'week' | 'month'; startsAt: string; endsAt: string }
  focusedRange?: AvailabilityRange
  onInspect: (range: AvailabilityRange, anchor: HTMLElement, slot: AvailabilityRange) => void
  onChange: (next: readonly AvailabilityRange[]) => void
}

function dayStart(date: string) { return Date.parse(date + 'T00:00:00+09:00') }
function dateOf(instant: number) { return toKstDateTime(new Date(instant).toISOString()).slice(0, 10) }
function clock(slot: number) { return String(Math.floor(slot / 2) % 24).padStart(2, '0') + (slot % 2 ? ':30' : ':00') }
function rootCell(root: HTMLTableElement, element: Element | null): Cell | undefined {
  const button = element?.closest<HTMLButtonElement>('button[data-slot]')
  if (button && root.contains(button)) return { day: Number(button.dataset.day), slot: Number(button.dataset.slot) }
}

function hintTime(iso: string) {
  return kstWeekday.format(new Date(iso)) + ' ' + toKstDateTime(iso).slice(11)
}

function positionHint(hint: HTMLDivElement, point: { x: number; y: number }) {
  const { clientWidth, clientHeight } = document.documentElement
  const { offsetWidth, offsetHeight } = hint
  const gap = 12
  const inset = 8
  function offset(cursor: number, size: number, limit: number) {
    const fitsAfter = cursor + gap + size <= limit - inset
    const preferred = fitsAfter ? cursor + gap : cursor - gap - size
    return Math.max(inset, Math.min(preferred, limit - inset - size))
  }
  hint.style.transform = `translate(${offset(point.x, offsetWidth, clientWidth)}px, ${offset(point.y, offsetHeight, clientHeight)}px)`
}

export function WeeklyAvailability({ ranges, commonWindows, disabled, period, focusedRange, onChange, onInspect }: Props) {
  const start = Date.parse(period.startsAt), end = Date.parse(period.endsAt)
  const [week, setWeek] = useState(() => dayStart(mondayFor(dateOf(Math.max(start, Math.min(Date.now(), end - 1))))))
  const [band, setBand] = useState<Band>('afternoon')
  const [focus, setFocus] = useState<Cell>()
  const [preview, setPreview] = useState<Stroke>()
  const stroke = useRef<Stroke | undefined>(undefined)
  const table = useRef<HTMLTableElement>(null)
  const hint = useRef<HTMLDivElement>(null)
  const hintId = useId()
  const cursor = useRef({ x: 0, y: 0 })
  useLayoutEffect(() => {
    if (hint.current) positionHint(hint.current, cursor.current)
  }, [preview])
  const singleDay = period.kind === 'day'
  const [first, bandEnd] = bands[band]
  const limit = singleDay ? Math.min(bandEnd, 48) : bandEnd
  const dayIndexes = weekdays.map((_, index) => index).filter(day => !singleDay || week + day * dayLength === start)
  const dates = Array.from({ length: 8 }, (_, day) => dateOf(week + day * dayLength))
  const cellStart = (cell: Cell) => week + cell.day * dayLength + cell.slot * halfHour
  function valid(cell: Cell) {
    const anchor = week + cell.day * dayLength
    return cell.day >= 0 && cell.day < 7 && cell.slot >= first && cell.slot < limit
      && anchor + dayLength > start && anchor < end && cellStart(cell) >= start && cellStart(cell) + halfHour <= end
  }
  const rows = Array.from({ length: limit - first }, (_, i) => first + i)
  const firstDay = weekdays.findIndex((_, day) => valid({ day, slot: first }))
  const tabCell = focus && valid(focus) ? focus : { day: firstDay, slot: first }
  function cancelStroke() { stroke.current = undefined; setPreview(undefined) }
  useEffect(() => {
    window.addEventListener('blur', cancelStroke)
    return () => window.removeEventListener('blur', cancelStroke)
  }, [])
  useEffect(() => {
    cancelStroke()
  }, [disabled, week, band, ranges])
  useEffect(() => {
    if (!focusedRange) return
    const actual = Date.parse(focusedRange.startAt)
    const date = dateOf(actual), hour = (actual - dayStart(date)) / (2 * halfHour)
    const priorEvening = hour < 6 && dayStart(date) - dayLength >= start
    const anchor = priorEvening ? dateOf(dayStart(date) - dayLength) : date
    const monday = dayStart(mondayFor(anchor))
    const cell = { day: (dayStart(anchor) - monday) / dayLength, slot: Math.floor(hour * 2) + (priorEvening ? 48 : 0) }
    setWeek(monday); setBand(priorEvening || hour >= 18 ? 'evening' : hour < 6 ? 'morning' : 'daytime'); setFocus(cell)
    const frame = requestAnimationFrame(() => {
      const target = table.current?.querySelector<HTMLButtonElement>(`[data-day="${cell.day}"][data-slot="${cell.slot}"]`)
      target?.scrollIntoView({ block: 'center', inline: 'nearest' })
      if (target && !target.disabled) target.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [focusedRange, start])

  function includes(list: readonly AvailabilityRange[], iso: string) {
    return list.some(r => r.startAt <= iso && iso < r.endAt)
  }
  function strokeIntervals(mark: Stroke) {
    const intervals: AvailabilityRange[] = []
    for (let day = Math.min(mark.origin.day, mark.end.day); day <= Math.max(mark.origin.day, mark.end.day); day++) {
      const anchor = week + day * dayLength
      if (anchor + dayLength <= start || anchor >= end) continue
      const low = Math.max(start, cellStart({ day, slot: Math.min(mark.origin.slot, mark.end.slot) }))
      const high = Math.min(end, cellStart({ day, slot: Math.max(mark.origin.slot, mark.end.slot) + 1 }))
      if (low < high) intervals.push({ startAt: new Date(low).toISOString(), endAt: new Date(high).toISOString() })
    }
    return intervals
  }
  function apply(mark: Stroke) {
    cancelStroke()
    if (disabled || mark.base !== ranges) return
    if (mark.erase && mark.origin.day === mark.end.day && mark.origin.slot === mark.end.slot) {
      const instant = new Date(cellStart(mark.origin)).toISOString()
      const range = ranges.find(item => item.startAt <= instant && instant < item.endAt)
      const anchor = table.current?.querySelector<HTMLButtonElement>(`[data-day="${mark.origin.day}"][data-slot="${mark.origin.slot}"]`)
      if (range && anchor) onInspect(range, anchor, { startAt: instant, endAt: new Date(cellStart(mark.origin) + halfHour).toISOString() })
      return
    }
    const next = paintRanges(ranges, strokeIntervals(mark), mark.erase)
    onChange(next)
  }
  function begin(cell: Cell, e: PointerEvent<HTMLButtonElement>) {
    if (disabled || !e.isPrimary || e.button !== 0 || !table.current) return
    e.preventDefault(); e.currentTarget.focus({ preventScroll: true })
    cursor.current = { x: e.clientX, y: e.clientY }
    const mark = { origin: cell, end: cell, pointer: e.pointerId, base: ranges, erase: includes(ranges, new Date(cellStart(cell)).toISOString()) }
    stroke.current = mark; setPreview(mark); table.current.setPointerCapture(e.pointerId)
  }
  function track(e: PointerEvent<HTMLTableElement>, finish = false) {
    const mark = stroke.current
    if (!mark || e.pointerId !== mark.pointer) return
    const over = rootCell(e.currentTarget, document.elementFromPoint(e.clientX, e.clientY))
    const next = over ? { ...mark, end: over } : mark
    if (finish) return apply(next)
    cursor.current = { x: e.clientX, y: e.clientY }
    if (next.end.day !== mark.end.day || next.end.slot !== mark.end.slot) { stroke.current = next; setPreview(next) }
    else if (hint.current) positionHint(hint.current, cursor.current)
  }
  function keyMove(e: KeyboardEvent<HTMLTableElement>) {
    if (e.key === 'Escape') { cancelStroke(); return }
    const cell = rootCell(e.currentTarget, e.target as Element)
    if (!cell) return
    const next = { ...cell }
    switch (e.key) {
      case 'ArrowRight': next.day++; break
      case 'ArrowLeft': next.day--; break
      case 'ArrowDown': next.slot++; break
      case 'ArrowUp': next.slot--; break
      default: return
    }
    e.preventDefault()
    if (valid(next)) e.currentTarget.querySelector<HTMLButtonElement>(`[data-day="${next.day}"][data-slot="${next.slot}"]`)?.focus()
  }
  const previewIntervals = preview ? strokeIntervals(preview) : []
  const showingStroke = preview && (!preview.erase || preview.origin.day !== preview.end.day || preview.origin.slot !== preview.end.slot)
  const displayedRanges = showingStroke ? paintRanges(ranges, previewIntervals, preview.erase) : ranges
  return <section className="week-paint" aria-label={singleDay ? '하루 시간 칠하기' : '주간 시간 칠하기'}>
    <div className="week-paint-toolbar">
      <div className="week-paint-week">
        {singleDay ? <strong>{dateOf(start)} ({kstWeekday.format(start)})</strong> : <>
        <Button compact variant="ghost" aria-label="이전 주" disabled={week <= dayStart(mondayFor(dateOf(start)))} onClick={() => setWeek(week - 7 * dayLength)}><Icon name="chevron-left" size={16} /></Button>
        <strong>{dates[0]!.slice(5).replace('-', '/')} – {dates[6]!.slice(5).replace('-', '/')}</strong>
        <Button compact variant="ghost" aria-label="다음 주" disabled={week + 7 * dayLength >= end} onClick={() => setWeek(week + 7 * dayLength)}><Icon name="chevron-right" size={16} /></Button></>}
      </div>
      <label className="week-paint-band">한국 시간 <select className="field-input" aria-label="표시할 시간대" value={band} onChange={e => setBand(e.target.value as Band)}>
        <option value="afternoon">정오 12:00 – 자정 00:00</option>
        <option value="evening">{singleDay ? '저녁 18시 – 자정 00시' : '저녁 18시 – 다음 날 06시'}</option><option value="morning">새벽 00시 – 06시</option><option value="daytime">낮 06시 – 18시</option>
      </select></label>
    </div>
    <p className="support-text">빈 칸에서 드래그해 칠합니다. 칠한 칸을 누르면 구간 상세가 열리고, 드래그하면 지나간 칸을 지웁니다.</p>
    <div className="week-paint-scroll">
      <table ref={table} aria-label={singleDay ? '30분 단위 일간 시간표' : '30분 단위 주간 시간표'} onPointerMove={e => track(e)} onPointerUp={e => track(e, true)} onLostPointerCapture={cancelStroke} onPointerCancel={cancelStroke} onKeyDown={keyMove}>
        <thead><tr><th scope="col">시간</th>{dayIndexes.map(i => <th key={i} scope="col">{weekdays[i]} {Number(dates[i]!.slice(8))}</th>)}</tr></thead>
        <tbody>{rows.map(slot => <Fragment key={slot}>
          {slot === 48 ? <tr className="week-paint-midnight"><th colSpan={8}>다음 날 새벽</th></tr> : null}
          <tr><th scope="row">{clock(slot)}</th>{dayIndexes.map(day => {
            const cell = { day, slot }, stamp = new Date(cellStart(cell)).toISOString()
            const mine = includes(ranges, stamp), common = includes(commonWindows, stamp)
            const editable = valid(cell)
            const painted = preview ? includes(displayedRanges, stamp) : mine
            const startsRange = painted && !includes(displayedRanges, new Date(cellStart(cell) - halfHour).toISOString())
            return <td key={day}><button type="button" data-day={day} data-slot={slot} data-painted={painted} data-common={common}
              data-located={disabled && common && focus?.day === day && focus.slot === slot}
              aria-describedby={preview?.origin.day === day && preview.origin.slot === slot ? hintId : undefined}
              aria-label={`${dates[slot >= 48 ? day + 1 : day]} ${clock(slot)}${common ? ' 전원 공통' : ''}`} aria-pressed={mine} disabled={disabled || !editable}
              tabIndex={tabCell.day === day && tabCell.slot === slot ? 0 : -1} onFocus={() => setFocus(cell)} onPointerDown={e => begin(cell, e)}
              onClick={e => { if (e.detail === 0) apply({ origin: cell, end: cell, erase: mine, pointer: -1, base: ranges }) }}
            >{startsRange ? '✓' : null}</button></td>
          })}</tr>
        </Fragment>)}</tbody>
      </table>
    </div>
    {showingStroke && <div className="week-paint-hint" role="tooltip" ref={hint} id={hintId}>
      {preview.erase && <strong>지울 범위</strong>}
      {previewIntervals.map(({ startAt, endAt }) => (
        <div key={startAt}>
          {hintTime(startAt)} → {hintTime(endAt)} · {durationLabel((Date.parse(endAt) - Date.parse(startAt)) / 60_000)}
        </div>
      ))}
    </div>}
  </section>
}
