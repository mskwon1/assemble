type DisplayPeriod = { kind: 'undecided' } | { kind: 'day' | 'week' | 'month'; startsAt: string | Date; endsAt: string | Date }

const korea = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })

export function playPeriodLabel(period: DisplayPeriod): string {
  if (period.kind === 'undecided') return '일정 미정'
  const startsAt = new Date(period.startsAt)
  const endsAt = new Date(period.endsAt)
  if (period.kind === 'day') {
    const date = startsAt.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' })
    const weekday = startsAt.toLocaleDateString('ko-KR', { weekday: 'short', timeZone: 'Asia/Seoul' })
    return `${date} (${weekday})`
  }
  if (period.kind === 'month') return `${startsAt.toLocaleString('ko-KR', { year: 'numeric', month: 'long', timeZone: 'Asia/Seoul' })}`
  const end = new Date(endsAt.getTime() - 1)
  return `${korea.format(startsAt)}–${korea.format(end)}`
}
