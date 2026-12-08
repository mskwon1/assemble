import { expect, test } from '@playwright/test'
import { applySessionCookie, prepareBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { openAccountMenu } from './shell-helpers'

test.use({ storageState: { cookies: [], origins: [] } })
test.beforeAll(prepareBrowserDatabase)

test('guest choice survives reload and is present in the first HTML, even without JavaScript', async ({ browser, context, page }) => {
  await context.addCookies([{ name: 'assemble_theme', value: 'unknown', url: 'http://127.0.0.1:3100' }])
  await page.goto('/login')
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  const light = page.getByRole('button', { name: '라이트', exact: true })
  await expect(light).toBeEnabled()
  await light.focus()
  await light.press('Enter')
  await expect(root).toHaveCSS('color-scheme', 'light')
  await expect(light).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'light')
  const initial = await context.request.get('/install')
  expect(await initial.text()).toMatch(/<html[^>]*data-theme="light"/)
  const cookies = await context.storageState()
  const fresh = await browser.newContext({ javaScriptEnabled: false, storageState: cookies })
  try {
    const second = await fresh.newPage()
    await second.goto('http://127.0.0.1:3100/invite/invalid')
    await expect(second.locator('body')).toHaveCSS('background-color', 'rgb(242, 243, 245)')
    await expect(second.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#F2F3F5')
  } finally { await fresh.close() }
  const tab = await context.newPage()
  await tab.goto('/login')
  await tab.getByRole('button', { name: '다크', exact: true }).click()
  await page.bringToFront()
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await expect(root).toHaveAttribute('data-theme', 'dark')
})

test('a member can switch while creating a party without losing an unsaved description', async ({ page }) => {
  const member = await seedReadyBrowserMember({ displayName: '테마 확인 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/parties/new')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const description = page.getByPlaceholder('오세요 오세요 다 오세요')
  await description.fill('금요일 저녁에 모입시다.')
  await openAccountMenu(page)
  await page.getByRole('button', { name: '라이트', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(description).toHaveValue('금요일 저녁에 모입시다.')
  await page.getByRole('link', { name: '내 설정', exact: true }).click()
  await expect(page).toHaveURL('/settings')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light')
})

test('a blocked preference cookie still allows switching the current document', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(document, 'cookie', {
    get: () => '', set: () => { throw new DOMException('Unavailable', 'SecurityError') },
  }))
  await page.goto('/login')
  await page.getByRole('button', { name: '라이트', exact: true }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
