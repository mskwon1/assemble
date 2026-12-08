import { expect, test, type Page } from '@playwright/test'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember } from './identity-fixtures'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

async function expectViewportFit(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

async function holdClientScripts(page: Page): Promise<() => void> {
  let resume!: () => void
  const gate = new Promise<void>((resolve) => { resume = resolve })
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() === 'script') await gate
    await route.continue()
  })
  return resume
}

test('hydration keeps the first guide link under a pressed pointer', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '가이드 스크롤', role: 'admin' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.setViewportSize({ width: 360, height: 900 })
  const resume = await holdClientScripts(page)
  await page.goto('/guide', { waitUntil: 'commit' })
  const link = page.getByRole('link', { name: '가능한 시간 다시 제출' })
  const shell = page.locator('.app-shell')
  try {
    await expect(shell).toHaveAttribute('data-app-ready', 'false')
    await expect(link).toHaveCSS('font-weight', '600')
    await link.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await link.click({ trial: true })
    const point = await link.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    })
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    expect(await link.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), point)).toBe(true)
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
  } finally {
    resume()
  }
  await expect(shell).toHaveAttribute('data-app-ready', 'true')
  await page.mouse.up()
  await expect(page).toHaveURL(/#guide-availability$/)
  await expect(page.locator('#guide-availability')).toBeInViewport()
})

test('the first guide fragment survives hydration, keyboard navigation and browser history', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '가이드 첫 이동', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.setViewportSize({ width: 360, height: 900 })
  const resume = await holdClientScripts(page)
  await page.goto('/guide', { waitUntil: 'commit' })
  const shell = page.locator('.app-shell')
  const link = page.getByRole('link', { name: '가능한 시간 다시 제출' })
  const target = page.locator('#guide-availability')
  try {
    await expect(shell).toHaveAttribute('data-app-ready', 'false')
    await link.click()
    await expect(page).toHaveURL(/#guide-availability$/)
  } finally {
    resume()
  }
  await expect(shell).toHaveAttribute('data-app-ready', 'true')
  await expect(page).toHaveURL(/#guide-availability$/)
  await expect(target).toBeInViewport()
  await page.goBack()
  await expect(page).toHaveURL(/\/guide$/)
  await page.goForward()
  await expect(page).toHaveURL(/#guide-availability$/)
  await expect(target).toBeInViewport()
  await page.goBack()
  await link.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#guide-availability$/)
  await expect(target).toBeInViewport()
  await page.goto('/guide#guide-availability')
  await page.reload()
  await expect(shell).toHaveAttribute('data-app-ready', 'true')
  await expect(page).toHaveURL(/#guide-availability$/)
  await expect(target).toBeInViewport()
})

test('guide is member-only and a restored session returns to the guide', async ({ page }) => {
  await page.goto('/guide')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fguide$/)
  const destination = new URL(page.url()).searchParams.get('returnTo')
  expect(destination).toBe('/guide')

  const member = await seedBrowserMember({ displayName: '가이드 복귀 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto(destination!)
  await expect(page).toHaveURL(/\/guide$/)
  await expect(page.getByRole('heading', { name: '어셈블 이용 가이드', exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: '어셈블 이용 가이드', exact: true })).toBeVisible()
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
    { label: '열린 모집 보기', path: '/parties', heading: '열린 모집' },
    { label: '모집 만들기', path: '/parties/new', heading: '모집 만들기' },
    { label: '캘린더 보기', path: '/calendar', heading: '캘린더' },
  ] as const

  for (const destination of destinations) {
    await page.goto('/guide')
    await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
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

    await expect(page.getByRole('heading', { name: '어셈블 이용 가이드', exact: true })).toBeVisible()
    const flow = page.getByRole('region', { name: '모집부터 일정 확정까지' })
    await expect(flow.getByText('전원 동의')).toBeVisible()
    await expect(flow.getByText('일정 확정', { exact: true })).toBeVisible()
    await flow.getByRole('link', { name: '가능한 시간 다시 제출' }).click()
    await expect(page).toHaveURL(/#guide-availability$/)
    await expect(page.locator('#guide-availability')).toBeInViewport()
    const steps = page.getByRole('list', { name: '약속을 잡는 순서' }).getByRole('listitem')
    await expect(steps).toHaveCount(3)
    const discord = page.getByRole('region', { name: 'Discord로 모집·참가하기' })
    await page.getByRole('link', { name: 'Discord 명령어로 모집하는 방법' }).click()
    await expect(page).toHaveURL(/#guide-discord$/)
    const heading = discord.getByRole('heading', { level: 2 })
    await expect(heading).toBeInViewport()
    await expect.poll(() => heading.evaluate(el => {
      const box = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })).toBe(true)
    for (const command of ['/약속 만들기', '/약속 목록', '/약속 내일정', '/약속 마감']) {
      await expect(discord.getByText(command, { exact: true }).first()).toBeVisible()
    }
    for (const step of [...await steps.all(), discord, page.getByRole('region', { name: 'Discord DM 알림' })]) {
      const examples = step.getByRole('link', { name: /원본 보기/ })
      await expect(examples).toHaveCount(2)
      for (const link of await examples.all()) {
        const image = link.getByRole('img')
        await image.scrollIntoViewIfNeeded()
        await expect(image).toHaveAccessibleName(/.+/)
        await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true)
        await expect(link).toHaveAttribute('href', (await image.getAttribute('src'))!)
      }
    }
    const details = page.locator('details').filter({ has: page.getByText('모두 함께할 수 있는 시간이 없으면 어떻게 합니까?', { exact: true }) })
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
    await discord.screenshot({ path: testInfo.outputPath('discord-recruitment.png'), style: '.shell-header { visibility: hidden }' })
    await page.screenshot({ path: testInfo.outputPath('guide.png'), fullPage: true })
  })
}
