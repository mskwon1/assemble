import { describe, expect, it } from 'vitest'
import { parseDatabaseUrl } from '../src/db/database-url'

describe('parseDatabaseUrl', () => {
  it('accepts the isolated test database endpoint', () => {
    const url = parseDatabaseUrl({
      purpose: 'test',
      value: 'postgresql://assemble:secret@localhost:55433/assemble_test',
    })

    expect(url.pathname).toBe('/assemble_test')
  })

  it('accepts the IPv6 loopback test database endpoint', () => {
    const url = parseDatabaseUrl({
      purpose: 'test',
      value: 'postgresql://assemble:secret@[::1]:55433/assemble_test',
    })

    expect(url.hostname).toBe('[::1]')
  })

  it('rejects a non-dedicated test database endpoint', () => {
    expect(() =>
      parseDatabaseUrl({
        purpose: 'test',
        value: 'postgresql://assemble:secret@localhost:55432/assemble',
      }),
    ).toThrow('TEST_DATABASE_URL must target local assemble_test on port 55433.')
  })

  it('rejects a dedicated name when a query could change connection behavior', () => {
    expect(() =>
      parseDatabaseUrl({
        purpose: 'test',
        value:
          'postgresql://assemble:secret@localhost:55433/assemble_test?application_name=test',
      }),
    ).toThrow('TEST_DATABASE_URL must target local assemble_test on port 55433.')
  })
})
