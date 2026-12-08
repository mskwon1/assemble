import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedBrowserSession, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('home lists ongoing and upcoming confirmed schedules in start order', async ({ page }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '별빛', role: 'member' })
  const now = Date.now()
  for (const [index, [name, startsIn, endsIn]] of ([
    ['진행 중', -1, 1], ['다음 주', 168, 170], ['종료됨', -24, -22], ['오늘 저녁', 6, 8],
  ] as const).entries()) {
    await seedFinalSchedule(viewer.member.id!, {
      name, appId: 984010 + index,
      startsAt: new Date(now + startsIn * 3_600_000).toISOString(),
      endsAt: new Date(now + endsIn * 3_600_000).toISOString(),
    })
  }
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.goto('/')
  const cards = page.getByRole('region', { name: '내 약속', exact: true }).locator('.card-detail-link')
  await expect(cards).toHaveText(['진행 중', '오늘 저녁', '다음 주'])
  await page.getByRole('link', { name: '내 약속 전체 보기' }).click()
  await expect(page).toHaveURL('/me/parties')
  await expect(page.getByRole('link', { name: '종료됨', exact: true })).toBeVisible()
})

test('confirmed calendar mounts after hydration without a calendar mismatch', async ({ page }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '수화 검증 회원', role: 'member' })
  const hydrationErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('A tree hydrated but some attributes')) hydrationErrors.push(message.text())
  })
  await page.clock.install({ time: new Date('2026-11-05T00:00:00.000Z') })
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.goto('/calendar')
  await expect(page.getByTestId('confirmed-calendar')).toHaveAttribute('aria-busy', 'false')
  expect(hydrationErrors).toEqual([])
})

test('an active invited nonparticipant sees final schedules through SSR, reload, and client navigation', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '캘린더 방장', role: 'member' })
  const viewer = await seedAdditionalReadyBrowserMember({ displayName: '캘린더 구경꾼', role: 'member' })
  if (!host.member.id) throw new Error('Host is required.')
  const eventId = await seedFinalSchedule(host.member.id)
  const context = await browser.newContext({ timezoneId: 'America/Los_Angeles' })
  try {
    const page = await context.newPage()
    await page.clock.install({ time: new Date('2026-11-05T00:00:00.000Z') })
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/calendar', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: '캘린더' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^자정 넘는 확정 게임/ }).first()).toBeVisible()
    await page.getByRole('button', { name: /^자정 넘는 확정 게임/ }).first().click()
    await expect(page.getByText('11월 30일 오후 11:30–12월 1일 오전 12:30')).toBeVisible()
    const event = page.locator(`a[href="/parties/${eventId}"]`).first()
    await expect(event).toBeVisible()
    await event.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/parties/${eventId}$`))
    await page.getByRole('link', { name: '캘린더' }).click()
    await expect(page).toHaveURL(/\/calendar$/)
    await page.reload()
    await expect(page.getByRole('button', { name: /^자정 넘는 확정 게임/ }).first()).toBeVisible()
  } finally { await context.close() }
})

test('calendar controls remain keyboard usable on mobile and retain a user view within its breakpoint', async ({ browser }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '모바일 캘린더', role: 'member' })
  const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/calendar')
    await expect(page.getByRole('button', { name: '월', pressed: true })).toBeVisible()
    await expect(page.getByTestId('confirmed-calendar')).toBeVisible()
    await expect(page.getByTestId('calendar-empty')).toBeVisible()
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    await page.getByRole('button', { name: '주' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: '주', pressed: true })).toBeVisible()
    await page.setViewportSize({ width: 600, height: 844 })
    await expect(page.getByRole('button', { name: '주', pressed: true })).toBeVisible()
  } finally { await context.close() }
})

test('inactive and anonymous requests cannot access the calendar', async ({ page }) => {
  await page.goto('/calendar')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fcalendar$/)
  const inactive = await seedBrowserSession({ displayName: '비활성 회원', role: 'member', state: 'inactive' })
  await applySessionCookie({ cookie: inactive.cookie, page })
  await page.goto('/calendar')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fcalendar$/)
})

test('UTC and Los Angeles browsers render the identical Korean-time overnight schedule', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '시간대 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host is required.')
  await seedFinalSchedule(host.member.id)
  for (const timezoneId of ['UTC', 'America/Los_Angeles']) {
    const context = await browser.newContext({ timezoneId })
    try {
      const page = await context.newPage()
      await page.clock.install({ time: new Date('2026-11-05T00:00:00.000Z') })
      await applySessionCookie({ cookie: host.cookie, page })
      await page.goto('/calendar')
      await page.getByRole('button', { name: /^자정 넘는 확정 게임/ }).first().click()
      await expect(page.getByText('11월 30일 오후 11:30–12월 1일 오전 12:30')).toBeVisible()
    } finally { await context.close() }
  }
})

test('view and date survive month navigation, including an empty next month', async ({ page }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '날짜 보존 회원', role: 'member' })
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.clock.install({ time: new Date('2026-11-05T00:00:00.000Z') })
  await page.goto('/calendar')
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible()
  await expect(page.getByRole('button', { name: '월', pressed: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '주' })).toBeEnabled()
  await page.getByRole('button', { name: '주' }).click()
  await expect(page.getByRole('button', { name: '주', pressed: true })).toBeVisible()
  const title = page.getByTestId('confirmed-calendar').getByRole('heading')
  const before = await title.textContent()
  for (let index = 0; index < 5; index += 1) await page.getByRole('button', { name: '다음' }).click()
  await expect(title).not.toHaveText(before ?? '')
  await expect(title).toContainText('12월')
  await expect(page.getByRole('button', { name: '주', pressed: true })).toBeVisible()
  await expect(page.getByText('자정 넘는 확정 게임')).toHaveCount(0)
  await expect(page.getByTestId('confirmed-calendar')).toBeVisible()
})

test('an aborted real calendar request exposes retry and a delayed earlier response cannot replace the latest range', async ({ page }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '복원력 회원', role: 'member' })
  if (!viewer.member.id) throw new Error('Viewer is required.')
  await seedFinalSchedule(viewer.member.id, { appId: 991011, endsAt: '2026-10-15T15:30:00.000Z', name: '이전 달 일정', startsAt: '2026-10-15T14:30:00.000Z' })
  await seedFinalSchedule(viewer.member.id, { appId: 991012, endsAt: '2026-11-15T15:30:00.000Z', name: '현재 달 일정', startsAt: '2026-11-15T14:30:00.000Z' })
  await page.clock.install({ time: new Date('2026-11-05T00:00:00.000Z') })
  await applySessionCookie({ cookie: viewer.cookie, page })
  let abortNextFetch = true
  const abortCalendarFetch = async (route: import('@playwright/test').Route) => {
    if (!route.request().url().includes('_serverFn')) return route.continue()
    if (abortNextFetch) {
      abortNextFetch = false
      await route.abort('failed')
      return
    }
    await route.continue()
  }
  await page.route('**/*', abortCalendarFetch)
  await page.goto('/calendar')
  await expect(page.getByRole('alert')).toContainText('캘린더를 불러오지 못했습니다')
  await expect(page.locator('.calendar-cell-date').first()).toBeDisabled()
  await page.unroute('**/*', abortCalendarFetch)
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(page.getByText('현재 달 일정').first()).toBeVisible()

  let releaseEarlier!: () => void
  const earlierReleased = new Promise<void>((resolve) => { releaseEarlier = resolve })
  let resolveSettled!: () => void
  const earlierSettled = new Promise<void>((resolve) => { resolveSettled = resolve })
  let delayed = false
  let calendarFetches = 0
  const delayFirstCalendarFetch = async (route: import('@playwright/test').Route) => {
    if (!route.request().url().includes('_serverFn')) return route.continue()
    calendarFetches += 1
    if (delayed) return route.continue()
    delayed = true
    const response = await route.fetch()
    await earlierReleased
    try { await route.fulfill({ response }) } finally { resolveSettled() }
  }
  await page.route('**/*', delayFirstCalendarFetch)
  await page.getByRole('button', { name: '이전' }).click()
  await expect.poll(() => delayed).toBe(true)
  await page.getByRole('button', { name: '다음' }).click()
  await expect.poll(() => calendarFetches).toBe(2)
  await expect(page.getByTestId('calendar-loading')).toBeHidden()
  await expect(page.getByText('현재 달 일정').first()).toBeVisible()
  releaseEarlier()
  await earlierSettled
  await expect(page.getByText('현재 달 일정').first()).toBeVisible()
  await expect(page.getByText('이전 달 일정')).toHaveCount(0)
  await page.unroute('**/*', delayFirstCalendarFetch)
})

test('busy days stay level and open ordered agendas and event summaries on desktop and mobile', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '달빛', role: 'member' })
  if (!host.member.id) throw new Error('Host is required.')
  const photoUrl = 'https://images.example.invalid/calendar-host.png'
  const friend = await seedAdditionalReadyBrowserMember({ displayName: '여우', imageUrl: photoUrl, role: 'member' })
  if (!friend.member.id) throw new Error('Second host is required.')
  await page.route(photoUrl, route => route.fulfill({ path: 'src/assets/brand/fox-favicon.png', contentType: 'image/png' }))
  const names = ['스타듀 밸리', 'PlateUp!', '돈스타브 투게더', '발헤임', '긴 제목으로 표시되는 딥 락 갤럭틱', '오버쿡드 2']
  for (const [i, name] of names.entries()) {
    await seedFinalSchedule(i % 2 ? host.member.id : friend.member.id, { name, appId: 980100 + i,
      startsAt: new Date(Date.UTC(2026, 11, 5, 4 + i)).toISOString(),
      endsAt: new Date(Date.UTC(2026, 11, 5, 5 + i)).toISOString() })
  }
  await seedFinalSchedule(host.member.id, { name: '자정에 끝', appId: 980109, startsAt: '2026-12-02T14:00:00Z', endsAt: '2026-12-02T15:00:00Z' })
  await seedFinalSchedule(host.member.id, { name: '첫 칸 자정 시작', appId: 980110, startsAt: '2026-11-29T15:00:00Z', endsAt: '2026-11-29T16:00:00Z' })
  for (const [i, day] of [9, 9, 12, 14, 17, 18, 20, 24, 25, 29].entries()) {
    await seedFinalSchedule(friend.member.id, { name: names[i % names.length], appId: 980200 + i,
      startsAt: new Date(Date.UTC(2026, 11, day, 10)).toISOString(), endsAt: new Date(Date.UTC(2026, 11, day, 12)).toISOString() })
  }
  await page.clock.install({ time: new Date('2026-12-04T02:00:00Z') })
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/calendar')
  const sheet = page.getByRole('dialog')
  const day = page.locator('td[data-date="2026-12-05"]')
  const more = day.getByRole('button', { name: '+4개 더' })
  const gallery = 'docs/notes/issue-10-calendar-reminders/screenshots'
  await mkdir(gallery, { recursive: true })
  await expect(more).toBeVisible()
  await expect(page.locator('td[data-date="2026-11-30"]')).toContainText('첫 칸 자정 시작')
  await expect(page.locator('td[data-date="2026-12-03"]')).not.toContainText('자정에 끝')
  await expect(day.locator('.calendar-entry')).toHaveCount(2)
  await expect.poll(() => day.locator('img.avatar').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(page.locator('td[data-date="2026-12-09"] .calendar-entry')).toHaveCount(2)
  await expect(page.locator('td[data-date="2026-12-09"] .calendar-more')).toHaveCount(0)
  const rowHeights = () => page.locator('.calendar-month tbody tr').evaluateAll(rows => Array.from(new Set(rows.map(row => row.getBoundingClientRect().height))))
  expect(await rowHeights()).toHaveLength(1)
  await expect.poll(() => page.locator('.calendar-month').evaluate(table => table.getBoundingClientRect().bottom <= table.closest('section')!.getBoundingClientRect().bottom)).toBe(true)
  await page.getByTestId('confirmed-calendar').screenshot({ path: gallery + '/compact-month-desktop.png' })
  const leftEdge = page.locator('td[data-date="2026-11-30"] .calendar-entry')
  await leftEdge.press('Enter')
  await expect(sheet.getByRole('heading')).toHaveText('첫 칸 자정 시작')
  const anchorBox = await leftEdge.boundingBox(), peekBox = await sheet.boundingBox()
  expect(Math.abs(peekBox!.x - anchorBox!.x - anchorBox!.width)).toBeLessThan(35)
  expect(peekBox!.height).toBeLessThan(500)
  await page.screenshot({ path: gallery + '/month-event-popover.png' })
  await page.keyboard.press('Escape')
  await expect(leftEdge).toBeFocused()
  const aside = page.locator('aside.calendar-date-aside')
  const table = page.locator('.calendar-month')
  const fullWidth = (await table.boundingBox())!.width
  await more.press('Enter')
  await expect(aside.getByRole('listitem')).toHaveText(names.map((name, i) => new RegExp((13 + i) + ':00' + name.replace('!', ''))))
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  const tableBox = (await table.boundingBox())!, asideBox = (await aside.boundingBox())!
  expect(asideBox.x).toBeGreaterThanOrEqual(tableBox.x + tableBox.width)
  expect(Math.abs(tableBox.y - asideBox.y)).toBeLessThan(2)
  expect(asideBox.height).toBeLessThan(tableBox.height)
  await page.getByTestId('confirmed-calendar').screenshot({ path: gallery + '/month-date-aside.png' })
  await aside.getByRole('button', { name: /긴 제목/ }).click()
  await expect(aside.getByRole('heading')).toHaveText(names[4]!)
  await expect(aside.getByRole('link', { name: '모집 상세' })).toHaveAttribute('href', /^\/parties\//)
  await aside.getByRole('button', { name: '날짜 목록' }).click()
  await expect(aside.getByRole('button', { name: /긴 제목/ })).toBeFocused()
  const otherDay = page.locator('td[data-date="2026-12-02"]')
  await otherDay.locator('.calendar-cell-date').click()
  await expect(aside.getByRole('listitem')).toHaveCount(1)
  expect((await aside.boundingBox())!.height).toBeLessThan(asideBox.height)
  await otherDay.locator('.calendar-entry').click()
  await expect(sheet.getByRole('heading')).toHaveText('자정에 끝')
  await sheet.getByRole('button', { name: '닫기' }).click()
  await expect(aside.getByRole('listitem')).toHaveCount(1)
  const emptyDate = page.locator('td[data-date="2026-12-03"] .calendar-cell-date')
  await page.setViewportSize({ width: 820, height: 800 })
  await emptyDate.click()
  await expect(aside.getByText('확정된 일정이 없습니다.')).toBeVisible()
  expect((await aside.boundingBox())!.x).toBeGreaterThan((await table.boundingBox())!.x)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(aside).toHaveCount(0)
  await expect(emptyDate).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect.poll(async () => (await table.boundingBox())!.width).toBe(fullWidth)
  await page.setViewportSize({ width: 360, height: 800 })
  const date = day.locator('.calendar-cell-date')
  await expect(date).toContainText('6건')
  await expect(more).toBeHidden()
  expect(await rowHeights()).toHaveLength(1)
  await expect.poll(() => page.locator('.calendar-month').evaluate(table => table.getBoundingClientRect().bottom <= table.closest('section')!.getBoundingClientRect().bottom)).toBe(true)
  await page.screenshot({ path: gallery + '/compact-month-mobile-grid.png' })
  await date.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[aria-current="date"].calendar-cell-date')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(sheet.getByRole('listitem')).toHaveCount(6)
  const bounds = await sheet.boundingBox()
  expect(Math.round(bounds!.y + bounds!.height)).toBe(800)
  await page.screenshot({ path: gallery + '/compact-month-mobile.png' })
  await sheet.getByRole('button', { name: '닫기' }).click()
  await page.locator('td[data-date="2026-12-02"] .calendar-cell-date').click()
  await expect(sheet.getByRole('heading')).toHaveText('자정에 끝')
  await expect(sheet.getByText('달빛', { exact: true })).toBeVisible()
  await expect(sheet.getByText('12월 2일 오후 11:00–12월 3일 오전 12:00')).toBeVisible()
})

test('the Korean month rolls over at Korean midnight and a crowded date scrolls in the sheet', async ({ browser }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '월경계 회원', role: 'member' })
  if (!viewer.member.id) throw new Error('An active host is required.')
  for (let i = 0; i < 20; i++) {
    await seedFinalSchedule(viewer.member.id, { name: '새해 약속 ' + (i + 1), appId: 982000 + i,
      startsAt: new Date(Date.UTC(2026, 11, 31, 15, i)).toISOString(), endsAt: new Date(Date.UTC(2026, 11, 31, 16, i)).toISOString() })
  }
  const context = await browser.newContext({ timezoneId: 'America/Los_Angeles', viewport: { width: 320, height: 640 } })
  try {
    const page = await context.newPage()
    await page.clock.install({ time: new Date('2026-12-31T15:05:00Z') })
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/calendar')
    await expect(page.getByTestId('confirmed-calendar').getByRole('heading')).toHaveText('2027년 1월')
    const date = page.locator('td[data-date="2027-01-01"] .calendar-cell-date')
    await expect(date).toHaveAttribute('aria-current', 'date')
    await expect(date).toContainText('20건')
    await date.click()
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('listitem')).toHaveCount(20)
    expect(await sheet.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)
    await sheet.getByRole('button', { name: /새해 약속 20/ }).click()
    await expect(sheet.getByRole('heading')).toHaveText('새해 약속 20')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  } finally { await context.close() }
})

test('weekly overlapping games remain readable and share the monthly summary', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '달빛', role: 'member' })
  if (!host.member.id) throw new Error('An active host is required.')
  const games = [
    ['Among Us', '17:00', '18:30'], ['Counter-Strike 2', '19:00', '21:00'],
    ['Stardew Valley', '19:30', '21:30'], ['Project Zomboid', '20:00', '22:00'],
    ["Don't Starve Together", '20:30', '22:30'], ['Overcooked 2', '22:30', '23:00'],
    ['긴 게임 제목 PlateUp!', '13:00', '14:00'], ['발헤임', '13:00', '14:00'],
  ] as const
  const ids = new Map<string, string>()
  for (const [i, [name, start, end]] of games.entries()) {
    ids.set(name, await seedFinalSchedule(host.member.id, { name, appId: 986000 + i,
      startsAt: '2026-12-05T' + start + ':00+09:00', endsAt: '2026-12-05T' + end + ':00+09:00' }))
  }
  await page.clock.install({ time: new Date('2026-12-05T04:00:00Z') })
  await page.setViewportSize({ width: 1280, height: 900 })
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto('/calendar')
  await page.getByRole('group', { name: '캘린더 보기' }).getByRole('button', { name: '주', exact: true }).click()
  const sheet = page.getByRole('dialog')
  const group = page.getByRole('button', { name: /겹친 일정 4건/ })
  const single = page.getByRole('button', { name: /Among Us/ })
  const gallery = 'docs/notes/issue-10-calendar-reminders/screenshots'
  await expect(group).toBeVisible()
  for (const time of ['08:00', '09:00', '10:00']) {
    await expect(page.locator('[data-time="' + time + ':00"]').filter({ hasText: time }).first()).toBeAttached()
  }
  await group.scrollIntoViewIfNeeded()
  await expect(page.locator('.calendar-week-event')).toHaveCount(5)
  const a = await page.getByRole('button', { name: /PlateUp!/ }).boundingBox()
  const b = await page.getByRole('button', { name: /발헤임/ }).boundingBox()
  expect(Math.max(a!.x, b!.x)).toBeGreaterThanOrEqual(Math.min(a!.x + a!.width, b!.x + b!.width) - 1)
  expect(await page.locator('.calendar-week-event').evaluateAll(cards => cards.every(card => {
    const label = card.querySelector('.calendar-week-label strong')!
    const parent = card.getBoundingClientRect(), text = label.getBoundingClientRect()
    return getComputedStyle(label).whiteSpace === 'nowrap' && getComputedStyle(label).overflow === 'hidden' &&
      text.left >= parent.left - 1 && text.right <= parent.right + 1
  }))).toBe(true)
  await page.getByTestId('confirmed-calendar').screenshot({ path: gallery + '/week-overlaps.png' })
  await group.press('Enter')
  await expect(sheet.getByRole('listitem')).toHaveCount(4)
  for (const [name] of games.slice(1, 5)) {
    await sheet.getByRole('button', { name: new RegExp(name) }).click()
    await expect(sheet.getByRole('heading')).toHaveText(name)
    await expect(sheet.getByRole('link', { name: '모집 상세' })).toHaveAttribute('href', '/parties/' + ids.get(name))
    await sheet.getByRole('button', { name: '겹친 일정 목록' }).click()
    await expect(sheet.getByRole('button', { name: new RegExp(name) })).toBeFocused()
  }
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(group).toBeFocused()
  await single.press('Enter')
  await expect(sheet.getByRole('heading')).toHaveText('Among Us')
  await expect(page).toHaveURL(/\/calendar$/)
  await expect(sheet.getByRole('link', { name: '모집 상세' })).toHaveAttribute('href', '/parties/' + ids.get('Among Us'))
  await expect(sheet).toBeVisible()
  const panel = await sheet.boundingBox(), button = await single.boundingBox()
  expect(panel!.width).toBeLessThan(360)
  expect(Math.min(Math.abs(panel!.x + panel!.width - button!.x), Math.abs(panel!.x - button!.x - button!.width))).toBeLessThan(35)
  await page.screenshot({ path: gallery + '/week-event-popover.png' })
  await sheet.getByRole('button', { name: '닫기' }).click()
  await expect(single).toBeFocused()
  await page.setViewportSize({ width: 360, height: 800 })
  const two = page.getByRole('button', { name: /겹친 일정 2건/ })
  await two.click()
  await expect(sheet.getByRole('listitem')).toHaveCount(2)
  await sheet.getByRole('button', { name: /발헤임/ }).click()
  const mobile = await sheet.boundingBox()
  expect(Math.round(mobile!.y + mobile!.height)).toBe(800)
  await sheet.getByRole('link', { name: '모집 상세' }).click()
  await expect(page).toHaveURL(new RegExp('/parties/' + ids.get('발헤임') + '$'))
})

async function seedFinalSchedule(hostMemberId: string, schedule: { readonly appId?: number; readonly endsAt?: string; readonly name?: string; readonly startsAt?: string } = {}): Promise<string> {
  const eventId = randomUUID(); const roundId = randomUUID(); const participationId = randomUUID(); const proposalId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    const appId = schedule.appId ?? 991010; const name = schedule.name ?? '자정 넘는 확정 게임'; const startsAt = schedule.startsAt ?? '2026-11-30T14:30:00.000Z'; const endsAt = schedule.endsAt ?? '2026-11-30T15:30:00.000Z'; const start = new Date(startsAt); const periodStartsAt = new Date(start.getTime() - 3 * 86_400_000).toISOString(); const periodEndsAt = new Date(start.getTime() + 4 * 86_400_000).toISOString(); const deadlineAt = new Date(start.getTime() - 86_400_000).toISOString()
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES ($1, $2, NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', [appId, name])
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id) VALUES ($1, $2, $3, 1, 2, 60, 'week', $4, $5, 'closed', 'final', $6)", [eventId, appId, hostMemberId, periodStartsAt, periodEndsAt, roundId])
    await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, $3)', [roundId, eventId, deadlineAt])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO event_schedule_proposals (id, event_id, source_round_id, proposer_participation_id, starts_at, ends_at, deadline_at, status, resolved_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'final', now())", [proposalId, eventId, roundId, participationId, startsAt, endsAt, deadlineAt])
    await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [eventId, proposalId])
  } finally { await client.end() }
  return eventId
}
