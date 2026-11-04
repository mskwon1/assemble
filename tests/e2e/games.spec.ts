import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember, seedBrowserSession } from './identity-fixtures'

const connectionString = 'postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('active member searches the local Steam catalog, selects a game, and sees an image fallback', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '게임 검색 친구', role: 'member' })
  await seedCatalogGame({ appId: 413150, imageUrl: null, name: 'Stardew Valley' })
  await applySessionCookie({ cookie: seeded.cookie, page })

  await page.goto('/')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('link', { name: '모집에 사용할 게임 찾기' }).click()
  await expect(page).toHaveURL('/games')
  await expect(page.getByRole('heading', { name: '게임 찾기' })).toBeVisible()
  await page.getByLabel('게임 이름').fill('Stardew')
  await page.getByRole('button', { name: '검색' }).click()
  await expect(page.getByRole('button', { name: /Stardew Valley/ })).toBeVisible()
  await expect(page.getByRole('img', { name: '게임 이미지 없음' })).toBeVisible()
  await page.getByRole('button', { name: /Stardew Valley/ }).press('Enter')
  await expect(page.getByText('선택됨')).toBeVisible()
  await expect(page.locator('.game-choice')).toHaveText('선택됨 Stardew Valley')
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') {
    await page.setViewportSize({ height: 844, width: 390 })
    await page.screenshot({ fullPage: true, path: '/private/tmp/game-resume/t05-games-390.png' })
    await page.setViewportSize({ height: 900, width: 1280 })
    await page.screenshot({ fullPage: true, path: '/private/tmp/game-resume/t05-games-1280.png' })
  }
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
  await expect(page.getByRole('button', { name: /Tom Clancy The Division/ })).toBeVisible()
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
