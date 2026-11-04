import { describe, expect, it } from 'vitest'
import { EventError } from '../src/modules/events/service.js'
import { commonAvailabilityWindows, normalizeAvailabilityRanges, type AvailabilityPeriod } from '../src/modules/events/availability.js'

const period: AvailabilityPeriod = {
  startsAt: new Date('2099-01-04T15:00:00.000Z'),
  endsAt: new Date('2099-01-11T15:00:00.000Z'),
}

describe('availability range normalization', () => {
  it('sorts and merges overlapping or adjacent 30-minute ranges into UTC ISO ranges', () => {
    expect(normalizeAvailabilityRanges([
      { startAt: '2099-01-06T02:00:00+00:00', endAt: '2099-01-06T03:00:00+00:00' },
      { startAt: '2099-01-06T01:00:00+00:00', endAt: '2099-01-06T02:00:00+00:00' },
      { startAt: '2099-01-06T01:30:00+00:00', endAt: '2099-01-06T02:30:00+00:00' },
    ], period)).toEqual([
      { startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T03:00:00.000Z' },
    ])
  })

  it('rejects ranges without offsets, invalid calendar values, non-slot boundaries, and out-of-period values', () => {
    for (const ranges of [
      [{ startAt: '2099-01-06T01:00:00', endAt: '2099-01-06T02:00:00' }],
      [{ startAt: '2099-02-30T01:00:00Z', endAt: '2099-02-30T02:00:00Z' }],
      [{ startAt: '2099-01-06T01:15:00Z', endAt: '2099-01-06T02:00:00Z' }],
      [{ startAt: '2099-01-04T14:30:00Z', endAt: '2099-01-04T15:30:00Z' }],
      [{ startAt: '2099-01-06T02:00:00Z', endAt: '2099-01-06T01:00:00Z' }],
    ]) expect(() => normalizeAvailabilityRanges(ranges, period)).toThrow(EventError)
  })

  it('retains a past in-period range so a mixed draft can be edited and submitted again', () => {
    expect(normalizeAvailabilityRanges([{ startAt: '2099-01-06T01:00:00Z', endAt: '2099-01-06T02:00:00Z' }], period)).toEqual([{ startAt: '2099-01-06T01:00:00.000Z', endAt: '2099-01-06T02:00:00.000Z' }])
  })
})

describe('common availability windows', () => {
  it('requires every current participant and never combines disjoint time into a duration', () => {
    const participants = ['host', 'guest']
    expect(commonAvailabilityWindows({
      participationIds: participants,
      durationMinutes: 60,
      now: new Date('2098-12-31T00:00:00.000Z'),
      ranges: [{ participationId: 'host', startAt: new Date('2099-01-06T01:00:00Z'), endAt: new Date('2099-01-06T02:00:00Z') }],
    })).toEqual([])
    expect(commonAvailabilityWindows({
      participationIds: participants,
      durationMinutes: 60,
      now: new Date('2098-12-31T00:00:00.000Z'),
      ranges: [
        { participationId: 'host', startAt: new Date('2099-01-06T01:00:00Z'), endAt: new Date('2099-01-06T01:30:00Z') },
        { participationId: 'host', startAt: new Date('2099-01-06T02:00:00Z'), endAt: new Date('2099-01-06T02:30:00Z') },
        { participationId: 'guest', startAt: new Date('2099-01-06T01:00:00Z'), endAt: new Date('2099-01-06T02:30:00Z') },
      ],
    })).toEqual([])
  })

  it('intersects continuous windows and rounds a past start up to the next 30-minute boundary before checking duration', () => {
    const current = new Date('2099-01-06T01:20:00Z')
    expect(commonAvailabilityWindows({
      participationIds: ['host', 'guest'],
      durationMinutes: 60,
      now: current,
      ranges: [
        { participationId: 'host', startAt: new Date('2099-01-06T01:00:00Z'), endAt: new Date('2099-01-06T03:00:00Z') },
        { participationId: 'guest', startAt: new Date('2099-01-06T01:00:00Z'), endAt: new Date('2099-01-06T02:30:00Z') },
      ],
    })).toEqual([{ startAt: '2099-01-06T01:30:00.000Z', endAt: '2099-01-06T02:30:00.000Z' }])
  })
})
