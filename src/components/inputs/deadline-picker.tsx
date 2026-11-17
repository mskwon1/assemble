import { Button } from '../ui/button'
import { addKstHours } from './date-utils'
import { DateTimePicker, type DateTimePickerProps } from './date-time-picker'

export type DeadlinePickerProps = DateTimePickerProps

function currentKstDateTime(): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

export function DeadlinePicker({ disabled, label = '응답 기한 (한국 시간)', onChange, value, ...props }: DeadlinePickerProps) {
  return <div className="deadline-picker stack-small">
    <div className="preset-list" aria-label="응답 기한 빠른 선택">{[12, 24, 48].map((hours) => <Button compact disabled={disabled} key={hours} onClick={() => { const next = addKstHours(currentKstDateTime(), hours); if (next) onChange(next) }} variant="secondary">{hours}시간 후</Button>)}</div>
    <DateTimePicker disabled={disabled} label={label} onChange={onChange} value={value} {...props} />
  </div>
}
