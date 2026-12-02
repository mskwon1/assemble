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
  await expect(page.getByText('Steam 인기 게임 · 1개')).toBeVisible()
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
  await page.getByLabel('게임 이름').fill('Stardew')
  await page.getByRole('button', { name: '검색' }).click()
  await page.getByRole('option', { name: /Stardew Valley/ }).click()
  const firstToggle = page.locator('button[aria-pressed]').first()
  await expect(firstToggle).toHaveAttribute('aria-pressed', 'false')
  await firstToggle.click()
  await expect(page.getByRole('list', { name: '관심을 표시한 친구' }).first()).toContainText(first.member.displayName)
  const board = page.getByRole('region', { name: '친구들의 관심 게임' })
  await expect(board.getByText('협동', { exact: true })).toBeVisible()
  await expect(board.locator('button[aria-pressed]')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(board.locator('button[aria-pressed]')).toHaveAttribute('aria-pressed', 'true')

  const beforeHydration = await browser.newContext({ javaScriptEnabled: false })
  try {
    const staticPage = await beforeHydration.newPage()
    await applySessionCookie({ cookie: second.cookie, page: staticPage })
    await staticPage.goto('/games')
    await expect(staticPage.getByRole('region', { name: '친구들의 관심 게임' }).getByRole('button', { name: '관심 게임' })).toBeDisabled()
  } finally { await beforeHydration.close() }

  const other = await browser.newContext()
  try {
    const friend = await other.newPage()
    await applySessionCookie({ cookie: second.cookie, page: friend })
    await friend.goto('/games')
    const friendBoard = friend.getByRole('region', { name: '친구들의 관심 게임' })
    await expect(friendBoard).toContainText('1명')
    await expect(friendBoard.getByRole('list', { name: '관심을 표시한 친구' })).toContainText(first.member.displayName)
    const secondToggle = friendBoard.locator('button[aria-pressed]')
    await expect(secondToggle).toHaveAttribute('aria-pressed', 'false')
    await secondToggle.click()
    await expect(friendBoard).toContainText('2명')
    await expect(friendBoard.getByRole('list', { name: '관심을 표시한 친구' })).toContainText(second.member.displayName)
    await friendBoard.getByRole('link', { name: /모집/ }).click()
    await expect(friend).toHaveURL(/\/parties\/new\?gameAppId=413150/)
    await expect(friend.locator('.game-choice')).toContainText('Stardew Valley')
    await friend.goto('/games')
    await secondToggle.click()
    await expect(friendBoard).toContainText('1명')
    await expect(friendBoard).not.toContainText(second.member.displayName)
  } finally { await other.close() }

  await page.reload()
  await board.locator('button[aria-pressed]').click()
  await expect(board.getByText('Stardew Valley', { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(board.locator('button[aria-pressed]')).toHaveCount(0)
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
    const selected = page.locator('button[aria-pressed]').first()
    await selected.click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    const delivered = page.waitForResponse((response) => response.url() === tagUrl)
    release()
    await (await delivered).finished()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('region', { name: '친구들의 관심 게임' })).toContainText('1명')
  } finally { release() }
})

test('unknown game links leave the draft empty and the interest board requires a member', async ({ page }) => {
  await page.goto('/games')
  await expect(page).toHaveURL(/\/login\?/)
  const member = await seedBrowserMember({ displayName: '모집 초안 친구', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/parties/new?gameAppId=123456789')
  await expect(page.getByRole('heading', { name: '모집 만들기' })).toBeVisible()
  await expect(page.locator('.game-choice')).toHaveCount(0)
  await expect(page.getByLabel('게임 이름')).toBeEnabled()
})

test('floating suggestions keep the search row and following section stable at both widths', async ({ page }, info) => {
  const member = await seedBrowserMember({ displayName: '하루', role: 'member' })
  const titles = [
    [413150, 'Stardew Valley'], [620, 'Portal 2'], [570, 'Dota 2'], [730, 'Counter-Strike 2'],
    [367520, 'Hollow Knight'], [548430, 'Deep Rock Galactic'], [105600, 'Terraria'],
  ] as const
  for (const [rank, [appId, name]] of titles.entries()) {
    await seedCatalogGame({ appId, imageUrl: null, name })
    await seedSearchMetadata({ aliases: [], appId, currentPlayers: 30000 - rank, koreanName: name })
  }
  await applySessionCookie({ cookie: member.cookie, page })
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/games')
    await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
    const input = page.getByRole('combobox', { name: '게임 이름' })
    const button = page.getByRole('button', { name: '검색', exact: true })
    const board = page.getByRole('heading', { name: '친구들의 관심 게임' })
    const row = await button.boundingBox()
    const field = await input.boundingBox()
    const before = await board.boundingBox()
    expect(Math.abs(row!.y - field!.y)).toBeLessThan(1)
    expect(Math.abs(row!.height - field!.height)).toBeLessThan(1)
    let resume!: () => void
    const hold = new Promise<void>(resolve => { resume = resolve })
    await page.route('**/_serverFn/**', async route => { await hold; await route.continue() }, { times: 1 })
    try {
      await input.focus()
      await expect(page.getByRole('status')).toHaveText('검색 중…')
      expect(await button.boundingBox()).toEqual(row)
      expect(await board.boundingBox()).toEqual(before)
    } finally { resume() }
    await expect(page.getByRole('option')).toHaveCount(5)
    expect(await board.boundingBox()).toEqual(before)
    await input.press('ArrowUp')
    await expect(input).toHaveAttribute('aria-activedescendant', /367520$/)
    await input.press('ArrowDown')
    await expect(input).toHaveAttribute('aria-activedescendant', /367520$/)
    if (process.env.CAPTURE_147) await page.screenshot({ path: info.outputPath(`games-search-${width}.png`) })
    await page.getByRole('heading', { name: '게임 찾기' }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await input.focus()
    await page.getByRole('option', { name: /Stardew Valley/ }).click()
    const selected = page.getByRole('region', { name: '선택한 게임' })
    const heart = selected.getByRole('button', { name: '관심 게임' })
    if ((await heart.getAttribute('aria-pressed')) !== 'true') await heart.click()
    const friends = page.getByRole('region', { name: '친구들의 관심 게임' })
    await expect(friends.getByRole('button', { name: '관심 게임' })).toHaveAttribute('aria-pressed', 'true')
    await expect(selected.getByRole('link', { name: /Steam 상점/ })).toHaveAttribute('href', 'https://store.steampowered.com/app/413150/?cc=kr')
    await expect(friends.getByRole('link', { name: '모집 만들기' })).toHaveAttribute('href', '/parties/new?gameAppId=413150')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const section of [selected, friends]) {
      const heartBox = await section.getByRole('button', { name: '관심 게임' }).boundingBox()
      const createBox = await section.getByRole('link', { name: '모집 만들기' }).boundingBox()
      expect(Math.abs(heartBox!.y - createBox!.y)).toBeLessThan(1)
    }
    if (process.env.CAPTURE_147) {
      if (width === 360) await page.getByRole('heading', { name: '게임 찾기' }).evaluate(el => el.scrollIntoView({ block: 'start' }))
      await page.screenshot({ path: info.outputPath(`games-cards-${width}.png`), fullPage: width > 360 })
    }
  }
})
