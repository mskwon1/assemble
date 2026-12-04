import type { ConfirmedSchedule } from '../../modules/events/calendar'
import { nextDate, toKstDateTime } from '../inputs/date-utils'

export function groupDays(items: readonly ConfirmedSchedule[], first: string, end: string) {
  const days = new Map<string, ConfirmedSchedule[]>()
  for (let day = first; day < end; day = nextDate(day)) days.set(day, [])
  // The calendar query orders by start time and event ID. Only group the visible overlap.
  for (const item of items) {
    const starts = toKstDateTime(item.startsAt).slice(0, 10)
    const last = toKstDateTime(new Date(Date.parse(item.endsAt) - 1).toISOString()).slice(0, 10)
    for (let day = starts < first ? first : starts; day <= last && day < end; day = nextDate(day)) days.get(day)?.push(item)
  }
  return days
}

type DaySegment = { item: ConfirmedSchedule; start: number; end: number }
export type WeekBlock = { day: string; items: readonly ConfirmedSchedule[] }

function blockEvent(day: string, segments: DaySegment[]) {
  const first = segments[0]!
  const end = segments.reduce((latest, segment) => Math.max(latest, segment.end), first.end)
  return {
    id: day + '/' + first.item.eventId,
    title: segments.length === 1 ? first.item.game.name ?? '이름 없는 게임' : '겹친 일정 ' + segments.length + '건',
    start: new Date(first.start).toISOString(),
    end: new Date(end).toISOString(),
    block: { day, items: segments.map(segment => segment.item) } satisfies WeekBlock,
  }
}

function clusterEvents(day: string, cluster: DaySegment[], compact: boolean) {
  if (cluster.length > (compact ? 1 : 2)) return [blockEvent(day, cluster)]
  return cluster.map(segment => blockEvent(day, [segment]))
}

export function weeklyEvents(items: readonly ConfirmedSchedule[], firstDay: string, endDay: string, compact: boolean) {
  const events = []
  for (const [day, schedules] of groupDays(items, firstDay, endDay)) {
    const midnight = Date.parse(day + 'T00:00:00+09:00')
    let cluster: DaySegment[] = []
    let clusterEnd = 0
    for (const item of schedules) {
      const start = Math.max(midnight, Date.parse(item.startsAt))
      const end = Math.min(midnight + 86_400_000, Date.parse(item.endsAt))
      if (cluster.length && start >= clusterEnd) {
        events.push(...clusterEvents(day, cluster, compact))
        cluster = []
        clusterEnd = 0
      }
      cluster.push({ item, start, end })
      clusterEnd = Math.max(clusterEnd, end)
    }
    events.push(...clusterEvents(day, cluster, compact))
  }
  return events
}
