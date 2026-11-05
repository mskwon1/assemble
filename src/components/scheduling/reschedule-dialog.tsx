import { useEffect, useRef, useState } from 'react'
import { fromKstDateTime, toKstDateTime } from './availability-editor'
import { scheduleDateTimeLabel, ScheduleTimeFacts } from './proposal-ui'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'
import { Field } from '../ui/field'
import { rescheduleEvent } from '../../server/proposals.functions'

type FinalSchedule = {
  readonly proposalId: string
  readonly startsAt: string
  readonly endsAt: string
}

type Period = {
  readonly startsAt: string
  readonly endsAt: string
}

function calculatedEnd(startAt: string, durationMinutes: number): string | undefined {
  const start = fromKstDateTime(startAt)
  if (!start) return undefined
  return new Date(new Date(start).getTime() + durationMinutes * 60_000).toISOString()
}

function inputError({ durationMinutes, finalSchedule, period, startAt }: {
  readonly durationMinutes: number
  readonly finalSchedule: FinalSchedule
  readonly period: Period
  readonly startAt: string
}): string | undefined {
  const parsed = fromKstDateTime(startAt)
  const endsAt = calculatedEnd(startAt, durationMinutes)
  if (!parsed || !endsAt) return '실제 날짜와 시간을 한국 시간으로 입력해 주세요.'
  if (new Date(parsed).getTime() % 1_800_000 !== 0) return '시작 시간은 30분 단위여야 해요.'
  if (new Date(parsed) <= new Date()) return '새 시작 시간은 미래여야 해요.'
  if (parsed === finalSchedule.startsAt) return '현재 확정 시간과 다른 시간을 선택해 주세요.'
  if (parsed < period.startsAt || endsAt > period.endsAt) return '플레이 종료까지 모집 기간 안에 들어와야 해요.'
  return undefined
}

function expectedDeadline(startAt: string): string | undefined {
  const start = fromKstDateTime(startAt)
  if (!start) return undefined
  return new Date(Math.min(Date.now() + 24 * 60 * 60 * 1_000, new Date(start).getTime())).toISOString()
}

export function RescheduleDialog({
  disabled,
  durationMinutes,
  eventId,
  finalSchedule,
  onPendingChange,
  period,
}: {
  readonly disabled: boolean
  readonly durationMinutes: number
  readonly eventId: string
  readonly finalSchedule: FinalSchedule
  readonly onPendingChange: (pending: boolean) => void
  readonly period: Period
}) {
  const [open, setOpen] = useState(false)
  const [startAt, setStartAt] = useState('')
  const [error, setError] = useState<string>()
  const [refreshRecommended, setRefreshRecommended] = useState(false)
  const [pending, setPending] = useState(false)
  const command = useRef<{ readonly id: string; readonly payload: string } | undefined>(undefined)
  const endsAt = calculatedEnd(startAt, durationMinutes)
  const deadlineAt = expectedDeadline(startAt)

  useEffect(() => {
    if (!open || startAt) return
    setStartAt(toKstDateTime(finalSchedule.startsAt))
  }, [finalSchedule.startsAt, open, startAt])

  function close(nextOpen: boolean) {
    if (!pending) setOpen(nextOpen)
  }

  function changeStart(value: string) {
    command.current = undefined
    setError(undefined)
    setRefreshRecommended(false)
    setStartAt(value)
  }

  async function submit() {
    const nextError = inputError({ durationMinutes, finalSchedule, period, startAt })
    if (nextError) {
      setError(nextError)
      return
    }

    const nextStartAt = fromKstDateTime(startAt)!
    const payload = JSON.stringify({ proposalId: finalSchedule.proposalId, startAt: nextStartAt })
    if (command.current?.payload !== payload) command.current = { id: crypto.randomUUID(), payload }
    setError(undefined)
    setPending(true)
    onPendingChange(true)
    try {
      const response = await rescheduleEvent({
        data: {
          commandId: command.current.id,
          eventId,
          proposalId: finalSchedule.proposalId,
          startAt: nextStartAt,
        },
      })
      if (!response.ok) {
        setError(response.message)
        setRefreshRecommended(true)
        return
      }
      if (response.value.phase !== 'proposed' && response.value.phase !== 'final') {
        setError('일정 변경 결과를 확인하지 못했어요. 최신 상태를 확인해 주세요.')
        return
      }
      window.location.assign(`/parties/${response.value.eventId}/proposals/${response.value.proposalId}`)
    } catch {
      setError('네트워크 연결을 확인한 뒤 다시 시도해 주세요. 같은 요청으로 다시 시도합니다.')
      setRefreshRecommended(true)
    } finally {
      setPending(false)
      onPendingChange(false)
    }
  }

  return (
    <Dialog onOpenChange={close} open={open}>
      <Button disabled={disabled || pending} onClick={() => setOpen(true)} variant="secondary">
        확정 시간 변경
      </Button>
      <DialogContent>
        <DialogTitle className="section-title">확정 시간 변경</DialogTitle>
        <DialogDescription className="support-text">
          추가 모집을 닫고 변경한 시간에 다시 동의를 받아요. 이전 확정 일정은 캘린더에서 내려가요.
        </DialogDescription>
        <dl className="proposal-summary">
          <div><dt>현재 확정 일정</dt><dd>변경 전 일정이에요.</dd></div>
          <ScheduleTimeFacts
            durationMinutes={durationMinutes}
            endsAt={finalSchedule.endsAt}
            startsAt={finalSchedule.startsAt}
          />
        </dl>
        <Field
          disabled={pending}
          error={error}
          label="새 시작 시간 (한국 시간)"
          onChange={(event) => changeStart(event.target.value)}
          step="1800"
          type="datetime-local"
          value={startAt}
        />
        {error && refreshRecommended ? <p className="support-text">현재 일정이 바뀌었을 수 있어요. <a href={`/parties/${eventId}`}>최신 상태 새로고침</a></p> : null}
        {endsAt && deadlineAt ? (
          <dl className="proposal-summary">
            <div><dt>변경할 일정</dt><dd>새 시간으로 다시 동의를 받아요.</dd></div>
            <ScheduleTimeFacts
              durationMinutes={durationMinutes}
              endsAt={endsAt}
              startsAt={fromKstDateTime(startAt)!}
            />
            <div>
              <dt>응답 기한</dt>
              <dd>{scheduleDateTimeLabel(deadlineAt)} (제출 시점 예상)</dd>
            </div>
          </dl>
        ) : null}
        <p className="support-text">
          방장 자신의 동의가 포함되고, 현재 참가한 다른 사람도 모두 새 시간에 동의해야 해요.
        </p>
        <div className="dialog-actions">
          <Button disabled={pending} onClick={() => setOpen(false)} variant="secondary">돌아가기</Button>
          <Button disabled={pending} onClick={() => void submit()}>
            {pending ? '변경 중' : '변경하고 다시 동의받기'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
