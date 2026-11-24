import { randomUUID } from 'node:crypto'
import { Pool, type PoolClient } from 'pg'
import { databaseUrlFromEnvironment } from '../../db/database-url.js'
import { readCommunityTags, type SteamCommunityTag } from './interests.js'

const dictionaryUrl = 'https://store.steampowered.com/tagdata/populartags/koreana'
const itemsUrl = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/'
const tagCacheMilliseconds = 7 * 24 * 60 * 60 * 1_000
const dictionaryCacheMilliseconds = 24 * 60 * 60 * 1_000
const leaseMilliseconds = 30_000
const retryMilliseconds = 15 * 60 * 1_000
const requestTimeoutMilliseconds = 10_000
const maximumSteamAppId = 2_147_483_647

type QueryClient = Pick<PoolClient, 'query'>
type TagClaim = { readonly kind: 'claimed'; readonly token: string } | { readonly kind: 'cached'; readonly tags: readonly SteamCommunityTag[] } | { readonly kind: 'missing' }
type CachedTags = { readonly exists: boolean; readonly tags: readonly SteamCommunityTag[]; readonly checkedAt: Date | null }

let cachedDictionary: ReadonlyMap<number, string> | undefined
let dictionaryCheckedAt: Date | undefined
let dictionaryRequest: Promise<ReadonlyMap<number, string>> | undefined

function pool(): Pool { return new Pool({ connectionString: databaseUrlFromEnvironment({ purpose: 'application' }) }) }

async function withPool<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  const connection = pool()
  const client = await connection.connect()
  try { return await operation(client) } finally { client.release(); await connection.end() }
}

function validAppId(appId: number): boolean {
  return Number.isSafeInteger(appId) && appId > 0 && appId <= maximumSteamAppId
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseSteamTagDictionary(value: unknown): ReadonlyMap<number, string> {
  if (!Array.isArray(value)) throw new Error('Steam tag dictionary response is unsupported.')
  const dictionary = new Map<number, string>()
  for (const item of value) {
    if (!isRecord(item) || typeof item.tagid !== 'number' || !Number.isSafeInteger(item.tagid) || item.tagid <= 0 || typeof item.name !== 'string' || !item.name.trim()) continue
    dictionary.set(item.tagid, item.name.trim())
  }
  if (dictionary.size === 0) throw new Error('Steam tag dictionary response is unsupported.')
  return dictionary
}

export function steamTagItemsRequest(appId: number): URL {
  if (!validAppId(appId)) throw new Error('Steam app id is unsupported.')
  const url = new URL(itemsUrl)
  url.searchParams.set('input_json', JSON.stringify({
    ids: [{ appid: appId }],
    context: { language: 'koreana', country_code: 'KR' },
    data_request: { include_tag_count: 20 },
  }))
  return url
}

export function parseSteamTagIds(appId: number, value: unknown): readonly number[] {
  if (!validAppId(appId) || !isRecord(value) || !isRecord(value.response) || !Array.isArray(value.response.store_items)) throw new Error('Steam tag item response is unsupported.')
  const matching = value.response.store_items.filter((item): item is Record<string, unknown> => isRecord(item) && item.appid === appId && item.success === 1)
  if (matching.length !== 1 || !Array.isArray(matching[0]!.tags)) throw new Error('Steam tag item response is unsupported.')
  const ids: number[] = []
  const seen = new Set<number>()
  for (const tag of matching[0]!.tags) {
    if (!isRecord(tag) || typeof tag.tagid !== 'number' || !Number.isSafeInteger(tag.tagid) || tag.tagid <= 0 || typeof tag.weight !== 'number' || !Number.isFinite(tag.weight)) throw new Error('Steam tag item response is unsupported.')
    if (!seen.has(tag.tagid)) { seen.add(tag.tagid); ids.push(tag.tagid) }
    if (ids.length === 20) break
  }
  return ids
}

async function requestJson(url: URL | string, fetcher: typeof fetch, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(requestTimeoutMilliseconds)
  const response = await fetcher(url, { headers: { accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  if (!response.ok) throw new Error(`Steam tag request failed (${response.status}).`)
  return response.json()
}

export async function requestSteamCommunityTags({ appId, fetcher = fetch, signal, dictionary }: { readonly appId: number; readonly fetcher?: typeof fetch; readonly signal?: AbortSignal; readonly dictionary?: ReadonlyMap<number, string> }): Promise<readonly SteamCommunityTag[]> {
  const [items, names] = await Promise.all([
    requestJson(steamTagItemsRequest(appId), fetcher, signal),
    dictionary ? Promise.resolve(dictionary) : requestSteamTagDictionary({ fetcher, signal }),
  ])
  const tags = parseSteamTagIds(appId, items).map((id) => {
    const name = names.get(id)
    if (!name) throw new Error('Steam tag dictionary is incomplete.')
    return { id, name }
  })
  return tags
}

export async function requestSteamTagDictionary({ fetcher = fetch, signal, now = new Date() }: { readonly fetcher?: typeof fetch; readonly signal?: AbortSignal; readonly now?: Date } = {}): Promise<ReadonlyMap<number, string>> {
  if (cachedDictionary && dictionaryCheckedAt && dictionaryCheckedAt.getTime() + dictionaryCacheMilliseconds > now.getTime()) return cachedDictionary
  if (!dictionaryRequest) {
    dictionaryRequest = requestJson(dictionaryUrl, fetcher, signal)
      .then(parseSteamTagDictionary)
      .then((dictionary) => { cachedDictionary = dictionary; dictionaryCheckedAt = now; return dictionary })
      .finally(() => { dictionaryRequest = undefined })
  }
  return dictionaryRequest
}

async function readCachedTags(client: QueryClient, appId: number): Promise<CachedTags> {
  const result = await client.query<{ readonly tags: unknown; readonly checkedAt: Date | null }>('SELECT community_tags AS tags,community_tags_checked_at AS "checkedAt" FROM steam_games WHERE app_id=$1', [appId])
  if (result.rowCount !== 1) return { exists: false, tags: [], checkedAt: null }
  const row = result.rows[0]!
  return { exists: true, tags: readCommunityTags(row.tags), checkedAt: row.checkedAt }
}

async function claimCommunityTags(client: QueryClient, appId: number, now: Date): Promise<TagClaim> {
  await client.query('BEGIN')
  try {
    const cached = await readCachedTags(client, appId)
    if (!cached.exists) { await client.query('COMMIT'); return { kind: 'missing' } }
    if (cached.checkedAt && cached.checkedAt.getTime() + tagCacheMilliseconds > now.getTime()) { await client.query('COMMIT'); return { kind: 'cached', tags: cached.tags } }
    const token = randomUUID()
    const claimed = await client.query(`UPDATE steam_games
      SET community_tags_lease_token=$1,community_tags_retry_at=$2
      WHERE app_id=$3
        AND (community_tags_checked_at IS NULL OR community_tags_checked_at <= $4::timestamptz - $5 * interval '1 millisecond')
        AND (community_tags_retry_at IS NULL OR community_tags_retry_at <= $4)`, [token, new Date(now.getTime() + leaseMilliseconds), appId, now, tagCacheMilliseconds])
    await client.query('COMMIT')
    if (claimed.rowCount === 1) return { kind: 'claimed', token }
    return { kind: 'cached', tags: (await readCachedTags(client, appId)).tags }
  } catch (error) { await client.query('ROLLBACK'); throw error }
}

async function completeCommunityTags(client: QueryClient, appId: number, token: string, tags: readonly SteamCommunityTag[], now: Date): Promise<boolean> {
  const result = await client.query('UPDATE steam_games SET community_tags=$1::jsonb,community_tags_checked_at=$2,community_tags_retry_at=NULL,community_tags_lease_token=NULL WHERE app_id=$3 AND community_tags_lease_token=$4', [JSON.stringify(tags), now, appId, token])
  return result.rowCount === 1
}

async function failCommunityTags(client: QueryClient, appId: number, token: string, now: Date): Promise<void> {
  await client.query("UPDATE steam_games SET community_tags_retry_at=$1::timestamptz + $2 * interval '1 millisecond',community_tags_lease_token=NULL WHERE app_id=$3 AND community_tags_lease_token=$4", [now, retryMilliseconds, appId, token])
}

export async function refreshCommunityTags(appId: number, { fetcher, signal, now }: { readonly fetcher?: typeof fetch; readonly signal?: AbortSignal; readonly now?: Date } = {}): Promise<readonly SteamCommunityTag[]> {
  if (!validAppId(appId) || signal?.aborted) return []
  const claim = await withPool((client) => claimCommunityTags(client, appId, now ?? new Date()))
  if (claim.kind === 'missing') return []
  if (claim.kind === 'cached') return claim.tags
  try {
    const tags = await requestSteamCommunityTags({ appId, fetcher, signal })
    const completed = await withPool((client) => completeCommunityTags(client, appId, claim.token, tags, now ?? new Date()))
    return completed ? tags : withPool(async (client) => (await readCachedTags(client, appId)).tags)
  } catch {
    await withPool((client) => failCommunityTags(client, appId, claim.token, now ?? new Date()))
    return withPool(async (client) => (await readCachedTags(client, appId)).tags)
  }
}
