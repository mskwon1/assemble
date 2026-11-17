import { useEffect, useState } from 'react'
import { Button } from '../ui/button'
import { DatePicker } from './date-picker'
import { mondayFor, monthFor, weekRange } from './date-utils'

export type PeriodPickerProps = {
  readonly kind: 'week' | 'month'
  readonly value: string
  readonly onChange: (value: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly min?: string
  readonly label?: string
}

function kstToday(): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function PeriodPicker({ disabled = false, error, kind, label = kind === 'week' ? '모집 주' : '모집 월', min, onChange, value }: PeriodPickerProps) {
  const dateValue = kind === 'month' ? `${value.slice(0, 7)}-01` : value
  const normalize = kind === 'week' ? mondayFor : monthFor
  const quick = (offset: number) => {
    const today = new Date(`${kstToday()}T00:00:00.000Z`)
    if (kind === 'week') today.setUTCDate(today.getUTCDate() + offset * 7)
    else { today.setUTCDate(1); today.setUTCMonth(today.getUTCMonth() + offset) }
    onChange(normalize(today.toISOString().slice(0, 10)))
  }
  const valueYear = Number((/^\d{4}/.exec(value) ?? /^\d{4}/.exec(min ?? '') ?? ['1970'])[0])
  const [visibleYear, setVisibleYear] = useState(valueYear)
  useEffect(() => setVisibleYear(valueYear), [valueYear])
  return <div className="period-picker stack-small">
    <div className="preset-list" aria-label={`${label} 빠른 선택`}><Button compact disabled={disabled} onClick={() => quick(0)} variant="secondary">이번 {kind === 'week' ? '주' : '달'}</Button><Button compact disabled={disabled} onClick={() => quick(1)} variant="secondary">다음 {kind === 'week' ? '주' : '달'}</Button></div>
    {kind === 'week' ? <><DatePicker disabled={disabled} error={error} hint="날짜를 고르면 그 주 월요일부터 일요일까지 사용해요." label={label} min={min} onChange={(next) => onChange(normalize(next))} value={dateValue} />{/^\d{4}-\d{2}-\d{2}$/.test(value) ? <p className="field-help">선택한 기간: {weekRange(value).monday} ~ {weekRange(value).sunday}</p> : null}</> : <fieldset className="month-picker"><legend>{label}</legend><div className="month-picker__year"><Button aria-label="이전 해" compact disabled={disabled} onClick={() => setVisibleYear((year) => year - 1)} variant="secondary">‹</Button><strong>{visibleYear}년</strong><Button aria-label="다음 해" compact disabled={disabled} onClick={() => setVisibleYear((year) => year + 1)} variant="secondary">›</Button></div><div className="month-picker__grid" aria-label={`${visibleYear}년 월 선택`}>{Array.from({ length: 12 }, (_, index) => { const month = `${visibleYear}-${String(index + 1).padStart(2, '0')}`; return <Button aria-pressed={value === month} compact disabled={disabled || Boolean(min && month < min.slice(0, 7))} key={month} onClick={() => onChange(month)} variant={value === month ? 'primary' : 'secondary'}>{index + 1}월</Button> })}</div>{error ? <p className="field-error">{error}</p> : <p className="field-help">연도를 바꾼 뒤 모집할 달을 고르세요.</p>}</fieldset>}
  </div>
}
