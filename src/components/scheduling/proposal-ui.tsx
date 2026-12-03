import { toKstDateTime } from '../inputs/date-utils'
import { durationLabel } from '../../modules/events/availability-duration'

export type ProposalSchedule = {
  readonly deadlineAt: string
  readonly endsAt: string
  readonly startsAt: string
}

export function kstDateTimeLabel(value: string): string {
  return toKstDateTime(value).replace('T', ' ')
}

const koreanSchedule = new Intl.DateTimeFormat('ko-KR', {
  day: 'numeric',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
  month: 'long',
  timeZone: 'Asia/Seoul',
  weekday: 'short',
  year: 'numeric',
})

export function scheduleDateTimeLabel(value: string): string {
  return `${koreanSchedule.format(new Date(value))} (한국 시간)`
}

export function ScheduleTimeFacts({
  durationMinutes,
  endsAt,
  startsAt,
}: {
  readonly durationMinutes: number
  readonly endsAt: string
  readonly startsAt: string
}) {
  return <>
    <div><dt>시작</dt><dd>{scheduleDateTimeLabel(startsAt)}</dd></div>
    <div><dt>종료</dt><dd>{scheduleDateTimeLabel(endsAt)}</dd></div>
    <div><dt>플레이 시간</dt><dd>{durationLabel(durationMinutes)}</dd></div>
  </>
}

export function ProposalScheduleSummary({
  durationMinutes,
  schedule,
}: {
  readonly durationMinutes: number
  readonly schedule: ProposalSchedule
}) {
  return (
    <dl className="proposal-summary">
      <ScheduleTimeFacts durationMinutes={durationMinutes} endsAt={schedule.endsAt} startsAt={schedule.startsAt} />
      <div>
        <dt>응답 기한</dt>
        <dd>{kstDateTimeLabel(schedule.deadlineAt)}</dd>
      </div>
    </dl>
  )
}

export function ResponseProgress({
  agreedCount,
  requiredCount,
}: {
  readonly agreedCount: number
  readonly requiredCount: number
}) {
  return (
    <p className="response-progress" aria-live="polite">
      {requiredCount}명 중 {agreedCount}명 동의
    </p>
  )
}
