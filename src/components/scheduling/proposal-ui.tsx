import { useEffect, useState } from 'react'
import {
  fromKstDateTime,
  toKstDateTime,
  type AvailabilityRange,
} from './availability-editor'
import { Button } from '../ui/button'
import { Field } from '../ui/field'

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
    <div><dt>플레이 시간</dt><dd>{durationMinutes}분</dd></div>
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
  if (!endAt) return false
  return candidate.startAt <= fromKstDateTime(startAt)! && endAt <= candidate.endAt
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
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (commonWindows.length === 0) {
      setStartAt('')
      return
    }
    setStartAt((current) => current || toKstDateTime(commonWindows[0]!.startAt))
  }, [commonWindows])

  const endAt = endsAt(startAt, durationMinutes)
  const valid = commonWindows.some((candidate) =>
    candidateContains(candidate, startAt, durationMinutes),
  )

  function submit() {
    if (!startAt || !valid) {
      setError('전원 공통 시간 안의 30분 단위 시작 시간을 선택해 주세요.')
      return
    }
    setError(undefined)
    onPropose(fromKstDateTime(startAt)!)
  }

  return (
    <section className="proposal-candidate-form stack-small">
      <h2 className="section-title">일정 제안</h2>
      <p className="support-text">
        전원 공통 시간 안에서 시작을 고르면 플레이 시간은 {durationMinutes}분으로
        고정돼요.
      </p>
      {commonWindows.length === 0 ? (
        <p className="support-text">제안할 공통 시간이 없어요.</p>
      ) : (
        <>
          <ul className="proposal-candidate-list" aria-label="제안 가능한 공통 시간">
            {commonWindows.map((candidate) => (
              <li key={candidate.startAt}>
                <Button
                  compact
                  disabled={disabled}
                  onClick={() => {
                    setError(undefined)
                    setStartAt(toKstDateTime(candidate.startAt))
                  }}
                  variant="ghost"
                >
                  {kstDateTimeLabel(candidate.startAt)}부터
                </Button>
              </li>
            ))}
          </ul>
          <Field
            disabled={disabled}
            error={error}
            label="제안 시간 (한국 시간)"
            onChange={(event) => setStartAt(event.target.value)}
            step="1800"
            type="datetime-local"
            value={startAt}
          />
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
