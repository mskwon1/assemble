import { useEffect, useState } from 'react'
import {
  fromKstDateTime,
  toKstDateTime,
  type AvailabilityRange,
} from './availability-editor'
import { DatePicker } from '../inputs/date-picker'
import { halfHourTimes } from '../inputs/date-utils'
import { TimePicker } from '../inputs/time-picker'
import { durationLabel } from '../../modules/events/availability-duration'
import { Button } from '../ui/button'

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

function endsAt(startAt: string, durationMinutes: number): string | undefined {
  const start = fromKstDateTime(startAt)
  if (!start) return undefined
  return new Date(
    new Date(start).getTime() + durationMinutes * 60_000,
  ).toISOString()
}

function candidateContains(
  candidate: AvailabilityRange,
  startAt: string,
  durationMinutes: number,
): boolean {
  const endAt = endsAt(startAt, durationMinutes)
  const parsed = fromKstDateTime(startAt)
  if (!endAt || !parsed || new Date(parsed).getTime() % 1_800_000 !== 0) return false
  return candidate.startAt <= parsed && endAt <= candidate.endAt
}

export function candidateTimesForDate(candidate: AvailabilityRange, date: string, durationMinutes: number): readonly string[] {
  return halfHourTimes.filter((time) => candidateContains(candidate, `${date}T${time}`, durationMinutes))
}

export function ProposalCandidateForm({
  commonWindows,
  disabled,
  durationMinutes,
  onPropose,
}: {
  readonly commonWindows: readonly AvailabilityRange[]
  readonly disabled: boolean
  readonly durationMinutes: number
  readonly onPropose: (startAt: string) => void
}) {
  const [startAt, setStartAt] = useState('')
  const [selectedWindow, setSelectedWindow] = useState(0)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (commonWindows.length === 0) {
      setStartAt('')
      return
    }
    setSelectedWindow((current) => Math.min(current, commonWindows.length - 1))
    setStartAt((current) => commonWindows.some((candidate) => candidateContains(candidate, current, durationMinutes)) ? current : toKstDateTime(commonWindows[0]!.startAt))
  }, [commonWindows, durationMinutes])

  const endAt = endsAt(startAt, durationMinutes)
  const valid = commonWindows.some((candidate) =>
    candidateContains(candidate, startAt, durationMinutes),
  )
  const selected = commonWindows[selectedWindow]
  const selectedDate = startAt.slice(0, 10)
  const selectedTime = startAt.slice(11)
  const latestStart = selected && new Date(new Date(selected.endAt).getTime() - durationMinutes * 60_000).toISOString()
  const selectedMin = selected ? toKstDateTime(selected.startAt).slice(0, 10) : undefined
  const selectedMax = latestStart ? toKstDateTime(latestStart).slice(0, 10) : undefined
  const times = selected && selectedDate ? candidateTimesForDate(selected, selectedDate, durationMinutes) : []

  function submit() {
    if (!startAt || !valid) {
      setError('전원 공통 시간 안의 30분 단위 시작 시간을 선택하십시오.')
      return
    }
    setError(undefined)
    onPropose(fromKstDateTime(startAt)!)
  }

  return (
    <section className="proposal-candidate-form stack-small">
      <h2 className="section-title">일정 제안</h2>
      <p className="support-text">
        전원 공통 시간 안에서 시작을 고르면 플레이 시간은 {durationLabel(durationMinutes)}으로
        고정됩니다.
      </p>
      {commonWindows.length === 0 ? (
        <p className="support-text">제안할 공통 시간이 없습니다.</p>
      ) : (
        <>
          <ul className="proposal-candidate-list" aria-label="제안 가능한 공통 시간">
            {commonWindows.map((candidate, index) => (
              <li key={candidate.startAt}>
                <Button
                  compact
                  disabled={disabled}
                  onClick={() => {
                    setError(undefined)
                    setSelectedWindow(index)
                    setStartAt(toKstDateTime(candidate.startAt))
                  }}
                  variant="ghost"
                >
                  {kstDateTimeLabel(candidate.startAt)}부터
                </Button>
              </li>
            ))}
          </ul>
          {selected ? <div className="field-grid"><DatePicker disabled={disabled} error={error} label="제안 날짜 (한국 시간)" max={selectedMax} min={selectedMin} onChange={(date) => { setError(undefined); setStartAt(`${date}T${candidateTimesForDate(selected, date, durationMinutes)[0] ?? ''}`) }} value={selectedDate} /><TimePicker disabled={disabled} error={error} hint="공통 시간 안의 30분 단위 시작만 선택하십시오." label="제안 시각 (한국 시간)" onChange={(time) => { setError(undefined); setStartAt(`${selectedDate}T${time}`) }} options={times} value={selectedTime} /></div> : null}
          {endAt ? (
            <p className="support-text">
              종료: {kstDateTimeLabel(endAt)}
            </p>
          ) : null}
          <Button disabled={disabled} onClick={submit}>
            이 시간으로 제안
          </Button>
        </>
      )}
    </section>
  )
}
