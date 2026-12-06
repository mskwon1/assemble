import { isDate, mondayFor, nextDate, weekRange } from '../../../components/inputs/date-utils.js'

const compact = (value: string) => value.trim().replace(/\s+/g, '')

function quickPeriods(now: Date) {
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const week = weekRange(today)
  const month = today.slice(0, 7)
  const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 7)
  return [
    { label: '오늘', value: 'day:' + today }, { label: '내일', value: 'day:' + nextDate(today) },
    { label: '이번 주', value: week.monday }, { label: '다음 주', value: nextDate(week.sunday) },
    { label: '이번 달', value: month }, { label: '다음 달', value: nextMonth },
    { label: '일정 미정', value: 'undecided' },
  ]
}

function resolveDate(value: string, now: Date, unit: 'day' | 'week'): string | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value >= '0100-01-01' && isDate(value) ? value : undefined
  const short = /^(\d{1,2})\/(\d{1,2})$/.exec(value)
  if (!short) return undefined
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const year = Number(today.slice(0, 4))
  const suffix = '-' + short[1]!.padStart(2, '0') + '-' + short[2]!.padStart(2, '0')
  for (let offset = 0; offset <= 8; offset++) {
    const date = String(year + offset) + suffix
    if (isDate(date) && (unit === 'day' ? date : weekRange(date).sunday) >= today) return date
  }
  return undefined
}

// Previously stored unprefixed dates represent the week that contains them.
export function parseRecruitmentPeriod(input: string, now: Date): string | undefined {
  const value = compact(input)
  if (!value || value === '미정' || value === 'undecided') return 'undecided'
  const quick = quickPeriods(now).find(option => compact(option.label) === value)
  if (quick) return quick.value
  if (/^\d{4}-\d{2}$/.test(value) && isDate(value + '-01')) return value
  if (value.startsWith('day:') || value.endsWith('하루')) {
    const date = resolveDate(value.startsWith('day:') ? value.slice(4) : value.slice(0, -2), now, 'day')
    return date && 'day:' + date
  }
  const date = resolveDate(value, now, 'week')
  if (!date) return undefined
  const monday = mondayFor(date)
  return /^\d{4}-/.test(monday) && monday >= '0100-01-01' ? monday : undefined
}

function choice(label: string, value: string) {
  if (value.startsWith('day:')) return { name: label + ' · ' + value.slice(4), value }
  if (value === 'undecided') return { name: label, value }
  if (value.length === 7) return { name: label + ' · ' + value, value }
  const sunday = new Date(Date.parse(value + 'T00:00:00Z') + 6 * 86_400_000).toISOString().split('T')[0]!
  return { name: label + ' · ' + value + ' ~ ' + sunday, value }
}

export function recruitmentPeriodChoices(input: string, now = new Date()) {
  const query = compact(input)
  const matches = quickPeriods(now).filter(option => compact(option.label).includes(query))
  if (matches.length) return matches.map(option => choice(option.label, option.value))
  const value = parseRecruitmentPeriod(input, now)
  if (!value) return []
  if (value.startsWith('day:')) return [choice('하루', value)]
  if (value === 'undecided' || value.length === 7) return [choice(value === 'undecided' ? '일정 미정' : '모집 월', value)]
  const date = resolveDate(query, now, 'day')
  const week = choice('해당 주', value)
  return date ? [choice('하루', 'day:' + date), week] : [week]
}
