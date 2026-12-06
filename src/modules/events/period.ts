import { EventError } from './internal/command.server.js'

const kstOffsetMilliseconds = 9 * 60 * 60 * 1000
export type EventPeriodInput = { readonly kind: 'day'; readonly date: string } | { readonly kind: 'week'; readonly monday: string } | { readonly kind: 'month'; readonly year: number; readonly month: number }
export type Period = { readonly kind: EventPeriodInput['kind']; readonly startsAt: Date; readonly endsAt: Date }
function validDate(year: number, monthIndex: number, day: number): boolean { const date = new Date(Date.UTC(year, monthIndex, day)); return date.getUTCFullYear() === year && date.getUTCMonth() === monthIndex && date.getUTCDate() === day }
function dateAtKstMidnight(year: number, monthIndex: number, day: number): Date { const date = new Date(Date.UTC(year, monthIndex, day) - kstOffsetMilliseconds); if (Number.isNaN(date.getTime())) throw new EventError('Period date is invalid.'); return date }
export function periodFor(input: EventPeriodInput): Period {
  const candidate = input
  if (candidate.kind === 'day' || candidate.kind === 'week') {
    const date = candidate.kind === 'day' ? candidate.date : candidate.monday
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new EventError('Period date is invalid.')
    const [year, month, day] = date.split('-').map(Number)
    if (!validDate(year!, month! - 1, day!)) throw new EventError('Period date is invalid.')
    const startsAt = dateAtKstMidnight(year!, month! - 1, day!)
    if (candidate.kind === 'week' && new Date(startsAt.getTime() + kstOffsetMilliseconds).getUTCDay() !== 1) throw new EventError('Week must start on Monday.')
    const days = candidate.kind === 'day' ? 1 : 7
    return { kind: candidate.kind, startsAt, endsAt: new Date(startsAt.getTime() + days * 86_400_000) }
  }
  if (candidate.kind !== 'month' || typeof candidate.year !== 'number' || typeof candidate.month !== 'number' || !Number.isInteger(candidate.year) || !Number.isInteger(candidate.month) || candidate.year < 1 || candidate.year > 9999 || candidate.month < 1 || candidate.month > 12) throw new EventError('Month is invalid.')
  const startsAt = dateAtKstMidnight(candidate.year, candidate.month - 1, 1)
  return { kind: 'month', startsAt, endsAt: dateAtKstMidnight(candidate.year, candidate.month, 1) }
}
