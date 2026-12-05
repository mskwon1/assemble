import { formatSteamPrice, formatWon, steamStoreUrl, type SteamPrice } from '../../modules/games/store-price'
import { Icon } from '../ui/icon'

export function GameStoreLink({ appId, name, officialUrl }: { readonly appId: number; readonly name: string; readonly officialUrl?: string }) {
  const url = appId > 0 ? steamStoreUrl(appId) : officialUrl
  if (!url) return null
  const label = appId > 0 ? 'Steam 상점' : '공식 사이트'
  return <a className="steam-store-link" href={url} target="_blank" rel="noreferrer" aria-label={`${name} ${label} (새 창)`} title={label}><Icon name={appId > 0 ? 'steam' : 'link'} size={17} /></a>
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
