import { useId } from 'react'
import { DatePicker } from './date-picker'
import { joinDateTime, splitDateTime } from './date-utils'
import { TimePicker } from './time-picker'

export type DateTimePickerProps = {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly hint?: string
  readonly min?: string
  readonly max?: string
}

export function DateTimePicker({ disabled, error, hint, label, max, min, onChange, value }: DateTimePickerProps) {
  const errorId = useId()
  const { date, time } = splitDateTime(value)
  const minDate = splitDateTime(min ?? '').date
  const maxDate = splitDateTime(max ?? '').date
  return <fieldset className="date-time-picker"><legend>{label}</legend>
    <div className="date-time-picker__controls">
      <DatePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label={`${label} 날짜`} max={maxDate || undefined} min={minDate || undefined} onChange={(next) => onChange(joinDateTime(next, time))} value={date} />
      <TimePicker describedBy={error ? errorId : undefined} disabled={disabled} invalid={Boolean(error)} label={`${label} 시각`} onChange={(next) => onChange(joinDateTime(date, next))} value={time} />
    </div>
    {error ? <p className="field-error" id={errorId} role="alert">{error}</p> : hint ? <p className="field-help">{hint}</p> : null}
  </fieldset>
}
