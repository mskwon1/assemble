import { describe, expect, it } from 'vitest'
import { EventError, validateEventPeriod } from '../src/modules/events/service'

describe('event period validation', () => {
  it('uses a KST half-open range for a strict Monday week', () => {
    expect(validateEventPeriod({ kind: 'week', monday: '2026-11-09' })).toEqual({
      kind: 'week',
      startsAt: '2026-11-08T15:00:00.000Z',
      endsAt: '2026-11-15T15:00:00.000Z',
    })
  })

  it.each([
    ['2028-02-29', '2028-02-28', '2028-02-29'],
    ['2028-12-31', '2028-12-30', '2028-12-31'],
  ])('uses a single Korean calendar day for %s', (date, start, end) => {
    expect(validateEventPeriod({ kind: 'day', date })).toEqual({ kind: 'day', startsAt: start + 'T15:00:00.000Z', endsAt: end + 'T15:00:00.000Z' })
  })

  it('rejects an impossible single date', () => {
    expect(() => validateEventPeriod({ kind: 'day', date: '2027-02-29' })).toThrow(EventError)
  })

  it('rejects normalized-looking dates that are not real Mondays', () => {
    expect(() => validateEventPeriod({ kind: 'week', monday: '2026-02-30' })).toThrow(EventError)
    expect(() => validateEventPeriod({ kind: 'week', monday: '2026-11-10' })).toThrow(EventError)
  })

  it('rejects unknown period kinds and out-of-range years as domain input errors', () => {
    expect(() => validateEventPeriod({ kind: 'day' } as never)).toThrow(EventError)
    expect(() => validateEventPeriod({ kind: 'month', year: 1_000_000_000_000, month: 1 })).toThrow(EventError)
  })

  it('uses the actual KST month boundary', () => {
    expect(validateEventPeriod({ kind: 'month', year: 2028, month: 2 })).toEqual({
      kind: 'month',
      startsAt: '2028-01-31T15:00:00.000Z',
      endsAt: '2028-02-29T15:00:00.000Z',
    })
  })
})
