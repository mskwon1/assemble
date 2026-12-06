export type KstPeriodDefaults = {
  readonly today: string
  readonly monday: string
  readonly month: number
  readonly year: number
}

function parts(now: Date): { readonly day: number; readonly month: number; readonly year: number } {
  const values = new Intl.DateTimeFormat('en-CA', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Seoul', year: 'numeric' }).formatToParts(now)
  const value = (kind: Intl.DateTimeFormatPartTypes): number => Number(values.find((part) => part.type === kind)?.value)
  return { day: value('day'), month: value('month'), year: value('year') }
}

function isoDate(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10)
}

export function kstPeriodDefaults(now: Date): KstPeriodDefaults {
  const current = parts(now)
  const calendarDay = new Date(Date.UTC(current.year, current.month - 1, current.day))
  const monday = new Date(calendarDay)
  monday.setUTCDate(calendarDay.getUTCDate() - ((calendarDay.getUTCDay() + 6) % 7))
  return { today: isoDate(current.year, current.month, current.day), monday: isoDate(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate()), month: current.month, year: current.year }
}
