import { describe, expect, it } from 'vitest'
import { parseRecruitmentPeriod, recruitmentPeriodChoices } from '../src/modules/discord/commands/recruitment-period.js'

describe('Discord recruitment periods in Korea', () => {
  const sunday = new Date('2026-12-27T14:59:59Z')
  const monday = new Date('2026-12-27T15:00:00Z')
  it('shows and stores absolute values across the KST Monday and year boundary', () => {
    expect(recruitmentPeriodChoices('', sunday).map(value => value.value)).toEqual(['day:2026-12-27','day:2026-12-28','2026-12-21','2026-12-28','2026-12','2027-01','undecided'])
    expect(recruitmentPeriodChoices('이번 주', monday)).toEqual([{ name: '이번 주 · 2026-12-28 ~ 2027-01-03', value: '2026-12-28' }])
    expect(recruitmentPeriodChoices('1/2', monday)).toEqual([
      { name: '하루 · 2027-01-02', value: 'day:2027-01-02' },
      { name: '해당 주 · 2026-12-28 ~ 2027-01-03', value: '2026-12-28' },
    ])
    expect(parseRecruitmentPeriod('오늘', monday)).toBe('day:2026-12-28')
    expect(parseRecruitmentPeriod('내일', sunday)).toBe('day:2026-12-28')
    expect(parseRecruitmentPeriod('1/2 하루', monday)).toBe('day:2027-01-02')
    expect(parseRecruitmentPeriod('day:2027-01-02', monday)).toBe('day:2027-01-02')
    expect(parseRecruitmentPeriod('1/2', monday)).toBe('2026-12-28')
    expect(parseRecruitmentPeriod('2026-12-28', new Date('2027-01-04T00:00:00Z'))).toBe('2026-12-28')
  })
  it('resolves shorthand, rejects impossible dates and defaults an empty period', () => {
    const now = new Date('2026-12-02T12:00:00+09:00')
    expect(parseRecruitmentPeriod('12/9', now)).toBe('2026-12-07')
    expect(parseRecruitmentPeriod('2/29', now)).toBe('2028-02-28')
    expect(parseRecruitmentPeriod('2028-02-29', now)).toBe('2028-02-28')
    expect(recruitmentPeriodChoices('9999-12-31', now)[1]?.name).toContain('+010000-01-02')
    expect(parseRecruitmentPeriod('2027-02', now)).toBe('2027-02')
    for (const input of ['0099-01-01','2027-02-29','2/30','13/2','2027-13','asap']) expect(recruitmentPeriodChoices(input, now)).toEqual([])
    for (const input of ['', '일정 미정', 'undecided']) expect(parseRecruitmentPeriod(input, now)).toBe('undecided')
  })
})
