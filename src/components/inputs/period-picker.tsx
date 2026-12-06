import { parseDate } from '@internationalized/date'
import { useEffect, useState } from 'react'
import { Button } from '../ui/button'
import { DatePicker } from './date-picker'
import { Icon } from '../ui/icon'
import { isDate, mondayFor, monthFor, nextDate, weekRange } from './date-utils'

export type PeriodPickerProps = {
  readonly kind: 'day' | 'week' | 'month'
  readonly value: string
  readonly onChange: (value: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly min?: string
  readonly label?: string
}

function weekDescription(value: string) {
  if (!isDate(value)) return '날짜를 선택하면 해당 주의 월요일부터 일요일까지를 플레이 기간으로 정합니다.'
  const { monday, sunday } = weekRange(value)
  const start = parseDate(monday)
  const end = parseDate(sunday)
  const endYear = start.year === end.year ? '' : `${end.year}년 `
  return `선택한 기간: ${start.year}년 ${start.month}월 ${start.day}일 (월) ~ ${endYear}${end.month}월 ${end.day}일 (일)`
}

function kstToday(): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function PeriodPicker({ disabled = false, error, kind, label = kind === 'day' ? '플레이 날짜' : kind === 'week' ? '플레이 주' : '플레이 월', min, onChange, value }: PeriodPickerProps) {
  const [pickedDate, setPickedDate] = useState(value)
  const dateValue = mondayFor(pickedDate) === value ? pickedDate : value
  const selectDate = (next: string) => {
    setPickedDate(next)
    onChange(mondayFor(next))
  }
  const quick = (offset: number) => {
    const today = new Date(`${kstToday()}T00:00:00.000Z`)
    if (kind === 'week') {
      today.setUTCDate(today.getUTCDate() + offset * 7)
      selectDate(mondayFor(today.toISOString().slice(0, 10)))
    } else {
      today.setUTCDate(1)
      today.setUTCMonth(today.getUTCMonth() + offset)
      onChange(monthFor(today.toISOString().slice(0, 10)))
    }
  }
  const valueYear = Number((/^\d{4}/.exec(value) ?? /^\d{4}/.exec(min ?? '') ?? ['1970'])[0])
  const [visibleYear, setVisibleYear] = useState(valueYear)
  useEffect(() => setVisibleYear(valueYear), [valueYear])
  if (kind === 'day') return <div className="period-picker stack-small">
    <div className="preset-list" aria-label={label + ' 빠른 선택'}>
      <Button compact disabled={disabled} onClick={() => onChange(kstToday())} variant="secondary">오늘</Button>
      <Button compact disabled={disabled} onClick={() => onChange(nextDate(kstToday()))} variant="secondary">내일</Button>
    </div>
    <DatePicker disabled={disabled} error={error} label={label} min={min ?? kstToday()} onChange={onChange} value={value} />
  </div>
  return <div className="period-picker stack-small">
    <div className="preset-list" aria-label={`${label} 빠른 선택`}><Button compact disabled={disabled} onClick={() => quick(0)} variant="secondary">이번 {kind === 'week' ? '주' : '달'}</Button><Button compact disabled={disabled} onClick={() => quick(1)} variant="secondary">다음 {kind === 'week' ? '주' : '달'}</Button></div>
    {kind === 'week' ? (
      <DatePicker week disabled={disabled} error={error} hint={weekDescription(value)} label={label} min={min} onChange={selectDate} value={dateValue} />
    ) : <fieldset className="month-picker"><legend>{label}</legend><div className="month-picker__year"><Button aria-label="이전 해" compact disabled={disabled} onClick={() => setVisibleYear((year) => year - 1)} variant="secondary"><Icon name="chevron-left" /></Button><strong>{visibleYear}년</strong><Button aria-label="다음 해" compact disabled={disabled} onClick={() => setVisibleYear((year) => year + 1)} variant="secondary"><Icon name="chevron-right" /></Button></div><div className="month-picker__grid" aria-label={`${visibleYear}년 월 선택`}>{Array.from({ length: 12 }, (_, index) => { const month = `${visibleYear}-${String(index + 1).padStart(2, '0')}`; return <Button aria-pressed={value === month} compact disabled={disabled || Boolean(min && month < min.slice(0, 7))} key={month} onClick={() => onChange(month)} variant={value === month ? 'primary' : 'secondary'}>{index + 1}월</Button> })}</div>{error ? <p className="field-error">{error}</p> : <p className="field-help">연도를 바꾼 뒤 플레이할 달을 선택하십시오.</p>}</fieldset>}
  </div>
}
