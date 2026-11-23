export type SteamPrice =
  | { readonly kind: 'free' }
  | { readonly kind: 'paid'; readonly currentWon: number; readonly originalWon: number; readonly discountPercent: number }

export const steamPriceTtlMilliseconds = 60 * 60 * 1_000

export function freshSteamPrice(price: SteamPrice | null, checkedAt: Date | null, now = new Date()): SteamPrice | null {
  if (!checkedAt || checkedAt.getTime() + steamPriceTtlMilliseconds <= now.getTime()) return null
  return price
}

const won = new Intl.NumberFormat('ko-KR')

export function formatSteamPrice(price: SteamPrice | null): string {
  if (!price) return '가격 확인 불가'
  if (price.kind === 'free') return '무료'
  const current = `${won.format(price.currentWon)}원`
  if (price.discountPercent === 0) return current
  return `${current} · ${price.discountPercent}% 할인 (정가 ${won.format(price.originalWon)}원)`
}

export function steamStoreUrl(appId: number): string {
  return `https://store.steampowered.com/app/${appId}/?cc=kr`
}
