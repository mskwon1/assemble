import { parseDate, type CalendarDate } from '@internationalized/date'
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarHeading,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog,
  Group,
  I18nProvider,
  Label,
  Popover,
  Text,
} from 'react-aria-components'
import { useEffect, useId, useRef, useState } from 'react'
import { isDate } from './date-utils'

export type DatePickerProps = {
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  readonly disabled?: boolean
  readonly error?: string
  readonly invalid?: boolean
  readonly describedBy?: string
  readonly hint?: string
  readonly min?: string
  readonly max?: string
}

function calendarDate(value: string): CalendarDate | null {
  return isDate(value) ? parseDate(value) : null
}

function CalendarContents() {
  return <Calendar className="date-picker-calendar">
    <header className="date-picker-calendar__header">
      <AriaButton aria-label="이전 달" slot="previous" type="button">‹</AriaButton>
      <CalendarHeading />
      <AriaButton aria-label="다음 달" slot="next" type="button">›</AriaButton>
    </header>
    <CalendarGrid>
      <CalendarGridHeader>{(day) => <CalendarHeaderCell>{day}</CalendarHeaderCell>}</CalendarGridHeader>
      <CalendarGridBody>{(date) => <CalendarCell className="date-picker-calendar__cell" date={date} />}</CalendarGridBody>
    </CalendarGrid>
  </Calendar>
}

export function DatePicker({ describedBy: consumerDescribedBy, disabled = false, error, hint, invalid = false, label, max, min, onChange, value }: DatePickerProps) {
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const [portal, setPortal] = useState<Element | undefined>()
  useEffect(() => setPortal(root.current?.closest('dialog') ?? undefined), [])
  const ownDescriptionId = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const describedBy = [consumerDescribedBy, ownDescriptionId].filter(Boolean).join(' ') || undefined
  return <I18nProvider locale="ko-KR-u-ca-gregory"><AriaDatePicker
    className="date-picker"
    isDisabled={disabled}
    isInvalid={Boolean(error) || invalid}
    maxValue={calendarDate(max ?? '') ?? undefined}
    minValue={calendarDate(min ?? '') ?? undefined}
    onChange={(next) => onChange(next?.toString() ?? '')}
    ref={root}
    value={calendarDate(value) ?? null}
  >
    <Label>{label}</Label>
    <Group aria-describedby={describedBy} className="date-picker-input" aria-invalid={Boolean(error) || invalid}>
      <DateInput className="date-picker-segments">{(segment) => <DateSegment className="date-picker-segment" segment={segment} />}</DateInput>
      <AriaButton aria-label={`${label} 달력 열기`} className="date-picker-trigger">⌄</AriaButton>
    </Group>
    <Popover UNSTABLE_portalContainer={portal} className="date-picker-popover" offset={8}>
      <Dialog>{() => <CalendarContents />}</Dialog>
    </Popover>
    {error ? <Text className="field-error" id={ownDescriptionId} slot="errorMessage">{error}</Text> : hint ? <Text className="field-help" id={ownDescriptionId} slot="description">{hint}</Text> : null}
  </AriaDatePicker></I18nProvider>
}
