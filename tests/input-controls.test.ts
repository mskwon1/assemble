import { describe, expect, it } from 'vitest'
import { addKstHours, addKstMinutes, joinDateTime, mondayFor, monthFor, nextDate, weekRange } from '../src/components/inputs/date-utils.js'

describe('input control date values', () => {
  it('normalizes a selected week date to Monday without browser timezone state', () => {
    expect(mondayFor('2026-11-19')).toBe('2026-11-16')
  })

  it('normalizes a date to its month and preserves incomplete drafts for direct entry', () => {
    expect(monthFor('2026-11-19')).toBe('2026-11')
    expect(joinDateTime('2026-11-19', '17:')).toBe('2026-11-19T17:')
  })

  it('calculates a free range default through midnight and a month boundary', () => {
    expect(addKstMinutes('2026-01-31T23:30', 90)).toBe('2026-02-01T01:00')
    expect(nextDate('2026-02-28')).toBe('2026-03-01')
  })

  it('keeps arbitrary-minute deadline presets and crosses a leap-year boundary', () => {
    expect(addKstHours('2028-02-28T23:17', 24)).toBe('2028-02-29T23:17')
    expect(addKstMinutes('2028-12-31T23:30', 60)).toBe('2029-01-01T00:30')
  })

  it('labels the entire Monday through Sunday period across a year boundary', () => {
    expect(weekRange('2026-12-30')).toEqual({ monday: '2026-12-28', sunday: '2027-01-03' })
  })
})
