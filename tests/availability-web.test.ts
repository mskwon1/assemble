import { describe, expect, it } from 'vitest'
import { fromKstDateTime, toKstDateTime } from '../src/components/scheduling/availability-editor.js'

describe('availability web KST input', () => {
  it('serializes a Korean wall-clock range with an explicit offset and seconds', () => {
    expect(fromKstDateTime('2026-11-05T21:30')).toBe('2026-11-05T12:30:00.000Z')
    expect(fromKstDateTime('2026-11-06T00:30')).toBe('2026-11-05T15:30:00.000Z')
  })

  it('renders the same Korean wall-clock value from a normalized instant', () => {
    expect(toKstDateTime('2026-11-05T12:30:00.000Z')).toBe('2026-11-05T21:30')
  })

  it('rejects an incomplete local datetime value', () => {
    expect(fromKstDateTime('2026-11-05 21:30')).toBeUndefined()
  })
})
