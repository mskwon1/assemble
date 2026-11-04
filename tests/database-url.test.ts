import { describe, expect, it } from 'vitest'
import { parseDatabaseUrl } from '../src/db/database-url'

describe('parseDatabaseUrl', () => {
  it('accepts the isolated test database endpoint', () => {
    const url = parseDatabaseUrl({
      purpose: 'test',
      value: 'postgresql://game_schedule:secret@localhost:55433/game_schedule_test',
    })

    expect(url.pathname).toBe('/game_schedule_test')
  })

  it('accepts the IPv6 loopback test database endpoint', () => {
    const url = parseDatabaseUrl({
      purpose: 'test',
      value: 'postgresql://game_schedule:secret@[::1]:55433/game_schedule_test',
    })

    expect(url.hostname).toBe('[::1]')
  })

  it('rejects a non-dedicated test database endpoint', () => {
    expect(() =>
      parseDatabaseUrl({
        purpose: 'test',
        value: 'postgresql://game_schedule:secret@localhost:55432/game_schedule',
      }),
    ).toThrow('TEST_DATABASE_URL must target local game_schedule_test on port 55433.')
  })

  it('rejects a dedicated name when a query could change connection behavior', () => {
    expect(() =>
      parseDatabaseUrl({
        purpose: 'test',
        value:
          'postgresql://game_schedule:secret@localhost:55433/game_schedule_test?application_name=test',
      }),
    ).toThrow('TEST_DATABASE_URL must target local game_schedule_test on port 55433.')
  })
})
