import { describe, expect, it } from 'vitest'
import { safeReturnTo } from '../src/lib/safe-return-to'

describe('safeReturnTo', () => {
  it('keeps internal paths and their query and hash', () => {
    expect(safeReturnTo('/calendar?view=month#today')).toBe('/calendar?view=month#today')
    expect(safeReturnTo('/parties?name=a%26b')).toBe('/parties?name=a%26b')
    expect(safeReturnTo('/games/%ED%95%9C%EA%B5%AD%EC%96%B4')).toBe('/games/%ED%95%9C%EA%B5%AD%EC%96%B4')
  })

  it('uses the fallback for external and encoded redirect attempts', () => {
    for (const value of ['https://example.test', '//example.test', '/%2F%2Fexample.test', '/%255C%255Cexample.test', '/\\example.test', '/%00calendar', '%2Fcalendar']) {
      expect(safeReturnTo(value, '/')).toBe('/')
    }
  })
})
