import { describe, expect, it } from 'vitest'
import { kstPeriodDefaults } from '../src/components/parties/party-date.js'

describe('kstPeriodDefaults', () => {
  it('uses the current Korean Monday when UTC is still Sunday', () => {
    expect(kstPeriodDefaults(new Date('2026-11-01T15:30:00.000Z'))).toEqual({ today: '2026-11-02', monday: '2026-11-02', month: 11, year: 2026 })
  })

  it('keeps the Korean month and finds the Monday across a year boundary', () => {
    expect(kstPeriodDefaults(new Date('2026-12-31T15:30:00.000Z'))).toEqual({ today: '2027-01-01', monday: '2026-12-28', month: 1, year: 2027 })
  })

  it('does not advance a Korean Monday to the following week', () => {
    expect(kstPeriodDefaults(new Date('2026-11-02T00:00:00.000Z'))).toEqual({ today: '2026-11-02', monday: '2026-11-02', month: 11, year: 2026 })
  })
})
