export type SteamCommunityTag = {
  readonly id: number
  readonly name: string
}

export function readCommunityTags(value: unknown): readonly SteamCommunityTag[] {
  if (!Array.isArray(value)) return []
  const ids = new Set<number>()
  return value.flatMap((tag) => {
    if (!tag || typeof tag !== 'object') return []
    const id = Reflect.get(tag, 'id')
    const name = Reflect.get(tag, 'name')
    if (!Number.isSafeInteger(id) || id < 1 || typeof name !== 'string' || !name.trim() || ids.has(id)) return []
    ids.add(id)
    return [{ id, name: name.trim() }]
  })
}

export type InterestGame = {
  readonly appId: number
  readonly imageUrl: string | null
  readonly interestCount: number
  readonly interestedMembers: readonly InterestMember[]
  readonly interested: boolean
  readonly officialUrl?: string
  readonly localizedName?: string
  readonly name: string | null
  readonly tags: readonly SteamCommunityTag[]
}

export type InterestMember = {
  readonly displayName: string
  readonly profileImageUrl: string | null
}
