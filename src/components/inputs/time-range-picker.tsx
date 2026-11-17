import { useEffect, useId, useRef, useState } from 'react'
import { DatePicker } from './date-picker'
import { addKstMinutes, isClockTime, isDate, joinDateTime, nextDate, splitDateTime } from './date-utils'
import { TimePicker } from './time-picker'

export type TimeRangePickerProps = {
  readonly start: string
  readonly end: string
  readonly onChange: (start: string, end: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly durationMinutes?: number
  readonly min?: string
  readonly max?: string
}

export function TimeRangePicker({ disabled, durationMinutes = 60, end, error, max, min, onChange, start }: TimeRangePickerProps) {
  const errorId = useId()
  const radioName = useId()
  const lastEmitted = useRef<{ end: string; start: string } | undefined>(undefined)
  const startParts = splitDateTime(start)
  const endParts = splitDateTime(end)
  const setStartDate = (date: string) => {
    const nextStart = joinDateTime(date, startParts.time)
    const nextEnd = end || (startParts.time ? addKstMinutes(nextStart, durationMinutes) ?? '' : '')
    lastEmitted.current = { end: nextEnd, start: nextStart }; onChange(nextStart, nextEnd)
  }
  const setStartTime = (time: string) => {
    const nextStart = joinDateTime(startParts.date, time)
    const nextEnd = end || (startParts.date && time ? addKstMinutes(nextStart, durationMinutes) ?? '' : '')
    lastEmitted.current = { end: nextEnd, start: nextStart }; onChange(nextStart, nextEnd)
  }
  const emitEnd = (nextEnd: string) => { lastEmitted.current = { end: nextEnd, start }; onChange(start, nextEnd) }
  const setEndDate = (date: string) => emitEnd(joinDateTime(date, endParts.time))
  const setEndTime = (time: string) => emitEnd(joinDateTime(endParts.date, time))
  const inferredEndDay = endParts.date === startParts.date ? 'same' : endParts.date === nextDate(startParts.date) ? 'next' : 'other'
  const [customEndDate, setCustomEndDate] = useState(false)
  const endDay = customEndDate ? 'other' : inferredEndDay
  useEffect(() => {
    if (lastEmitted.current?.start === start && lastEmitted.current.end === end) return
    setCustomEndDate(false)
  }, [end, inferredEndDay, start])
  const duration = isDate(startParts.date) && isDate(endParts.date) && isClockTime(startParts.time) && isClockTime(endParts.time)
    ? Math.round((new Date(`${endParts.date}T${endParts.time}:00.000Z`).getTime() - new Date(`${startParts.date}T${startParts.time}:00.000Z`).getTime()) / 60_000)
    : undefined
  const durationLabel = duration && duration > 0 ? `${Math.floor(duration / 60) ? `${Math.floor(duration / 60)}시간 ` : ''}${duration % 60 ? `${duration % 60}분` : ''}`.trim() : undefined
  return <fieldset className="time-range-picker"><legend>가능한 시간</legend>
    <div className="time-range-picker__controls">
      <DatePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label="가능한 날짜" max={splitDateTime(max ?? '').date || undefined} min={splitDateTime(min ?? '').date || undefined} onChange={setStartDate} value={startParts.date} />
      <TimePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label="시작 시각" onChange={setStartTime} value={startParts.time} />
      <div className="time-range-picker__end">
        <span className="field-label">종료 날짜</span>
        <div className="segment-control"><label><input checked={endDay === 'same'} disabled={disabled} name={radioName} onChange={() => { setCustomEndDate(false); setEndDate(startParts.date) }} type="radio" />당일</label><label><input checked={endDay === 'next'} disabled={disabled || !isDate(startParts.date)} name={radioName} onChange={() => { setCustomEndDate(false); setEndDate(nextDate(startParts.date)) }} type="radio" />다음 날</label><label><input checked={endDay === 'other'} disabled={disabled} name={radioName} onChange={() => { setCustomEndDate(true); setEndDate(endParts.date || startParts.date) }} type="radio" />다른 날짜</label></div>
        {endDay === 'other' ? <DatePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label="종료 날짜 선택" max={splitDateTime(max ?? '').date || undefined} min={splitDateTime(min ?? '').date || undefined} onChange={setEndDate} value={endParts.date} /> : null}
      </div>
      <TimePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label="종료 시각" onChange={setEndTime} value={endParts.time} />
    </div>
    {durationLabel ? <p className="field-help">{startParts.time} → {inferredEndDay === 'next' ? '다음 날 ' : inferredEndDay === 'other' ? `${endParts.date} ` : ''}{endParts.time} · {durationLabel}</p> : null}
    {error ? <p className="field-error" id={errorId} role="alert">{error}</p> : null}
  </fieldset>
}
