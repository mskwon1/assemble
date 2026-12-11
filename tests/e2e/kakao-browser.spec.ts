import { expect, test, type Page } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const android = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/123 Mobile Safari/537.36 KAKAOTALK 11.0'
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_3 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 11.0'
const login = (page: Page) => page.getByRole('button', { name: 'Discord로 로그인' })
const external = (page: Page) => page.getByRole('link', { name: '기본 브라우저로 열기' })

// Stop at the OS boundary. Observe both the automatic attempt and real user clicks.
async function observeHandoff(page: Page) {
  const targets: string[] = []
  await page.exposeFunction('recordKakaoLink', (url: string) => { targets.push(url) })
  await page.addInitScript(() => {
    document.addEventListener('click', event => {
      const link = event.target
      if (!(link instanceof HTMLAnchorElement) || link.protocol !== 'kakaotalk:') return
      event.preventDefault()
      const record = (window as Window & { recordKakaoLink?: (url: string) => void }).recordKakaoLink
      record?.(link.href)
    }, true)
  })
  return targets
}

test.beforeAll(prepareBrowserDatabase)

for (const browserName of ['chromium', 'webkit'] as const) {
  test(browserName + ' tries once, allows manual retry and preserves the destination for either browser session', async ({ playwright, baseURL }) => {
    const browser = await playwright[browserName].launch()
    try {
      const page = await browser.newPage({ baseURL, userAgent: browserName === 'chromium' ? android : iphone, viewport: { width: 360, height: 780 } })
      const targets = await observeHandoff(page)
      await page.goto('/calendar')
      await expect(login(page)).toBeEnabled()
      await expect.poll(() => targets.length).toBe(1)
      const handoff = new URL(targets[0]!)
      expect(handoff.protocol + '//' + handoff.host + handoff.pathname).toBe('kakaotalk://web/openExternal')
      const entry = handoff.searchParams.get('url')!
      expect(entry).toBe(baseURL + '/login?external=kakao&returnTo=%2Fcalendar')
      await page.reload()
      await expect(external(page)).toBeVisible()
      await external(page).click()
      await expect.poll(() => targets.length).toBe(2)
      expect(targets[1]).toBe(targets[0])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.evaluate(() => sessionStorage.clear())
      await page.goto(entry)
      await expect(external(page)).toBeVisible()
      await page.route('**/api/auth/sign-in/social', route => route.fulfill({ status: 503, json: {} }))
      const start = page.waitForRequest('**/api/auth/sign-in/social')
      await login(page).click()
      expect((await start).postDataJSON().callbackURL).toBe('/calendar')
      await expect(page.getByRole('alert')).toContainText('Discord 로그인을 시작하지 못했습니다')
      expect(targets).toHaveLength(2)

      const member = await seedBrowserMember({ displayName: '기본 브라우저', role: 'member' })
      const other = await browser.newPage()
      await applySessionCookie({ cookie: member.cookie, origin: baseURL, page: other })
      await other.goto(entry)
      await expect(other).toHaveURL(baseURL + '/calendar')
      await expect(other.getByRole('heading', { name: '캘린더' })).toBeVisible()
      const renewed = (await other.context().cookies()).find(item => item.name === 'better-auth.session_token')
      expect(renewed!.expires * 1000).toBeGreaterThan(Date.now() + 29 * 86_400_000)
    } finally {
      await browser.close()
    }
  })
}

test.describe('KakaoTalk boundaries', () => {
  test.use({ userAgent: android })

  test('keeps signed-in members and enrollment attempts in their browser, without consuming a preview', async ({ page }) => {
    const member = await seedBrowserMember({ displayName: '이미 로그인', role: 'member' })
    const targets = await observeHandoff(page)
    const token = randomBytes(32).toString('base64url')
    const path = '/invite/' + token
    const db = new Client({ connectionString: testDatabaseUrl })
    await db.connect()
    try {
      await db.query("INSERT INTO invitations(workspace_id,token_hash,expires_at) VALUES(1,$1,now()+interval '1 day')", [createHash('sha256').update(token).digest('hex')])
      await applySessionCookie({ cookie: member.cookie, page })
      await page.goto(path)
      await expect(login(page)).toBeEnabled()
      await expect(external(page)).toHaveCount(0)
      await page.goto('/')
      await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
      await page.context().clearCookies()
      for (const url of ['/login', '/login?error=access_denied&returnTo=%2F', '/login?flow=held&enrollment=server', '/login?returnTo=%2F&code=secret', '/login?returnTo=%2F%2Funtrusted.invalid']) {
        await page.goto(url)
        await expect(login(page)).toBeEnabled()
        if (url !== '/login') await expect(external(page)).toHaveCount(0)
      }
      await page.goto('/invite/invalid')
      await expect(page.getByRole('heading', { name: '사용할 수 없는 초대입니다' })).toBeVisible()
      expect(targets).toHaveLength(0)
      await page.goto(path)
      await expect.poll(() => targets.length).toBe(1)
      expect(new URL(targets[0]!).searchParams.get('url')).toBe(page.url() + '?external=kakao')
      expect((await db.query('SELECT 1 FROM enrollment_intents')).rows).toHaveLength(0)
      await page.route('**/api/auth/sign-in/social', route => route.fulfill({ status: 503, json: {} }))
      const start = page.waitForRequest('**/api/auth/sign-in/social')
      await login(page).click()
      expect((await start).headers()['x-assemble-enrollment-flow']).toMatch(/^[a-f0-9]{64}$/)
      expect((await db.query('SELECT 1 FROM enrollment_intents')).rows).toHaveLength(1)
    } finally {
      await db.end()
    }
  })

  test('keeps manual opening available when storage is denied', async ({ page }) => {
    const targets = await observeHandoff(page)
    await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Blocked', 'SecurityError') },
    }))
    await page.goto('/')
    await expect(external(page)).toBeVisible()
    await expect(login(page)).toBeEnabled()
    expect(targets).toHaveLength(0)
    await external(page).click()
    await expect.poll(() => targets.length).toBe(1)
  })
})

test('does not offer the app scheme outside KakaoTalk', async ({ page }) => {
  await page.goto('/calendar')
  await expect(login(page)).toBeEnabled()
  await expect(external(page)).toHaveCount(0)
})
