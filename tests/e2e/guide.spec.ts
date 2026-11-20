import { expect, test, type Page } from '@playwright/test'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember } from './identity-fixtures'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

async function expectViewportFit(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('guide is member-only and a restored session returns to the guide', async ({ page }) => {
  await page.goto('/guide')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fguide$/)
  const destination = new URL(page.url()).searchParams.get('returnTo')
  expect(destination).toBe('/guide')

  const member = await seedBrowserMember({ displayName: '가이드 복귀 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto(destination!)
  await expect(page).toHaveURL(/\/guide$/)
  await expect(page.getByRole('heading', { name: '게임 약속 이용 가이드', exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: '게임 약속 이용 가이드', exact: true })).toBeVisible()
})

test('home and settings lead members to the guide', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '가이드 진입 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })

  await page.goto('/')
  await page.getByRole('link', { name: '이용 가이드', exact: true }).click()
  await expect(page).toHaveURL(/\/guide$/)

  await page.goto('/settings')
  await page.getByRole('link', { name: '이용 가이드', exact: true }).click()
  await expect(page).toHaveURL(/\/guide$/)
})

test('guide links each step to the relevant action', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '가이드 링크 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })

  const destinations = [
    { label: 'DM 수신 설정', path: '/settings', heading: '내 설정' },
    { label: '열린 모집 보기', path: '/', heading: '게임 약속' },
    { label: '모집 만들기', path: '/parties/new', heading: '모집 만들기' },
    { label: '캘린더 보기', path: '/calendar', heading: '캘린더' },
  ] as const

  for (const destination of destinations) {
    await page.goto('/guide')
    await page.getByRole('link', { name: destination.label, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${destination.path.replaceAll('/', '\\/')}$`))
    await expect(page.getByRole('heading', { name: destination.heading, exact: true })).toBeVisible()
  }
})

for (const width of [360, 1280] as const) {
  test(`guide stays readable and FAQ works with the keyboard at ${width}px`, async ({ page }, testInfo) => {
    const member = await seedBrowserMember({ displayName: `가이드 ${width}`, role: 'member' })
    await applySessionCookie({ cookie: member.cookie, page })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/guide')

    await expect(page.getByRole('heading', { name: '게임 약속 이용 가이드', exact: true })).toBeVisible()
    const details = page.locator('details').filter({ has: page.getByText('모두 함께할 수 있는 시간이 없으면 어떻게 하나요?', { exact: true }) })
    const question = details.locator('summary')
    await expect(details).not.toHaveAttribute('open', '')
    await question.focus()
    await page.keyboard.press('Enter')
    await expect(details).toHaveAttribute('open', '')
    await expect(details.getByText(/새 기간이 정해지면/)).toBeVisible()
    await expectViewportFit(page)
    await page.keyboard.press('Enter')
    await expect(details).not.toHaveAttribute('open', '')
    await expectViewportFit(page)
    await page.screenshot({ path: testInfo.outputPath('guide.png'), fullPage: true })
  })
}
