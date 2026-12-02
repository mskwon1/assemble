import { useEffect, useId, useRef, useState } from 'react'
import { Button as AriaButton, ComboBox, Input, Label, ListBox, ListBoxItem, Popover, Text } from 'react-aria-components'
import { Icon } from '../ui/icon'
import { halfHourTimes } from './date-utils'

export type TimePickerProps = {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly invalid?: boolean
  readonly describedBy?: string
  readonly hint?: string
  readonly options?: readonly string[]
}

export function TimePicker({ describedBy: consumerDescribedBy, disabled = false, error, hint, invalid = false, label, onChange, options = halfHourTimes, value }: TimePickerProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const ownDescriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const descriptionId = [consumerDescribedBy, ownDescriptionId].filter(Boolean).join(' ') || undefined
  const root = useRef<HTMLDivElement>(null)
  const [portal, setPortal] = useState<Element | undefined>()
  useEffect(() => setPortal(root.current?.closest('dialog') ?? undefined), [])
  return <ComboBox allowsCustomValue className="time-picker" defaultFilter={() => true} inputValue={value} isDisabled={disabled} onOpenChange={setOpen} onInputChange={onChange} onSelectionChange={(key) => { if (key) onChange(String(key)) }} ref={root} selectedKey={options.includes(value) ? value : null}>
    <Label>{label}</Label>
    <div className="time-picker__input"><Input aria-describedby={descriptionId} aria-invalid={Boolean(error) || invalid} className="field-input" id={id} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false) } }} placeholder="HH:mm" /><AriaButton aria-label={`${label} 시간 목록 열기`} className="time-picker__trigger" type="button"><Icon name="chevron-down" size={16} /></AriaButton></div>
    <Popover UNSTABLE_portalContainer={portal} className="time-picker-popover"><ListBox aria-label={`${label} 시간 목록`} className="time-picker-options">{options.map((time) => <ListBoxItem id={time} key={time} textValue={time}>{time}</ListBoxItem>)}</ListBox></Popover>
    {error ? <Text className="field-error" id={ownDescriptionId} slot="errorMessage">{error}</Text> : hint ? <Text className="field-help" id={ownDescriptionId} slot="description">{hint}</Text> : null}
  </ComboBox>
}
