import { mkdir, readFile, writeFile, rename, stat } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { Pool } from 'pg'

const [operation, directory] = process.argv.slice(2)
if (!['collect', 'apply'].includes(operation) || !directory) throw new Error('Usage: sync-steam-store.mjs collect|apply CHECKPOINT_DIRECTORY')
const root = resolve(directory)
const batchSize = 160
const pool = new Pool({ connectionString: process.env.DATABASE_URL })
let nextRequestAt = 0

async function existing(path) {
  try { await stat(path); return true } catch (error) { if (error.code !== 'ENOENT') throw error; return false }
}
async function save(path, value) {
  await writeFile(path + '.tmp', JSON.stringify(value))
  await rename(path + '.tmp', path)
}
async function storeItems(ids) {
  const url = new URL('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/')
  url.searchParams.set('input_json', JSON.stringify({
    ids: ids.map(appid => ({ appid })), context: { language: 'koreana', country_code: 'KR' },
    data_request: { include_reviews: true },
  }))
  for (let attempt = 0; attempt < 7; attempt++) {
    await sleep(Math.max(0, nextRequestAt - Date.now()))
    nextRequestAt = Date.now() + 500
    let wait = 1000 * 2 ** attempt
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(25000) })
      if (response.ok) {
        const items = (await response.json()).response?.store_items
        if (!Array.isArray(items)) throw new Error('Invalid Steam store response')
        return items
      }
      if (response.status !== 429 && response.status < 500) throw new Error('Steam HTTP ' + response.status)
      const retry = response.headers.get('retry-after')
      if (retry !== null) {
        const delay = Number.isFinite(Number(retry)) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
        if (Number.isFinite(delay)) wait = Math.max(wait, delay)
      }
    } catch (error) {
      if (attempt === 6 || /^Steam HTTP/.test(error.message)) throw error
    }
    await sleep(wait)
  }
  throw new Error('Steam retry limit reached; run collect again to resume.')
}
async function collect(ids) {
  const rows = new Map()
  let pending = ids
  for (let pass = 0; pass < 3 && pending.length; pass++) {
    const allowed = new Set(pending)
    for (const item of await storeItems(pending)) {
      const id = item.id ?? item.appid
      if (!allowed.has(id) || rows.has(id) || (item.item_type ?? 0) !== 0) continue
      if (item.success === 1 && item.appid !== id) {
        rows.set(id, { id, status: 'redirected', canonicalId: item.appid })
      } else if (item.success === 1 && typeof item.name === 'string' && item.name.trim()) {
        const count = item.reviews?.summary_filtered?.review_count
        rows.set(id, { id, status: 'ok', name: item.name.trim(), reviews: Number.isSafeInteger(count) && count >= 0 ? count : null })
      } else if (item.success === 1 && item.name === '') {
        rows.set(id, { id, status: 'unnamed' })
      } else if ([9, 15].includes(item.success)) {
        rows.set(id, { id, status: 'unavailable', reason: item.success })
      }
    }
    pending = pending.filter(id => !rows.has(id))
  }
  return ids.map(id => rows.get(id) ?? { id, status: 'unresolved' })
}
async function apply(rows, checkedAt) {
  const result = await pool.query(`INSERT INTO steam_kr_store_items AS old (app_id, store_name, review_count, checked_at)
    SELECT g.app_id, nullif(r.name, g.name), r.reviews, $2::timestamptz
    FROM jsonb_to_recordset($1::jsonb) AS r(id integer, name text, reviews integer)
    JOIN steam_games g ON g.app_id = r.id
    ON CONFLICT (app_id) DO UPDATE SET store_name=EXCLUDED.store_name, review_count=EXCLUDED.review_count, checked_at=EXCLUDED.checked_at
    WHERE old.checked_at < EXCLUDED.checked_at`, [JSON.stringify(rows.filter(row => row.status === 'ok')), checkedAt])
  return result.rowCount
}

try {
  await mkdir(root, { recursive: true })
  const manifest = join(root, 'apps.json')
  if (!(await existing(manifest))) {
    if (operation !== 'collect' || !process.env.DATABASE_URL) throw new Error('Catalog snapshot or DATABASE_URL required')
    const result = await pool.query('SELECT app_id FROM steam_games ORDER BY app_id')
    await save(manifest, result.rows.map(row => row.app_id))
  }
  if (operation === 'apply' && !process.env.DATABASE_URL) throw new Error('DATABASE_URL required')
  const apps = JSON.parse(await readFile(manifest, 'utf8'))
  const totals = { apps: apps.length, ok: 0, unavailable: 0, unresolved: 0, redirected: 0, unnamed: 0, hangul: 0, reviews: 0, written: 0 }
  for (let i = 0; i < apps.length; i += batchSize) {
    const ids = apps.slice(i, i + batchSize)
    const page = join(root, 'batch-' + ids[0] + '.json')
    if (operation === 'collect' && !(await existing(page))) await save(page, { checkedAt: new Date().toISOString(), rows: await collect(ids) })
    const cached = JSON.parse(await readFile(page, 'utf8'))
    let rows = cached.rows
    const checkedAt = cached.checkedAt
    if (operation === 'collect' && rows.some(row => row.status === 'unresolved')) {
      const missing = rows.filter(row => row.status === 'unresolved').map(row => row.id)
      const recovered = new Map((await collect(missing)).map(row => [row.id, row]))
      rows = rows.map(row => recovered.get(row.id) ?? row)
      await save(page, { rows, checkedAt })
    }
    if (rows.length !== ids.length || rows.some((row, index) => row.id !== ids[index])) throw new Error('Snapshot mismatch: ' + page)
    for (const row of rows) {
      totals[row.status]++
      if (row.status === 'ok' && /[가-힣]/u.test(row.name)) totals.hangul++
      if (row.reviews != null) totals.reviews++
    }
    if (operation === 'apply') totals.written += await apply(rows, checkedAt)
    if ((i / batchSize + 1) % 100 === 0) console.log(operation, i + ids.length, '/', apps.length)
  }
  console.log(JSON.stringify(totals))
} finally { await pool.end() }
