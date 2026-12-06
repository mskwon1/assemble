import { useId } from 'react'
import { Icon, type IconName } from '../ui/icon'
import type { PeriodPickerProps } from './period-picker'

export function ChoiceCard({ group, label, description, icon, value, checked, onSelect }: {
  readonly group: string
  readonly label: string
  readonly description: string
  readonly icon: IconName
  readonly value: string
  readonly checked: boolean
  readonly onSelect: () => void
}) {
  const id = useId()
  return <label className="party-option">
    <input type="radio" name={group} value={value} checked={checked} tabIndex={checked ? 0 : -1} onChange={onSelect}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} />
    <Icon name={icon} size={21} />
    <span className="party-option__text">
      <strong id={`${id}-title`}>{label}</strong>
      <span id={`${id}-description`}>{description}</span>
    </span>
    <span className="party-option__check" aria-hidden="true">{checked && <Icon name="check" size={14} viewBox="0 -0.5 24 24" />}</span>
  </label>
}

const periodUnits = [
  { value: 'day', label: '일 단위', description: '고른 하루 안에서 조율' },
  { value: 'week', label: '주 단위', description: '선택한 주 안에서 조율' },
  { value: 'month', label: '월 단위', description: '선택한 달 안에서 조율' },
] as const

export function PeriodUnitCards({ group, value, onChange }: {
  readonly group: string
  readonly value: PeriodPickerProps['kind'] | 'undecided'
  readonly onChange: (kind: PeriodPickerProps['kind']) => void
}) {
  return periodUnits.map(unit => <ChoiceCard key={unit.value} group={group} icon="calendar"
    value={unit.value} label={unit.label} description={unit.description}
    checked={value === unit.value} onSelect={() => onChange(unit.value)} />)
}
