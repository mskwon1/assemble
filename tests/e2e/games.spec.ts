import { expect, test, type Page } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalBrowserMember, seedBrowserMember, seedBrowserSession } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLzPgAAAABJRU5ErkJggg==', 'base64')

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(async () => {
  await resetBrowserDatabase()
  await resetGameCatalog()
})

test('Unified Minecraft can be selected, saved and recruited from the game page', async ({ page }) => {
  const viewer = await seedBrowserMember({ displayName: '마크 모집 QA', role: 'member' })
  await applySessionCookie({ cookie: viewer.cookie, page })
  const steamRequests: string[] = []
  await page.route(/https:\/\/[^/]*(?:steamstatic|steampowered)\.com\//, route => {
    steamRequests.push(route.request().url())
    return route.abort()
  })
  await page.goto('/games')
  await page.getByLabel('게임 이름').fill('마크')
  await expect(page.getByRole('option')).toHaveCount(1)
  if (process.env.CURATED_GAME_EVIDENCE) {
    await page.locator('[role="option"] img').first().waitFor({ state: 'visible' })
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('[role="option"] img')].filter(image => image.complete && image.naturalWidth > 0).length === 1)
    await page.screenshot({ path: process.env.CURATED_GAME_EVIDENCE })
  }
  await page.route('https://store-images.s-microsoft.com/**', route => route.abort())
  await page.getByRole('option', { name: /마인크래프트/ }).click()
  const official = page.getByRole('link', { name: /마인크래프트 공식 사이트/ })
  await expect(official).toHaveAttribute('href', /https:\/\/www.minecraft.net\//)
  const heart = page.locator('.interest-game-list button[aria-pressed]')
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: '모집 만들기', exact: true }).last().click()
  await expect(page.locator('.game-choice')).toContainText('마인크래프트')
  const selectedCard = page.getByRole('region', { name: '선택한 게임' })
  await expect(selectedCard.locator('.game-cover')).toBeVisible()
  await expect(selectedCard.getByRole('link', { name: /공식 사이트/ })).toHaveAttribute('href', /https:\/\/www\.minecraft\.net\//)
  await page.goto('/parties/new?gameAppId=-2')
  await expect(page.locator('.game-choice')).toContainText('마인크래프트')
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page.getByRole('heading', { name: '마인크래프트' })).toBeVisible()
  await expect(official).toBeVisible()
  await expect(page.getByRole('img', { name: '게임 이미지 없음' }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /Steam 상점/ })).toHaveCount(0)
  const back = page.getByRole('link', { name: '모집 목록으로' })
  await expect(page.locator('main > :last-child')).toHaveText('모집 목록으로')
  await back.focus()
  await back.press('Enter')
  await expect(page).toHaveURL('/parties')
  expect(steamRequests).toEqual([])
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
  const card = page.getByRole('region', { name: '선택한 게임' })
  await expect(card.getByRole('status')).toHaveText('Stardew Valley')
  await expect(card.locator('img.game-cover')).toHaveAttribute('src', /413150\/header.jpg$/)
  await expect(card.getByRole('link', { name: /Stardew Valley Steam 상점/ })).toHaveAttribute('href', /app\/413150\//)
  await seedCatalogGame({ appId: 322330, imageUrl: null, name: "Don't Starve Together" })
  await page.route('**/322330/header.jpg', route => route.abort())
  await page.setViewportSize({ width: 360, height: 800 })
  await search.fill("Don't Starve")
  await page.getByRole('option', { name: /Don't Starve Together/ }).click()
  await expect(card).toHaveCount(1)
  await expect(card.getByRole('status')).toHaveText("Don't Starve Together")
  await expect(card.getByRole('img', { name: '게임 이미지 없음' })).toBeVisible()
  await expect(card.getByRole('link')).toHaveAttribute('href', /app\/322330\//)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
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
  await expect(page.getByText(/(?:검색 결과|추천 게임) · \d+개 표시/)).toHaveCount(0)
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') {
    await page.setViewportSize({ height: 844, width: 360 })
    await page.screenshot({ fullPage: true, path: 'docs/notes/issue-67-steam-search/screenshots/t3-games-korean-popular-360.png' })
  }

  await search.fill('스타듀')
  await expect(page.getByRole('option', { name: /스타듀 밸리 \(Stardew Valley\)/ })).toBeVisible()
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(page.getByRole('region', { name: '선택한 게임' }).locator('.interest-game__title')).toHaveText(/스타듀 밸리 \(Stardew Valley\)/)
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
  await expect(page.getByRole('status')).toHaveText('저장된 게임 목록에서 찾지 못했습니다. 다른 이름으로 검색하십시오.')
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
  await expect(page.getByRole('alert')).toHaveText('게임을 찾지 못했습니다. 잠시 후 다시 검색하십시오.')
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
  await expect(page.getByRole('region', { name: '선택한 게임' })).toHaveCount(0)
  await search.dispatchEvent('compositionend')

  await search.press('Escape')
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toHaveCount(0)
  await search.press('ArrowDown')
  await expect(page.getByRole('listbox', { name: '검색 결과' })).toBeVisible()
  await search.press('Enter')
  await expect(page.getByRole('region', { name: '선택한 게임' })).toBeVisible()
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
    await client.query('INSERT INTO steam_games (app_id, name, image_url, community_tags_checked_at) VALUES ($1, $2, $3, now()) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name, image_url = EXCLUDED.image_url, community_tags_checked_at = now()', [appId, name, imageUrl])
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

async function selectInterestGame(page: Page, query: string, name: string) {
  await expect(page.getByRole('combobox', { name: '게임 이름' })).toBeEnabled()
  await page.getByRole('combobox', { name: '게임 이름' }).fill(query)
  await page.getByRole('button', { name: '검색', exact: true }).click()
  await page.getByRole('option').filter({ hasText: name }).click()
  return page.getByRole('region', { name: '선택한 게임' })
}

test('members discover a tagged game, see which friends are interested, and start a prefilled recruitment', async ({ page, browser }) => {
  const first = await seedBrowserMember({ displayName: '관심표시한회원', role: 'member' })
  const second = await seedAdditionalBrowserMember({ displayName: '게임을찾는회원', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query('UPDATE steam_games SET community_tags = $1 WHERE app_id = 413150', [JSON.stringify([{ id: 1685, name: '협동' }])])
  } finally { await db.end() }

  await page.setViewportSize({ width: 360, height: 780 })
  await applySessionCookie({ cookie: first.cookie, page })
  await page.goto('/')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('navigation', { name: '주요 탐색' }).getByRole('link', { name: '게임', exact: true }).click()
  await expect(page.getByRole('button', { name: '검색' })).toBeEnabled()
  const selected = await selectInterestGame(page, 'Stardew', 'Stardew Valley')
  const heart = selected.getByRole('button', { name: '관심 게임' })
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect(selected.locator('.interest-members')).toHaveCount(0)
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(selected.getByText('협동', { exact: true })).toBeVisible()
  await expect(selected.getByRole('img', { name: first.member.displayName + ' 프로필' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: '게임 찾기' })).toBeVisible()
  await expect(page.getByRole('region', { name: '친구들의 관심 게임' })).toHaveCount(0)
  await expect(page.locator('.interest-game')).toHaveCount(0)
  await selectInterestGame(page, 'Stardew', 'Stardew Valley')
  await expect(heart).toHaveAttribute('aria-pressed', 'true')

  const other = await browser.newContext()
  try {
    const friend = await other.newPage()
    await applySessionCookie({ cookie: second.cookie, page: friend })
    await friend.goto('/games')
    const card = await selectInterestGame(friend, 'Stardew', 'Stardew Valley')
    await expect(card.getByRole('img', { name: first.member.displayName + ' 프로필' })).toBeVisible()
    const friendHeart = card.getByRole('button', { name: '관심 게임' })
    await expect(friendHeart).toHaveAttribute('aria-pressed', 'false')
    await friendHeart.click()
    await expect(card.locator('.interest-members li')).toHaveCount(2)
    await card.getByRole('link', { name: '모집 만들기' }).click()
    await expect(friend).toHaveURL(/\/parties\/new\?gameAppId=413150/)
    await expect(friend.locator('.game-choice')).toContainText('Stardew Valley')
    await friend.goto('/games')
    await selectInterestGame(friend, 'Stardew', 'Stardew Valley')
    await friendHeart.click()
    await expect(card.locator('.interest-members li')).toHaveCount(1)
  } finally { await other.close() }

  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await page.reload()
  await selectInterestGame(page, 'Stardew', 'Stardew Valley')
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect(selected.locator('.interest-members')).toHaveCount(0)
})

test('a late tag refresh keeps the interest just submitted from the selected game', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '관심 응답 친구', role: 'member' })
  await seedCatalogGame({ appId: 620, imageUrl: null, name: 'Portal 2' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/games')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()

  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let receive!: (url: string) => void
  const firstPost = new Promise<string>((resolve) => { receive = resolve })
  let waiting = true
  await page.route('**/_serverFn/**', async (route) => {
    if (!waiting || route.request().method() !== 'POST') return route.continue()
    waiting = false
    const response = await route.fetch()
    receive(route.request().url())
    await held
    await route.fulfill({ response })
  })
  try {
    await page.getByLabel('게임 이름').fill('Portal')
    await page.getByRole('button', { name: '검색' }).click()
    await page.getByRole('option', { name: /Portal 2/ }).click()
    const tagUrl = await firstPost
    const selected = page.getByRole('region', { name: '선택한 게임' }).getByRole('button', { name: '관심 게임' })
    await selected.click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    const delivered = page.waitForResponse((response) => response.url() === tagUrl)
    release()
    await (await delivered).finished()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: '선택한 게임' }).getByRole('img', { name: member.member.displayName + ' 프로필' })).toBeVisible()
  } finally { release() }
})

test('unknown game links leave the draft empty and game search requires a member', async ({ page }) => {
  await page.goto('/games')
  await expect(page).toHaveURL(/\/login\?/)
  const member = await seedBrowserMember({ displayName: '모집 초안 친구', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/parties/new?gameAppId=123456789')
  await expect(page.getByRole('heading', { name: '모집 만들기' })).toBeVisible()
  await expect(page.locator('.game-choice')).toHaveCount(0)
  await expect(page.getByLabel('게임 이름')).toBeEnabled()
})

test('floating suggestions keep the search row stable and show only the selected game at both widths', async ({ page }, info) => {
  const member = await seedBrowserMember({ displayName: '하루', role: 'member' })
  const titles = [
    [413150, 'Stardew Valley'], [620, 'Portal 2'], [570, 'Dota 2'], [730, 'Counter-Strike 2'],
    [367520, 'Hollow Knight'], [548430, 'Deep Rock Galactic'], [105600, 'Terraria'],
  ] as const
  for (const [rank, [appId, name]] of titles.entries()) {
    await seedCatalogGame({ appId, imageUrl: null, name })
    await seedSearchMetadata({ aliases: [], appId, currentPlayers: 30000 - rank, koreanName: name })
  }
  const db = new Client({ connectionString })
  await db.connect()
  try {
    for (const displayName of ['은하', '가온', '다온']) {
      const friend = await seedAdditionalBrowserMember({ displayName, role: 'member' })
      await db.query('INSERT INTO game_interests (member_id, app_id) VALUES ($1, 413150)', [friend.member.id])
    }
    await db.query('UPDATE steam_games SET community_tags=$1, community_tags_checked_at=now() WHERE app_id=413150',
      [JSON.stringify([{ id: 1685, name: '협동' }, { id: 492, name: '인디' }])])
  } finally { await db.end() }
  await applySessionCookie({ cookie: member.cookie, page })
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/games')
    await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
    const input = page.getByRole('combobox', { name: '게임 이름' })
    const button = page.getByRole('button', { name: '검색', exact: true })
    await expect(page.getByRole('heading', { name: '친구들의 관심 게임' })).toHaveCount(0)
    await expect(page.getByText('아직 관심을 남긴 게임이 없습니다.', { exact: false })).toHaveCount(0)
    const row = await button.boundingBox()
    const field = await input.boundingBox()
    expect(Math.abs(row!.y - field!.y)).toBeLessThan(1)
    expect(Math.abs(row!.height - field!.height)).toBeLessThan(1)
    let resume!: () => void
    const hold = new Promise<void>(resolve => { resume = resolve })
    await page.route('**/_serverFn/**', async route => { await hold; await route.continue() }, { times: 1 })
    try {
      await input.focus()
      await expect(page.getByRole('status')).toHaveText('검색 중…')
      expect(await button.boundingBox()).toEqual(row)
    } finally { resume() }
    await expect(page.getByRole('option')).toHaveCount(titles.length + 2)
    expect(await input.boundingBox()).toEqual(field)
    await input.press('ArrowUp')
    await expect(input).toHaveAttribute('aria-activedescendant', /105600$/)
    await input.press('ArrowDown')
    await expect(input).toHaveAttribute('aria-activedescendant', /105600$/)
    if (process.env.CAPTURE_147) await page.screenshot({ path: info.outputPath(`games-search-${width}.png`) })
    await page.getByRole('heading', { name: '게임 찾기' }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await input.focus()
    await page.getByRole('option', { name: /Stardew Valley/ }).click()
    const selected = page.getByRole('region', { name: '선택한 게임' })
    const heart = selected.getByRole('button', { name: '관심 게임' })
    if ((await heart.getAttribute('aria-pressed')) !== 'true') await heart.click()
    await expect(heart).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.interest-game')).toHaveCount(1)
    if (width === 360) {
      await page.mouse.move(0, 0)
      for (const pressed of [false, true]) {
        await heart.press('Space')
        await expect(heart).toHaveAttribute('aria-pressed', String(pressed))
        await expect(heart.locator('svg path')).toHaveAttribute('fill', pressed ? 'currentColor' : 'none')
        const style = await heart.evaluate(el => {
          const css = getComputedStyle(el)
          return { border: css.borderTopColor, width: css.borderTopWidth, background: css.backgroundColor }
        })
        expect(style.width).toBe('1px')
        expect(style.border).toMatch(/^rgb\(/)
        expect(style.background).toMatch(/^rgb\(/)
        expect(style.border).not.toBe(style.background)
      }
    }
    await expect(selected.getByRole('link', { name: /Steam 상점/ })).toHaveAttribute('href', 'https://store.steampowered.com/app/413150/?cc=kr')
    await expect(selected.getByRole('link', { name: '모집 만들기' })).toHaveAttribute('href', '/parties/new?gameAppId=413150')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const card = selected.locator('.interest-game')
    const steam = card.getByRole('link', { name: /Steam 상점/ })
    await expect(steam).toHaveText('')
    await expect(card.getByText(/관심 \d+명/)).toHaveCount(0)
    const avatars = card.locator('.interest-members .avatar')
    await expect(avatars).toHaveCount(3)
    const [outer, heartBox, cover, title, store, first, next, last, create] = await Promise.all([
      card, card.getByRole('button', { name: '관심 게임' }), card.locator('.game-cover'),
      card.locator('strong'), steam, avatars.nth(0), avatars.nth(1), avatars.nth(2),
      card.getByRole('link', { name: '모집 만들기' }),
    ].map(element => element.boundingBox()))
    if (!outer || !heartBox || !cover || !title || !store || !first || !next || !last || !create) throw new Error('Missing game card element')
    const padding = width <= 700 ? 16 : 20
    expect(heartBox.x - outer.x).toBeCloseTo(padding + 1 + (width <= 700 ? 3 : 0))
    expect(store.x - (title.x + title.width)).toBeCloseTo(0)
    if (width <= 520) {
      expect(outer.width - cover.width).toBeCloseTo(2 * (padding + 1), 0)
      expect(Math.abs(cover.height - cover.width * 215 / 460)).toBeLessThan(1)
      expect(cover.y + cover.height).toBeLessThanOrEqual(title.y)
    } else {
      expect(outer.height - cover.height).toBeCloseTo(2 * (padding + 1), 0)
    }
    expect(next.x).toBeLessThan(first.x + first.width)
    expect(first.width).toBeLessThanOrEqual(24)
    expect(Math.abs(last.x + last.width - create.x - create.width)).toBeLessThan(1)
    expect(outer.y + outer.height - create.y - create.height).toBeCloseTo(padding + 1)
    if (process.env.CAPTURE_147) {
      if (width === 360) await page.getByRole('heading', { name: '게임 찾기' }).evaluate(el => el.scrollIntoView({ block: 'start' }))
      await page.screenshot({ path: info.outputPath(`games-cards-${width}.png`), fullPage: width > 360 })
    }
  }
})

test('narrow interest cards keep a long title, missing cover and recruitment link usable', async ({ page }) => {
  const viewer = await seedBrowserMember({ displayName: '긴 제목 확인', role: 'member' })
  const name = '아주긴게임이름'.repeat(9)
  await seedCatalogGame({ appId: 620, imageUrl: null, name })
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query('INSERT INTO game_interests (member_id, app_id) VALUES ($1, 620)', [viewer.member.id])
  } finally { await db.end() }
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.route('**/620/header.jpg', route => route.fulfill({ status: 404 }))
  for (const width of [360, 521, 701]) {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/games')
    await selectInterestGame(page, name.slice(0, 9), name)
    const card = page.locator('.interest-game')
    await expect(card.getByRole('img', { name: '게임 이미지 없음' })).toBeVisible()
    const title = await card.getByText(name, { exact: true }).boundingBox()
    const steam = await card.getByRole('link', { name: name + ' Steam 상점 (새 창)' }).boundingBox()
    const member = await card.getByRole('img', { name: '긴 제목 확인 프로필' }).boundingBox()
    const create = await card.getByRole('link', { name: '모집 만들기' }).boundingBox()
    if (!title || !steam || !member || !create) throw new Error('Missing narrow card controls')
    expect(title.x + title.width).toBeLessThanOrEqual(steam.x + 1)
    expect(steam.x + steam.width).toBeLessThanOrEqual(member.x + 1)
    expect(member.y + member.height).toBeLessThanOrEqual(create.y)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('scrolls and pages through ten ranked search results from either picker', async ({ page }) => {
  const viewer = await seedBrowserMember({ displayName: '게임 검색 회원', role: 'member' })
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query(`INSERT INTO steam_games(app_id,name) SELECT 930000+i,
      CASE WHEN i=22 THEN 'Bean Eviscerates' ELSE 'Viscera '||lpad(i::text,2,'0') END FROM generate_series(0,22) i`)
    await db.query(`INSERT INTO steam_kr_store_items(app_id,review_count,checked_at)
      SELECT 930000+i, CASE WHEN i=22 THEN 90000 ELSE 100-i END,now() FROM generate_series(0,22) i`)
  } finally { await db.end() }
  await applySessionCookie({ cookie: viewer.cookie, page })
  for (const path of ['/games', '/parties/new']) {
    await page.goto(path)
    const input = page.getByRole('combobox', { name: '게임 이름' })
    await input.fill('viscera')
    const list = page.getByRole('listbox')
    const options = list.getByRole('option')
    await expect(options).toHaveCount(10)
    await expect(options.first()).toContainText('Viscera 00')
    expect(await list.evaluate(el => el.clientHeight < el.scrollHeight)).toBe(true)
    if (path === '/games') {
      await page.route('**/_serverFn/**', route => route.abort(), { times: 1 })
      await list.evaluate(el => { el.scrollTop = el.scrollHeight })
      await page.getByRole('button', { name: '다음 결과 다시 시도' }).click()
    } else {
      await input.press('ArrowUp')
      await input.press('ArrowDown')
    }
    await expect(options).toHaveCount(20)
    await list.evaluate(el => { el.scrollTop = el.scrollHeight })
    await expect(options).toHaveCount(23)
    await expect(options.last()).toContainText('Bean Eviscerates')
    expect(new Set(await options.allTextContents()).size).toBe(23)
    await options.last().click()
    await expect(page.getByText('Bean Eviscerates', { exact: true })).toBeVisible()
  }

  await page.goto('/games')
  const input = page.getByRole('combobox', { name: '게임 이름' })
  await input.fill('viscera')
  const list = page.getByRole('listbox')
  await expect(list.getByRole('option')).toHaveCount(10)
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  let started!: () => void
  const requested = new Promise<void>(resolve => { started = resolve })
  await page.route('**/_serverFn/**', async route => {
    const response = await route.fetch()
    started()
    await held
    await route.fulfill({ response })
  }, { times: 1 })
  try {
    await list.evaluate(el => { el.scrollTop = el.scrollHeight })
    await requested
    await input.fill('Bean')
    await expect(list.getByRole('option')).toHaveCount(1)
    await expect(list.getByRole('option')).toContainText('Bean Eviscerates')
    const delivered = page.waitForResponse(response => response.url().includes('_serverFn'))
    release()
    await (await delivered).finished()
    await expect(list.getByRole('option')).toHaveCount(1)
  } finally { release() }
})
