import { useId } from 'react'
import { Button } from '../ui/button'

type SharedNumberProps = {
  readonly label: string
  readonly value: number | ''
  readonly onChange: (value: number | '') => void
  readonly min?: number
  readonly max?: number
  readonly disabled?: boolean
  readonly error?: string
  readonly name?: string
}

export function ParticipantCountField({ disabled = false, error, label, max, min = 1, name, onChange, value }: SharedNumberProps) {
  const id = useId()
  const errorId = error ? `${id}-error` : undefined
  const change = (amount: number) => {
    const next = Math.max(min, Math.min(max ?? Infinity, (typeof value === 'number' ? value : min) + amount))
    onChange(next)
  }
  return <div className="field number-stepper">
    <label className="field-label" htmlFor={id}>{label}</label>
    <span className="number-stepper__controls">
      <Button aria-label={`${label} 줄이기`} compact disabled={disabled || value === '' || value <= min} onClick={() => change(-1)} variant="secondary">−</Button>
      <input aria-describedby={errorId} aria-invalid={Boolean(error)} className="field-input" disabled={disabled} id={id} max={max} min={min} name={name} onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))} type="number" value={value} />
      <Button aria-label={`${label} 늘리기`} compact disabled={disabled || (max !== undefined && typeof value === 'number' && value >= max)} onClick={() => change(1)} variant="secondary">+</Button>
    </span>
    {error ? <span className="field-error" id={errorId}>{error}</span> : null}
  </div>
}

export function DurationPicker({ disabled = false, error, label = '필요한 플레이 시간', name, onChange, value }: Omit<SharedNumberProps, 'min'>) {
  const id = useId()
  const errorId = error ? `${id}-error` : undefined
  return <fieldset className="duration-picker"><legend>{label}</legend>
    <div className="preset-list" aria-label={`${label} 빠른 선택`}>
      {[60, 90, 120, 180].map((minutes) => <Button aria-pressed={value === minutes} compact disabled={disabled} key={minutes} onClick={() => onChange(minutes)} variant={value === minutes ? 'primary' : 'secondary'}>{minutes < 60 ? `${minutes}분` : minutes % 60 === 0 ? `${minutes / 60}시간` : `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`}</Button>)}
    </div>
    <label className="field" htmlFor={id}><span className="field-label">직접 입력 (분)</span><input aria-describedby={errorId} aria-invalid={Boolean(error)} className="field-input" disabled={disabled} id={id} min="30" name={name} onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))} step="30" type="number" value={value} /></label>
    {error ? <p className="field-error" id={errorId}>{error}</p> : <p className="field-help">30분 단위로 입력해 주세요.</p>}
  </fieldset>
}
