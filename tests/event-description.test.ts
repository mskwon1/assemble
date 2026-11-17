import { describe, expect, it } from 'vitest'
import { maximumEventDescriptionLength, normalizeDescription } from '../src/modules/events/description.js'

describe('event descriptions', () => {
  it('normalizes line endings and empty values without importing server state', () => {
    expect(normalizeDescription('  같이 해요\r\n주말 밤  ')).toBe('같이 해요\n주말 밤')
    expect(normalizeDescription(' \r\n ')).toBeNull()
    expect(normalizeDescription(undefined)).toBeNull()
  })

  it('counts Unicode code points and rejects invalid content', () => {
    expect(normalizeDescription('🎮'.repeat(maximumEventDescriptionLength))).toHaveLength(maximumEventDescriptionLength * 2)
    expect(() => normalizeDescription('🎮'.repeat(maximumEventDescriptionLength + 1))).toThrow('Event description is invalid.')
    expect(() => normalizeDescription('bad\0value')).toThrow('Event description is invalid.')
    expect(() => normalizeDescription({ value: 'no' })).toThrow('Event description is invalid.')
  })
})
