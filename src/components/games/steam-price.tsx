import { formatSteamPrice, formatWon, steamStoreUrl, type SteamPrice } from '../../modules/games/store-price'
import { Icon } from '../ui/icon'

export function SteamStoreLink({ appId, name }: { readonly appId: number; readonly name: string }) {
  return <a className="steam-store-link" href={steamStoreUrl(appId)} target="_blank" rel="noreferrer" aria-label={`${name} Steam 상점 (새 창)`} title="Steam 상점"><Icon name="steam" size={17} /></a>
}

export function GamePrice({ price }: { readonly price?: SteamPrice | null }) {
  if (price?.kind !== 'paid' || price.discountPercent === 0) {
    return <span className="steam-price">{formatSteamPrice(price ?? null)}</span>
  }
  return <span className="steam-price steam-price-sale">
    <span className="steam-discount" aria-hidden="true">−{price.discountPercent}%</span>
    <del aria-hidden="true">{formatWon(price.originalWon)}</del>
    <strong aria-hidden="true">{formatWon(price.currentWon)}</strong>
    <span className="sr-only">{formatSteamPrice(price)}</span>
  </span>
}
