import { isDate, mondayFor, nextDate, weekRange } from '../../../components/inputs/date-utils.js'

const compact = (value: string) => value.trim().replace(/\s+/g, '')

function quickPeriods(now: Date) {
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const week = weekRange(today)
  const month = today.slice(0, 7)
  const nextMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 1)).toISOString().slice(0, 7)
  return [
    { label: '이번 주', value: week.monday }, { label: '다음 주', value: nextDate(week.sunday) },
    { label: '이번 달', value: month }, { label: '다음 달', value: nextMonth },
    { label: '일정 미정', value: 'undecided' },
  ]
}

/** A date selects the week that contains it. Store absolute values across retries. */
export function parseRecruitmentPeriod(input: string, now: Date): string | undefined {
  const value = compact(input)
  if (!value || value === '미정' || value === 'undecided') return 'undecided'
  const quick = quickPeriods(now).find(option => compact(option.label) === value)
  if (quick) return quick.value
  if (/^\d{4}-\d{2}$/.test(value) && isDate(value + '-01')) return value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) && isDate(value)) {
    const monday = mondayFor(value)
    if (!/^\d{4}-/.test(monday) || monday < '0100-01-01') return undefined
    return monday
  }
  const short = /^(\d{1,2})\/(\d{1,2})$/.exec(value)
  if (!short) return undefined
  const today = new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10)
  const year = Number(today.slice(0, 4))
  const suffix = '-' + short[1]!.padStart(2, '0') + '-' + short[2]!.padStart(2, '0')
  // A yearless leap day selects the next real occurrence, including across a century.
  for (let offset = 0; offset <= 8; offset++) {
    const date = String(year + offset) + suffix
    if (isDate(date) && weekRange(date).sunday >= today) return mondayFor(date)
  }
  return undefined
}

function choice(label: string, value: string) {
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
  return value ? [choice(value === 'undecided' ? '일정 미정' : value.length === 7 ? '모집 월' : '모집 주', value)] : []
}
