import { describe, expect, it } from 'vitest'
import { durationLabel, hasSufficientAvailabilityDuration } from '../src/modules/events/availability-duration.js'

const now = new Date('2099-01-06T01:10:00.000Z')

it('formats whole hours and preserves older half-hour durations', () => {
  expect([30, 60, 90, 120].map(durationLabel)).toEqual(['30분', '1시간', '1시간 30분', '2시간'])
})

describe('hasSufficientAvailabilityDuration', () => {
  it('rejects empty, short, and disjoint availability', () => {
    expect(hasSufficientAvailabilityDuration([], 60, now)).toBe(false)
    expect(hasSufficientAvailabilityDuration([{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T02:00:00.000Z' }], 90, now)).toBe(false)
    expect(hasSufficientAvailabilityDuration([
      { startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T01:30:00.000Z' },
      { startAt: '2099-01-06T02:00:00.000Z', endAt: '2099-01-06T02:30:00.000Z' },
    ], 60, now)).toBe(false)
  })

  it('accepts an exact future interval and clips elapsed time to the next half-hour', () => {
    expect(hasSufficientAvailabilityDuration([{ startAt: '2099-01-06T01:30:00.000Z', endAt: '2099-01-06T02:30:00.000Z' }], 60, now)).toBe(true)
    expect(hasSufficientAvailabilityDuration([{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T02:30:00.000Z' }], 60, now)).toBe(true)
    expect(hasSufficientAvailabilityDuration([{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T02:00:00.000Z' }], 60, now)).toBe(false)
  })
})
