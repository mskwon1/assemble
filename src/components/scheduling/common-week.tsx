import { Fragment, useMemo, useState, type CSSProperties } from 'react'
import { halfHourTimes, mondayFor, nextDate, toKstDateTime } from '../inputs/date-utils'
import { Button } from '../ui/button'
import { Icon } from '../ui/icon'
import type { AvailabilityRange } from './availability-editor'
import { durationLabel } from '../../modules/events/availability-duration'

const halfHour = 30 * 60_000
const weekdays = ['월', '화', '수', '목', '금', '토', '일']
const scheduleDate = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' })

function weekSlots(windows: readonly AvailabilityRange[], duration: number) {
  type Slot = { start: number; canStart: boolean }
  const weeks = new Map<string, Map<string, Slot>>()
  for (const window of windows) {
    const end = Date.parse(window.endAt)
    for (let start = Date.parse(window.startAt); start < end; start += halfHour) {
      const local = toKstDateTime(new Date(start).toISOString())
      const monday = mondayFor(local.slice(0, 10))
      const slots = weeks.get(monday) ?? new Map<string, Slot>()
      slots.set(local, { start, canStart: start + duration * 60_000 <= end })
      weeks.set(monday, slots)
    }
  }
  return weeks
}

type Props = {
  singleDate?: string
  windows: readonly AvailabilityRange[]
  duration: number
  members: number
  canPropose: boolean
  disabled: boolean
  selected?: string
  onPick: (iso: string) => void
  onPersonal: () => void
}

export function CommonWeek({ singleDate, windows, duration, members, canPropose, disabled, selected, onPick, onPersonal }: Props) {
  const weeks = useMemo(() => weekSlots(windows, duration), [windows, duration])
  const [requestedWeek, setRequestedWeek] = useState('')
  const [preview, setPreview] = useState<number>()
  const mondays = [...weeks.keys()].sort()
  const monday = weeks.has(requestedWeek) ? requestedWeek : mondays[0]
  if (!monday) return null
  const slots = weeks.get(monday)!
  const days = [singleDate ?? monday]
  if (!singleDate) {
    while (days.length < 7) days.push(nextDate(days[days.length - 1]!))
  }
  const activeDays = new Set([...slots.keys()].map(local => local.slice(0, 10)))
  const index = mondays.indexOf(monday)
  const rows = halfHourTimes.flatMap((time, i) => days.some(day => slots.has(day + 'T' + time)) ? [i] : [])
  const startOfSelection = preview ?? (selected ? Date.parse(selected) : NaN)
  const last = days[days.length - 1]!
  const shortDate = (date: string) => Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8)) + '일'

  return <section className="common-review" aria-labelledby="common-week-title">
    <header className="common-review-heading">
      <div>
        <h1 className="page-title" id="common-week-title">전원 공통 시간</h1>
        <p className="common-facts"><span><Icon name="people" size={16} />{members}명 모두 제출</span><span><Icon name="clock" size={16} />플레이 {durationLabel(duration)}</span></p>
      </div>
      <Button compact disabled={disabled} variant="secondary" onClick={onPersonal}>내 시간표 보기</Button>
    </header>
    <div className="common-board">
      <div className="common-board-toolbar">
        <div className="common-week-nav">
          <h2>{singleDate ? shortDate(singleDate) : shortDate(monday) + ' – ' + (last.slice(5, 7) === monday.slice(5, 7) ? Number(last.slice(8)) + '일' : shortDate(last))}</h2>
          {mondays.length > 1 && <div>
            <Button compact variant="ghost" aria-label="이전 공통 시간 주" disabled={disabled || index === 0} onClick={() => setRequestedWeek(mondays[index - 1]!)}><Icon name="chevron-left" size={16} /></Button>
            <Button compact variant="ghost" aria-label="다음 공통 시간 주" disabled={disabled || index === mondays.length - 1} onClick={() => setRequestedWeek(mondays[index + 1]!)}><Icon name="chevron-right" size={16} /></Button>
          </div>}
        </div>
        <span className="support-text">한국 시간</span>
      </div>
      <div className="common-grid-scroll">
        <table style={{ '--common-days': activeDays.size } as CSSProperties} className="common-grid" aria-label={singleDate ? '전원 공통 일간 시간표' : '전원 공통 주간 시간표'} onPointerLeave={() => setPreview(undefined)}>
          <thead><tr><th scope="col">시간</th>{days.map((date, i) => <th scope="col" key={date} data-empty-day={!activeDays.has(date)}><span>{weekdays[singleDate ? (new Date(singleDate + 'T00:00:00Z').getUTCDay() + 6) % 7 : i]}</span><strong>{Number(date.slice(8))}</strong></th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <Fragment key={row}>
            {i > 0 && row > rows[i - 1]! + 1 && <tr className="common-gap"><td className="common-desktop-gap" colSpan={days.length + 1}>중간 시간대 생략</td><td className="common-mobile-gap" colSpan={activeDays.size + 1}>중간 시간대 생략</td></tr>}
            <tr className={row % 2 ? 'common-half' : undefined}><th scope="row">{halfHourTimes[row]}</th>{days.map(day => {
              const local = day + 'T' + halfHourTimes[row]
              const slot = slots.get(local)
              if (!slot) return <td key={day} data-empty-day={!activeDays.has(day)} />
              const picked = slot.start >= startOfSelection && slot.start < startOfSelection + duration * 60_000
              return <td key={day} className={picked ? 'common-picked' : undefined}>
                {slot.canStart ? <button type="button" disabled={disabled} aria-haspopup="dialog"
                  onPointerEnter={e => { if (e.pointerType === 'mouse') setPreview(slot.start) }}
                  onPointerLeave={() => setPreview(undefined)} onFocus={() => setPreview(slot.start)} onBlur={() => setPreview(undefined)}
                  aria-label={local.replace('T', ' ') + ' 시작'} onClick={() => onPick(new Date(slot.start).toISOString())}>
                  {startOfSelection === slot.start && <Icon name="check" size={14} />}
                  <span>{halfHourTimes[row]}</span>
                </button> : <span className="common-tail"><span className="sr-only">{local.replace('T', ' ')} 공통 시간, 시작 불가</span></span>}
              </td>
            })}</tr>
          </Fragment>)}</tbody>
        </table>
      </div>
      <div className="common-board-footer">
        <span>{canPropose ? '시작할 칸을 눌러 일정을 제안합니다.' : '시작 칸을 누르면 플레이 일정을 확인할 수 있습니다.'}</span>
        <ul aria-label="시간표 범례"><li>시작 가능</li><li>남은 시간 부족</li></ul>
      </div>
    </div>
  </section>
}

export function ProposedTime({ start, duration }: { start: string; duration: number }) {
  const end = new Date(Date.parse(start) + duration * 60_000)
  const from = toKstDateTime(start), to = toKstDateTime(end.toISOString())
  const crossesDay = from.slice(0, 10) !== to.slice(0, 10)
  return <div className="proposal-time">
    <p>{from.slice(0, 4)}년 {scheduleDate.format(new Date(start))}{crossesDay && ' – ' + (from.slice(0, 4) === to.slice(0, 4) ? '' : to.slice(0, 4) + '년 ') + scheduleDate.format(end)}</p>
    <strong>{from.slice(11)} <Icon name="arrow-right" size={23} /> {to.slice(11)}</strong>
    <span>한국 시간 · {durationLabel(duration)} 플레이</span>
  </div>
}
