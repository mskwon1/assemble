import { EventError } from './internal/command.server.js'

const kstOffsetMilliseconds = 9 * 60 * 60 * 1000
export type EventPeriodInput = { readonly kind: 'week'; readonly monday: string } | { readonly kind: 'month'; readonly year: number; readonly month: number }
export type Period = { readonly kind: 'week' | 'month'; readonly startsAt: Date; readonly endsAt: Date }
function validDate(year: number, monthIndex: number, day: number): boolean { const date = new Date(Date.UTC(year, monthIndex, day)); return date.getUTCFullYear() === year && date.getUTCMonth() === monthIndex && date.getUTCDate() === day }
function dateAtKstMidnight(year: number, monthIndex: number, day: number): Date { const date = new Date(Date.UTC(year, monthIndex, day) - kstOffsetMilliseconds); if (Number.isNaN(date.getTime())) throw new EventError('Period date is invalid.'); return date }
export function periodFor(input: EventPeriodInput): Period {
  const candidate = input as { readonly kind?: unknown; readonly monday?: unknown; readonly year?: unknown; readonly month?: unknown }
  if (candidate.kind === 'week') { if (typeof candidate.monday !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.monday)) throw new EventError('Week must be an ISO Monday.'); const [year, month, day] = candidate.monday.split('-').map(Number); if (!validDate(year!, month! - 1, day!)) throw new EventError('Week date is invalid.'); const startsAt = dateAtKstMidnight(year!, month! - 1, day!); if (new Date(startsAt.getTime() + kstOffsetMilliseconds).getUTCDay() !== 1) throw new EventError('Week must start on Monday.'); return { kind: 'week', startsAt, endsAt: new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1000) } }
  if (candidate.kind !== 'month' || typeof candidate.year !== 'number' || typeof candidate.month !== 'number' || !Number.isInteger(candidate.year) || !Number.isInteger(candidate.month) || candidate.year < 1 || candidate.year > 9999 || candidate.month < 1 || candidate.month > 12) throw new EventError('Month is invalid.')
  const startsAt = dateAtKstMidnight(candidate.year, candidate.month - 1, 1)
  return { kind: 'month', startsAt, endsAt: dateAtKstMidnight(candidate.year, candidate.month, 1) }
}
