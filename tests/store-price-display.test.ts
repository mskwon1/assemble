import { describe, expect, it } from 'vitest'
import { formatSteamPrice, freshSteamPrice, steamStoreUrl, steamPriceTtlMilliseconds, type SteamPrice } from '../src/modules/games/store-price'

const discount: SteamPrice = { kind: 'paid', currentWon: 8_000, originalWon: 16_000, discountPercent: 50 }

describe('Korean Steam recruitment price', () => {
  it('shows the current price and adds the discount and original price only during a sale', () => {
    expect(formatSteamPrice({ kind: 'paid', currentWon: 16_000, originalWon: 16_000, discountPercent: 0 })).toBe('16,000원')
    expect(formatSteamPrice(discount)).toBe('8,000원 · 50% 할인 (정가 16,000원)')
  })

  it('distinguishes free to play, 100% discount, and missing prices', () => {
    expect(formatSteamPrice({ kind: 'free' })).toBe('무료')
    expect(formatSteamPrice({ ...discount, currentWon: 0, discountPercent: 100 })).toBe('0원 · 100% 할인 (정가 16,000원)')
    expect(formatSteamPrice(null)).toBe('가격 확인 불가')
    expect(steamStoreUrl(413150)).toBe('https://store.steampowered.com/app/413150/?cc=kr')
  })

  it('stops presenting a cached discount at the freshness boundary', () => {
    const checkedAt = new Date('2026-11-23T00:00:00Z')
    const expiresAt = checkedAt.getTime() + steamPriceTtlMilliseconds
    expect(freshSteamPrice(discount, checkedAt, new Date(expiresAt - 1))).toEqual(discount)
    expect(freshSteamPrice(discount, checkedAt, new Date(expiresAt))).toBeNull()
    expect(freshSteamPrice(discount, null, checkedAt)).toBeNull()
  })
})
