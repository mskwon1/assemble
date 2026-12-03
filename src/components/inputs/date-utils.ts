import { parseDate } from '@internationalized/date'

export const halfHourTimes = Array.from({ length: 48 }, (_, index) => {
  const hour = String(Math.floor(index / 2)).padStart(2, '0')
  return `${hour}:${index % 2 === 0 ? '00' : '30'}`
})

export function isDate(value: string): boolean {
  try { return parseDate(value).toString() === value } catch { return false }
}

export function isTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):(?:00|30)$/.test(value)
}

export function isClockTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function splitDateTime(value: string): { date: string; time: string } {
  const [date = '', time = ''] = value.split('T')
  return { date, time }
}

export function joinDateTime(date: string, time: string): string {
  return `${date}T${time}`
}

export function mondayFor(value: string): string {
  if (!isDate(value)) return value
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return date.toISOString().slice(0, 10)
}

export function monthFor(value: string): string {
  return isDate(value) ? value.slice(0, 7) : value
}

export function addKstHours(value: string, hours: number): string | undefined {
  return addKstMinutes(value, hours * 60)
}

export function addKstMinutes(value: string, minutes: number): string | undefined {
  const { date, time } = splitDateTime(value)
  if (!isDate(date) || !isClockTime(time)) return undefined
  const wallClock = new Date(`${date}T${time}:00.000Z`)
  wallClock.setUTCMinutes(wallClock.getUTCMinutes() + minutes)
  return `${wallClock.toISOString().slice(0, 10)}T${wallClock.toISOString().slice(11, 16)}`
}

export function nextDate(value: string): string {
  if (!isDate(value)) return value
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function weekRange(value: string): { readonly monday: string; readonly sunday: string } {
  const monday = mondayFor(value)
  let sunday = monday
  for (let index = 0; index < 6; index += 1) sunday = nextDate(sunday)
  return { monday, sunday }
}

const kst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function toKstDateTime(value: string): string {
  const parts = Object.fromEntries(kst.formatToParts(new Date(value)).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
export function fromKstDateTime(value: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return undefined
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  if ([year, month, day, hour, minute].some((part) => Number.isNaN(part)) || month! < 1 || month! > 12 || day! < 1 || hour! > 23 || minute! > 59) return undefined
  const wallClock = new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!))
  if (wallClock.getUTCFullYear() !== year || wallClock.getUTCMonth() !== month! - 1 || wallClock.getUTCDate() !== day || wallClock.getUTCHours() !== hour || wallClock.getUTCMinutes() !== minute) return undefined
  return new Date(wallClock.getTime() - 9 * 60 * 60 * 1_000).toISOString()
}
