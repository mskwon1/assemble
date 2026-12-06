import { useRef, useState, type ReactNode } from 'react'
import { PeriodPicker } from '../inputs/period-picker'
import { kstPeriodDefaults } from './party-date'
import { setRecruitmentPeriod } from '../../server/events.functions'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog'

type Defaults = ReturnType<typeof kstPeriodDefaults>

export function SetPeriodDialog({
  trigger,
  closed,
  defaults,
  disabled,
  eventId,
}: {
  readonly trigger?: ReactNode
  readonly closed: boolean
  readonly defaults: Defaults
  readonly disabled: boolean
  readonly eventId: string
}) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'day' | 'week' | 'month'>('week')
  const [day, setDay] = useState(defaults.today)
  const [week, setWeek] = useState(defaults.monday)
  const [month, setMonth] = useState(`${defaults.year}-${String(defaults.month).padStart(2, '0')}`)
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)
  const command = useRef<{ readonly id: string; readonly payload: string } | undefined>(undefined)

  const minMonth = `${defaults.year}-${String(defaults.month).padStart(2, '0')}`
  const payload = kind === 'day' ? { kind: 'day' as const, date: day } : kind === 'week'
    ? { kind: 'week' as const, monday: week }
    : { kind: 'month' as const, year: Number(month.slice(0, 4)), month: Number(month.slice(5, 7)) }

  function change(next: 'day' | 'week' | 'month') {
    setKind(next)
    setError(undefined)
    command.current = undefined
  }

  function close(next: boolean) {
    if (!pending) setOpen(next)
  }

  async function submit() {
    if (kind === 'day' && (!day || day < defaults.today)) {
      setError('오늘 또는 이후의 날짜를 선택해 주십시오.')
      return
    }
    const request = JSON.stringify(payload)
    if (command.current?.payload !== request) command.current = { id: crypto.randomUUID(), payload: request }
    setPending(true)
    setError(undefined)
    try {
      const response = await setRecruitmentPeriod({ data: { commandId: command.current.id, eventId, period: payload } })
      if (!response.ok) {
        setError(response.message)
        return
      }
      window.location.reload()
    } catch {
      setError('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.')
    } finally {
      setPending(false)
    }
  }

  return <Dialog onOpenChange={close} open={open}>
    {trigger ? <button aria-label="기간 정하기" className="party-task-row" type="button" disabled={disabled} onClick={() => setOpen(true)}>{trigger}</button>
      : <Button disabled={disabled} onClick={() => setOpen(true)} variant="secondary">기간 정하기</Button>}
    {open ? <DialogContent>
      <DialogTitle className="section-title">시간 입력 기간 정하기</DialogTitle>
      <DialogDescription className="support-text">
        {closed ? '이 기간 안에서 현재 참가자 모두에게 가능한 시간을 요청합니다.' : '모집은 계속 열어 둔 채, 나중에 참가자가 입력할 시간 범위만 정합니다.'}
      </DialogDescription>
      <fieldset className="party-fieldset">
        <legend>입력 가능한 기간</legend>
        <div className="segment-control">
          <label><input checked={kind === 'day'} disabled={pending} name="set-period-kind" onChange={() => change('day')} type="radio" /> 일 단위</label>
          <label><input checked={kind === 'week'} disabled={pending} name="set-period-kind" onChange={() => change('week')} type="radio" /> 주 단위</label>
          <label><input checked={kind === 'month'} disabled={pending} name="set-period-kind" onChange={() => change('month')} type="radio" /> 월 단위</label>
        </div>
        {kind === 'day'
          ? <PeriodPicker disabled={pending} error={error} kind="day" min={defaults.today} onChange={value => { setDay(value); setError(undefined); command.current = undefined }} value={day} />
          : kind === 'week'
          ? <PeriodPicker disabled={pending} error={error} kind="week" label="시간 입력 주" min={defaults.monday} onChange={(value) => { setWeek(value); setError(undefined); command.current = undefined }} value={week} />
          : <PeriodPicker disabled={pending} error={error} kind="month" label="시간 입력 월" min={`${minMonth}-01`} onChange={(value) => { setMonth(value); setError(undefined); command.current = undefined }} value={month} />}
      </fieldset>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
      <div className="dialog-actions">
        <Button disabled={pending} onClick={() => setOpen(false)} variant="secondary">돌아가기</Button>
        <Button disabled={pending} onClick={() => void submit()}>{pending ? '저장 중' : closed ? '기간을 정하고 시간 요청 보내기' : '기간 저장'}</Button>
      </div>
    </DialogContent> : null}
  </Dialog>
}
