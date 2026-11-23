import { formatSteamPrice, steamStoreUrl, type SteamPrice } from '../../modules/games/store-price'

export function SteamPriceLink({ appId, price }: { readonly appId: number; readonly price: SteamPrice | null | undefined }) {
  return (
    <a
      className={price?.kind === 'paid' && price.discountPercent > 0 ? 'steam-price steam-price-sale' : 'steam-price'}
      href={steamStoreUrl(appId)}
      rel="noreferrer"
      target="_blank"
    >
      <span>Steam 한국 상점</span>
      <span>{formatSteamPrice(price ?? null)}</span>
    </a>
  )
}
