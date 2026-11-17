import { expect, test, type Page } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember, seedBrowserSession } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLzPgAAAABJRU5ErkJggg==', 'base64')

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(async () => {
  await resetBrowserDatabase()
  await resetGameCatalog()
})

test('active member searches the local Steam catalog, selects a game, and sees the derived Steam cover', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '게임 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.route('https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg', (route) => route.fulfill({ body: image, contentType: 'image/png' }))

  await page.goto('/parties/new')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByRole('heading', { name: '모집 만들기' })).toBeVisible()
  await page.getByLabel('게임 이름').fill('Stardew')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('option', { name: /Stardew Valley/ })).toBeVisible()
  await expectGameCover(page, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg')
  const search = page.getByLabel('게임 이름')
  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', /413150/)
  await search.press('Enter')
  await expect(page.locator('.game-choice')).toHaveText('선택한 게임: Stardew Valley')
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') {
    await page.setViewportSize({ height: 844, width: 390 })
    await page.screenshot({ fullPage: true, path: '/private/tmp/game-resume/t05-games-390.png' })
    await page.setViewportSize({ height: 900, width: 1280 })
    await page.screenshot({ fullPage: true, path: '/private/tmp/game-resume/t05-games-1280.png' })
  }
})

test('focus shows measured Steam popular games and a Korean query selects its bilingual result', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '한글 게임 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  await seedSearchMetadata({ aliases: ['스타듀'], appId: 413150, currentPlayers: 73_028, koreanName: '스타듀 밸리' })
  await applySessionCookie({ cookie: seeded.cookie, page })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const search = page.getByLabel('게임 이름')
  await search.focus()
  await expect(page.getByRole('option', { name: /스타듀 밸리 \(Stardew Valley\)/ })).toBeVisible()
  await expect(page.getByText('최근 집계 · Steam 73,028명')).toBeVisible()
  await expect(page.getByText('주요 게임은 최근 Steam 동시접속자 순으로 보여줘요.')).toBeVisible()
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') {
    await page.setViewportSize({ height: 844, width: 360 })
    await page.screenshot({ fullPage: true, path: 'docs/notes/issue-67-steam-search/screenshots/t3-games-korean-popular-360.png' })
  }

  await search.fill('스타듀')
  await expect(page.getByRole('option', { name: /스타듀 밸리 \(Stardew Valley\)/ })).toBeVisible()
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(page.locator('.game-choice')).toHaveText(/스타듀 밸리 \(Stardew Valley\)/)
})

test('a missing Steam cover falls back and a changed source retries the image', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '게임 커버 복구 친구', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.route('https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg', (route) => route.fulfill({ status: 404 }))
  await page.route('https://images.example.test/stardew-retry.png', (route) => route.fulfill({ body: image, contentType: 'image/png' }))

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByLabel('게임 이름').fill('Stardew')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('img', { name: '게임 이미지 없음' })).toBeVisible()

  await seedCatalogGame({ appId: 413150, imageUrl: 'https://images.example.test/stardew-retry.png', name: 'Stardew Valley' })
  await page.getByRole('button', { name: '검색' }).click()
  await expectGameCover(page, 'https://images.example.test/stardew-retry.png')
  await expect(page.getByRole('img', { name: '게임 이미지 없음' })).toHaveCount(0)
})

test('an explicit catalog image URL takes priority over the derived Steam cover', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '게임 커버 주소 친구', role: 'member' })
  await seedCatalogGame({ appId: 730, imageUrl: 'https://images.example.test/counter-strike.png', name: 'Counter-Strike 2' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.route('https://images.example.test/counter-strike.png', (route) => route.fulfill({ body: image, contentType: 'image/png' }))

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByLabel('게임 이름').fill('Counter')
  await page.getByRole('button', { name: '검색' }).click()
  await expectGameCover(page, 'https://images.example.test/counter-strike.png')
})

test('active member sees a clear local-catalog empty result', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '빈 검색 친구', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByLabel('게임 이름').fill('not-in-catalog')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('status')).toHaveText('저장된 게임 목록에서 찾지 못했어요. 다른 이름으로 검색해 보세요.')
})

test('search error keeps the query and allows a successful retry', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '재시도 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 359550, imageUrl: null, name: 'Tom Clancy The Division' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  const invalidQuery = 'x'.repeat(81)

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByLabel('게임 이름').fill(invalidQuery)
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('alert')).toHaveText('게임을 찾지 못했습니다. 잠시 후 다시 검색해 주세요.')
  await expect(page.getByLabel('게임 이름')).toHaveValue(invalidQuery)

  await page.getByLabel('게임 이름').fill('Division')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('option', { name: /Tom Clancy The Division/ })).toBeVisible()
})

test('keyboard selection closes the list and IME composition Enter does not select a game', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '키보드 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 440, imageUrl: null, name: 'Team Fortress 2' })
  await applySessionCookie({ cookie: seeded.cookie, page })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const search = page.getByLabel('게임 이름')
  await search.fill('Team')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toBeVisible()

  await search.dispatchEvent('compositionstart')
  await search.press('Enter')
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toBeVisible()
  await expect(page.getByText('선택됨')).toHaveCount(0)
  await search.dispatchEvent('compositionend')

  await search.press('Escape')
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toHaveCount(0)
  await search.press('ArrowDown')
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByText('선택됨')).toBeVisible()
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toHaveCount(0)
})

test('Korean IME waits for composition to finish before searching', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '한글 조합 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  await seedSearchMetadata({ aliases: ['스타듀'], appId: 413150, currentPlayers: 73_028, koreanName: '스타듀 밸리' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  let gameSearchRequests = 0
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.headers()['x-tsr-serverfn'] === 'true') gameSearchRequests += 1
  })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const search = page.getByLabel('게임 이름')
  await search.dispatchEvent('compositionstart')
  await search.fill('스타듀')
  await page.waitForTimeout(400)
  expect(gameSearchRequests).toBe(0)
  await search.dispatchEvent('compositionend')
  await expect(page.getByRole('option', { name: /스타듀 밸리 \(Stardew Valley\)/ })).toBeVisible()
  expect(gameSearchRequests).toBe(1)
})

test('Escape dismisses the first pending search and prevents its late result reopening the list', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '첫 검색 닫기 친구', role: 'member' })
  await seedCatalogGame({ appId: 440, imageUrl: null, name: 'Team Fortress 2' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  let release!: () => void
  const blocked = new Promise<void>((resolve) => { release = resolve })
  let requestStarted!: () => void
  const firstRequest = new Promise<void>((resolve) => { requestStarted = resolve })
  let paused = false
  await page.route('**/*', async (route) => {
    const request = route.request()
    if (!paused && request.method() === 'GET' && request.headers()['x-tsr-serverfn'] === 'true' && request.url().includes('Team')) {
      paused = true
      requestStarted()
      await blocked
    }
    await route.continue()
  })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const search = page.getByLabel('게임 이름')
  await search.fill('Team')
  await firstRequest
  await search.press('Escape')
  await expect(page.getByRole('button', { name: '검색' })).toBeEnabled()
  release()
  await page.waitForTimeout(50)
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toHaveCount(0)
  await page.unroute('**/*')
})

test('editing the query discards a late search result', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '검색 경합 친구', role: 'member' })
  await seedCatalogGame({ appId: 440, imageUrl: null, name: 'Team Fortress 2' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  let release!: () => void
  const blocked = new Promise<void>((resolve) => { release = resolve })
  let firstSearchSeen!: () => void
  const firstSearch = new Promise<void>((resolve) => { firstSearchSeen = resolve })
  let paused = false
  await page.route('**/*', async (route) => {
    const request = route.request()
    if (!paused && request.method() === 'GET' && request.headers()['x-tsr-serverfn'] === 'true' && request.url().includes('Team')) {
      paused = true
      firstSearchSeen()
      await blocked
    }
    await route.continue()
  })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const search = page.getByLabel('게임 이름')
  await search.fill('Team')
  await page.getByRole('button', { name: '검색' }).click()
  await firstSearch
  await search.fill('not-in-catalog')
  const completed = page.waitForResponse((response) => response.request().method() === 'GET' && response.url().includes('/_serverFn/') && response.url().includes('Team'))
  release()
  await (await completed).finished()
  await page.waitForTimeout(400)
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: /Team Fortress 2/ })).toHaveCount(0)
  await page.unroute('**/*')
})

test('search server function rejects anonymous and inactive replayed requests', async ({ browser, page }) => {
  const active = await seedBrowserMember({ displayName: '검색 요청 활성 회원', role: 'member' })
  await seedCatalogGame({ appId: 730, imageUrl: null, name: 'Counter-Strike 2' })
  await applySessionCookie({ cookie: active.cookie, page })

  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const captured = page.waitForRequest((request) => !request.url().includes('/api/auth/') && ['GET', 'POST'].includes(request.method()))
  await page.getByLabel('게임 이름').fill('Counter')
  await page.getByRole('button', { name: '검색' }).click()
  const request = await captured
  const headers = Object.fromEntries(Object.entries(request.headers()).filter(([name]) => name === 'accept' || name === 'origin' || name === 'referer' || name.startsWith('x-')))

  await resetBrowserDatabase()
  const anonymous = await browser.newContext()
  try {
    const response = await anonymous.request.fetch(request.url(), { data: request.postData() ?? '', headers, method: request.method() })
    expect(await response.text()).toContain('An active member is required.')
  } finally {
    await anonymous.close()
  }

  const inactive = await seedBrowserSession({ displayName: '검색 요청 비활성 회원', role: 'member', state: 'inactive' })
  const inactiveContext = await browser.newContext()
  try {
    const inactivePage = await inactiveContext.newPage()
    await applySessionCookie({ cookie: inactive.cookie, page: inactivePage })
    const response = await inactiveContext.request.fetch(request.url(), { data: request.postData() ?? '', headers, method: request.method() })
    expect(await response.text()).toContain('An active member is required.')
  } finally {
    await inactiveContext.close()
  }
})

async function seedCatalogGame({ appId, imageUrl, name }: { readonly appId: number; readonly imageUrl: string | null; readonly name: string | null }): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES ($1, $2, $3) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name, image_url = EXCLUDED.image_url', [appId, name, imageUrl])
  } finally {
    await client.end()
  }
}

async function seedSearchMetadata({ aliases, appId, currentPlayers, koreanName }: { readonly aliases: readonly string[]; readonly appId: number; readonly currentPlayers: number; readonly koreanName: string }): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("INSERT INTO steam_game_search_metadata (app_id, korean_name, aliases, current_players, popularity_checked_at) VALUES ($1, $2, $3, $4, now())", [appId, koreanName, aliases, currentPlayers])
  } finally {
    await client.end()
  }
}

async function resetGameCatalog(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('DELETE FROM steam_games')
  } finally {
    await client.end()
  }
}

async function expectGameCover(page: Page, source: string): Promise<void> {
  const cover = page.locator('.game-result img')
  await expect(cover).toHaveAttribute('src', source)
  await expect.poll(() => cover.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
}
