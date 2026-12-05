export function isCatalogGameId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value !== 0 && Math.abs(value) <= 2_147_483_647
}

// Keep previously shared Bedrock links and pending Discord drafts usable.
export function canonicalGameId(appId: number): number {
  return appId === -2 ? -1 : appId
}
