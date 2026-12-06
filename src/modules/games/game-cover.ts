const maximumSteamAppId = 2_147_483_647

export function gameCoverSource({ appId, imageUrl }: { appId: number; imageUrl: string | null }): string | undefined {
  const provided = imageUrl?.trim()
  if (provided) return provided
  if (!Number.isSafeInteger(appId) || appId < 1 || appId > maximumSteamAppId) return undefined
  return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
}
