import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'
import { openRangeDetails, setAvailabilityRange, setDate } from './input-form-helpers'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('common submitted windows remain visible but do not intercept the availability grid', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '공통 시간 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await seedSubmittedCommonWindow(event)
  await applySessionCookie({ cookie: host.cookie, page })
  const hydrationErrors: string[] = []
  page.on('pageerror', (error) => hydrationErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Hydration failed')) hydrationErrors.push(message.text())
  })

  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await page.getByRole('button', { name: '내 시간표 보기' }).click()
  await expect(page.getByTestId('availability-calendar')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByRole('button', { name: '2099-11-07 00:30 전원 공통', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: '달력 보기' }).click()
  const common = page.getByTestId('availability-calendar').locator('.availability-calendar__common')
  const mine = page.getByTestId('availability-calendar').locator('.availability-calendar__mine')
  await setDate(page, '달력 날짜로 이동', '2099-11-06')
  await expect(common).toHaveCount(1)
  await expect(mine).toHaveCount(1)
  await expect(common.first()).toContainText('전원 공통')
  await expect(common.first()).toHaveCSS('pointer-events', 'none')
  await expect(common.first()).toHaveCSS('padding-inline-start', '4px')
  const theme = await page.locator('html').getAttribute('data-theme')
  await expect(common.first()).toHaveCSS('background-color', theme === 'light' ? 'rgb(221, 243, 232)' : 'rgb(34, 61, 50)')
  await expect(common.first()).toContainText('21:30')
  await expect(common.first()).not.toContainText('~')
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()
  await setDate(page, '달력 날짜로 이동', '2099-11-07')
  await expect(common).toHaveCount(1)
  await expect(mine).toHaveCount(1)
  expect(hydrationErrors).toEqual([])
  await capture(page, 't08-calendar-hydrated.png')
  await page.setViewportSize({ width: 360, height: 844 })
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  await capture(page, 't08-calendar-hydrated-360.png')
})

for (const width of [360, 390, 430, 1024, 1280]) {
  test(`the initial ${width}px availability calendar starts on the weekly paint grid`, async ({ page }) => {
    const host = await seedReadyBrowserMember({ displayName: `${width}px 초기 달력 방장`, role: 'member' })
    if (!host.member.id) throw new Error('Host member is required.')
    const event = await seedAvailabilityEvent(host.member.id)
    await applySessionCookie({ cookie: host.cookie, page })
    await page.setViewportSize({ width, height: 844 })

    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    const calendar = page.getByTestId('availability-calendar')
    await expect(calendar).toHaveAttribute('aria-busy', 'false')
    await expect(page.getByRole('button', { name: '직접 입력' })).toHaveCount(0)
    await expect(page.getByRole('combobox', { name: '시작 시각' })).toBeHidden()
    await expect(calendar.getByRole('table', { name: '30분 단위 주간 시간표' })).toBeVisible()
    await expect(page.getByLabel('표시할 시간대')).toHaveCount(0)
    const times = calendar.getByRole('rowheader')
    await expect(times).toHaveCount(60)
    await expect(times.first()).toHaveText('00:00')
    await expect(times.last()).toHaveText('05:30')
    const scroller = calendar.locator('.week-paint-scroll')
    const initial = await scroller.evaluate(el => ({
      top: el.scrollTop,
      noonOffset: el.querySelector('[data-slot="24"]')!.getBoundingClientRect().top - el.querySelector('thead')!.getBoundingClientRect().bottom,
    }))
    expect(initial.top).toBeGreaterThan(0)
    expect(Math.abs(initial.noonOffset)).toBeLessThanOrEqual(1)
    const entry = calendar.locator('button[data-slot="24"][tabindex="0"]')
    await entry.focus()
    await page.keyboard.press('ArrowUp')
    await expect(calendar.locator('button:focus')).toHaveAttribute('data-slot', '23')
    const aboveHeader = () => scroller.evaluate(el => el.querySelector('button:focus')!.getBoundingClientRect().top < el.querySelector('thead')!.getBoundingClientRect().bottom - 1)
    await expect.poll(aboveHeader).toBe(false)
    await expect(calendar.locator('button[data-painted="true"]')).toHaveCount(0)
    if (width === 1280 && process.env.NOON_EVIDENCE_PATH) {
      await scroller.evaluate((el,top) => { el.scrollTop = top }, initial.top)
      await page.setViewportSize({ width, height: 1400 })
      await page.getByRole('region', { name: '주간 시간 칠하기' }).screenshot({ path: process.env.NOON_EVIDENCE_PATH })
      await page.setViewportSize({ width, height: 844 })
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: '달력 보기' }).click()
    await page.getByRole('button', { name: '시간 추가' }).press('Enter')
    await expect(page.getByRole('combobox', { name: '시작 시각' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  })
}

test('a mobile participant can jump to a date in the recruitment period without changing a draft', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '날짜 이동 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 360, height: 844 })
  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await setAvailabilityRange(page, '2099-11-06T21:00', '2099-11-06T23:00')
  await page.getByRole('button', { name: '추가', exact: true }).click()
  await setDate(page, '달력 날짜로 이동', '2099-11-07')
  await expect(page.getByTestId('availability-calendar').getByRole('columnheader', { name: '2099년 11월 7일' })).toBeVisible()
  await expect(page.locator('.availability-calendar__mine')).toHaveCount(0)
  await expect(await openRangeDetails(page, '2099-11-06')).toContainText('21:00')
})

test('touch scroll, tap, cancel and rectangular paint keep each Korean date separate', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '터치 입력 방장', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!)
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 844 }, timezoneId: 'America/Los_Angeles' })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}/availability`)
    const grid = page.locator('.week-paint-scroll')
    await grid.evaluate(el => el.scrollIntoView({ block: 'center' }))
    const cdp = await context.newCDPSession(page)
    const cell = (day: number, slot: number) => grid.locator(`button[data-day="${day}"][data-slot="${slot}"]`)
    async function point(day: number, slot: number) {
      const box = (await cell(day, slot).boundingBox())!
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    const from = await point(0, 30)
    const before = await grid.evaluate(el => el.scrollTop)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
    for (const dy of [12, 32, 64]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y - dy }] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => grid.evaluate(el => el.scrollTop)).toBeGreaterThan(before)
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0)

    const start = cell(0, 40)
    await start.evaluate(el => el.scrollIntoView({ block: 'center' }))
    await start.tap()
    await expect(start).toHaveAttribute('aria-pressed', 'true')
    await start.tap()
    await page.getByRole('dialog', { name: '선택한 시간' }).getByRole('button', { name: '구간 삭제' }).tap()
    await expect(start).toHaveAttribute('aria-pressed', 'false')

    async function drag(cancel = false) {
      await start.evaluate(el => el.scrollIntoView({ block: 'center' }))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(0, 40)] })
      await expect(page.getByRole('tooltip')).toBeVisible()
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await point(1, 43)] })
      await expect(cell(1, 43)).toHaveAttribute('data-painted', 'true')
      await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] })
    }
    await drag(true)
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0)
    await drag()
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(8)
    await page.getByRole('button', { name: '실행 취소' }).tap()
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(0)
    await drag()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(0, 40)] })
    // A held painted cell begins an erase stroke as soon as it moves.
    await expect(page.getByRole('tooltip')).toContainText('드래그해 지우기')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await point(1, 41)] })
    await expect(page.getByRole('tooltip')).toContainText('지울 범위')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(4)
    await page.getByRole('button', { name: '실행 취소' }).tap()
    await expect(grid.locator('[aria-pressed="true"]')).toHaveCount(8)
    await start.evaluate(el => el.scrollIntoView({ block: 'center' }))
    if (process.env.MOBILE_PAINT_EVIDENCE) await grid.screenshot({ path: process.env.MOBILE_PAINT_EVIDENCE })
    await page.getByRole('button', { name: '초안 저장' }).tap()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
    const db = new Client({ connectionString })
    await db.connect()
    try {
      const result = await db.query<{ starts_at: Date; ends_at: Date }>(`SELECT starts_at, ends_at FROM availability_ranges r
        JOIN availability_responses response ON response.id=r.response_id WHERE response.round_id=$1 AND r.kind='draft'
        ORDER BY starts_at`, [event.roundId])
      expect(result.rows.map(row => [row.starts_at.toISOString(), row.ends_at.toISOString()])).toEqual([
        ['2099-11-02T11:00:00.000Z', '2099-11-02T13:00:00.000Z'],
        ['2099-11-03T11:00:00.000Z', '2099-11-03T13:00:00.000Z'],
      ])
    } finally { await db.end() }
  } finally { await context.close() }
})

test('a mobile tap opens a saved interval and can remove it from the draft', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '모바일 참가자', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!)
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    await setAvailabilityRange(page, '2099-11-02T19:30', '2099-11-02T21:00')
    await page.getByRole('button', { name: '추가', exact: true }).tap()
    const eventBlock = page.locator('.availability-calendar__mine')
    await eventBlock.tap()
    const detail = page.getByRole('dialog', { name: '선택한 시간' })
    await expect(detail).toContainText('19:30')
    await expect(detail).toContainText('21:00')
    await detail.getByRole('button', { name: '구간 삭제' }).tap()
    await expect(eventBlock).toHaveCount(0)
    await page.getByRole('button', { name: '실행 취소' }).tap()
    await expect(eventBlock).toHaveCount(1)
  } finally { await context.close() }
})

test('keyboard-only direct input edits, deletes, and submits through the real availability command', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '키보드 입력 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()
  await setAvailabilityRange(page, '2099-11-06T21:30', '2099-11-07T00:30')
  const end = page.getByRole('combobox', { name: '종료 시각' })
  await end.focus()
  await expect(end).toBeFocused()
  await page.getByRole('button', { name: '추가', exact: true }).focus()
  await page.keyboard.press('Enter')
  const detail = await openRangeDetails(page)
  await expect(detail).toContainText('2099-11-07 00:30')
  await detail.getByRole('button', { name: '시간 조정' }).press('Enter')
  await setAvailabilityRange(page, '2099-11-06T21:30', '2099-11-07T01:00')
  await page.getByRole('button', { name: '적용' }).press('Enter')
  await expect(await openRangeDetails(page)).toContainText('2099-11-07 01:00')
  await detail.getByRole('button', { name: '구간 삭제' }).press('Enter')
  await expect(page.locator('.availability-calendar__mine')).toHaveCount(0)
  await page.getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '전원 공통 시간' })).toBeVisible()
  await expect.poll(() => submissionRecorded(event.roundId)).toBe(true)
})

test('the styled calendar selects, moves, resizes, and saves half-hour Korean-time drafts', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '달력 입력 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  const calendar = page.getByTestId('availability-calendar')
  await expect(calendar).toBeVisible()
  await page.getByRole('button', { name: '달력 보기' }).click()
  await expect(calendar.getByRole('button', { name: '오늘' })).toBeVisible()
  await expect(calendar.getByText('All-day')).toHaveCount(0)
  await expect(page.getByLabel('달력 범례')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()

  const day = calendar.getByRole('columnheader', { name: '2099년 11월 2일' })
  const hour = calendar.getByText('오후 5시', { exact: true })
  await hour.scrollIntoViewIfNeeded()
  // The fixed draft actions intentionally reserve the bottom of the viewport.
  // Scroll the document as a user would before beginning a grid drag there.
  await page.evaluate(() => window.scrollBy(0, 240))
  const dayBox = await day.boundingBox()
  const hourBox = await hour.boundingBox()
  if (!dayBox || !hourBox) throw new Error('Calendar day and time cells are not measurable.')
  const x = dayBox.x + dayBox.width / 2
  const fromY = hourBox.y + hourBox.height / 2
  for (const y of [fromY, fromY - 58]) await expect(page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="availability-calendar"]') !== null, { x, y })).resolves.toBe(true)
  await page.mouse.move(x, fromY)
  await page.mouse.down()
  await page.mouse.move(x, fromY - 58, { steps: 4 })
  await page.mouse.up()

  const mine = calendar.locator('.availability-calendar__mine')
  await expect(mine).toHaveCount(1)
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
  await expect.poll(() => savedDraftCount(event.roundId)).toBe(1)
  await expect.poll(() => savedDraftsAreHalfHours(event.roundId)).toBe(true)

  const beforeMove = await draftRange(event.roundId)
  await mine.scrollIntoViewIfNeeded()
  const eventBox = await mine.boundingBox()
  if (!eventBox) throw new Error('Personal availability event is not measurable.')
  const moveX = eventBox.x + 10
  const moveY = eventBox.y + eventBox.height / 2
  for (const y of [moveY, moveY - 72]) await expect(page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="availability-calendar"]') !== null, { x: moveX, y })).resolves.toBe(true)
  await page.mouse.move(moveX, moveY)
  await page.mouse.down()
  await page.mouse.move(moveX, moveY - 72, { steps: 6 })
  await page.mouse.up()
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
  await expect.poll(() => draftRange(event.roundId)).not.toEqual(beforeMove)
  await expect.poll(() => draftRange(event.roundId)).not.toBeNull()
  const afterMove = await draftRange(event.roundId)
  if (!afterMove) throw new Error('Moved draft was not saved.')

  const resized = await mine.boundingBox()
  if (!resized) throw new Error('Resized personal availability event is not measurable.')
  const resizeX = resized.x + resized.width / 2
  const resizeY = resized.y + resized.height - 2
  for (const y of [resizeY, resizeY + 72]) await expect(page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="availability-calendar"]') !== null, { x: resizeX, y })).resolves.toBe(true)
  await page.mouse.move(resizeX, resizeY)
  await page.mouse.down()
  await page.mouse.move(resizeX, resizeY + 72, { steps: 6 })
  await page.mouse.up()
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
  await expect.poll(() => savedDraftsAreHalfHours(event.roundId)).toBe(true)
  const afterResize = await draftRange(event.roundId)
  expect(afterResize?.startAt).toEqual(afterMove.startAt)
  expect(afterResize?.endAt).not.toEqual(afterMove.endAt)

  await mine.click()
  const detail = page.getByRole('dialog', { name: '선택한 시간' })
  await detail.getByRole('button', { name: '시간 조정' }).click()
  await setAvailabilityRange(page, '2099-11-06T21:30', '2099-11-08T00:30')
  await page.getByRole('button', { name: '적용' }).press('Enter')
  await (await openRangeDetails(page)).getByRole('button', { name: '구간 삭제' }).press('Enter')
  await expect(mine).toHaveCount(0)
  await page.getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '전원 공통 시간' })).toBeVisible()
})

test('an expired round can locate its common time in the read-only weekly grid', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '마감된 시간표 방장', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!)
  await seedSubmittedCommonWindow(event)
  const db = new Client({ connectionString })
  await db.connect()
  try { await db.query("UPDATE availability_rounds SET deadline_at=now()-interval '1 minute' WHERE id=$1", [event.roundId]) }
  finally { await db.end() }
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${event.eventId}/availability`)
  await page.getByRole('button', { name: '2099-11-06 21:30 시작' }).click()
  await expect(page.getByRole('dialog').getByRole('button', {name: '일정 제안'})).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '내 시간표 보기' }).click()
  const target = page.getByRole('button', { name: '2099-11-06 21:30 전원 공통' })
  await expect(target).toBeDisabled()
  await expect(target).toHaveAttribute('data-located', 'true')
  await expect(target).toBeInViewport()
})

test('scrolls one grid across weeks and extends a drag with the wheel or at the edge', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '스크롤 방장', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!)
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query(`UPDATE events SET period_kind='month', period_starts_at='2099-11-01T00:00:00+09:00',
      period_ends_at='2099-12-01T00:00:00+09:00' WHERE id=$1`, [event.eventId])
  } finally { await db.end() }
  await page.setViewportSize({ width: 1280, height: 900 })
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${event.eventId}/availability`)
  const scroller = page.locator('.week-paint-scroll')
  const scrollTop = () => scroller.evaluate(el => el.scrollTop)
  await expect.poll(scrollTop).toBeGreaterThan(0)
  await scroller.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const initial = await scrollTop()
  await scroller.hover()
  await page.mouse.wheel(0, -240)
  await expect.poll(scrollTop).toBeLessThan(initial)
  const morning = await scrollTop()
  await page.getByRole('button', { name: '다음 주', exact: true }).click()
  await expect(scroller.getByRole('columnheader', { name: '월 2' })).toBeVisible()
  expect(await scrollTop()).toBe(morning)
  await scroller.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const bounds = (await scroller.boundingBox())!
  const header = scroller.locator('thead')
  const headerTop = (await header.boundingBox())!.y
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2
  const slotAtPointer = () => page.evaluate(({ x, y }) => document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label'), { x, y })
  await page.mouse.move(x,y)
  const from = (await slotAtPointer())!
  await page.mouse.down()
  await page.mouse.wheel(0,144)
  await expect.poll(slotAtPointer).not.toBe(from)
  const to = (await slotAtPointer())!
  await expect(scroller.getByRole('button', { name: to, exact: true })).toHaveAttribute('data-painted','true')
  await page.mouse.up()
  await expect(scroller.getByRole('button', { name: from, exact: true })).toHaveAttribute('aria-pressed','true')
  await expect(scroller.getByRole('button', { name: to, exact: true })).toHaveAttribute('aria-pressed','true')
  expect((await header.boundingBox())!.y).toBeCloseTo(headerTop, 0)
  await page.mouse.down()
  const beforeEdge = await scrollTop()
  const dock = (await page.locator('.focus-action-bar').boundingBox())!
  await page.mouse.move(x, Math.min(bounds.y + bounds.height, dock.y) - 8, { steps: 4 })
  await expect.poll(scrollTop).toBeGreaterThan(beforeEdge)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByRole('tooltip')).toBeHidden()
  await expect(scroller.getByRole('button', { name: to, exact: true })).toHaveAttribute('aria-pressed','true')
  const stopped = await scrollTop()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  expect(await scrollTop()).toBe(stopped)
})

test('the drag hint follows the pointer, clips at the period boundary and cancels without editing', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '드래그 안내 방장', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!, '2100-12-27')
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 1024, height: 850 })
  await page.goto(`/parties/${event.eventId}/availability`)
  const grid = page.getByRole('table', { name: '30분 단위 주간 시간표' })
  const cell = (name: string) => grid.getByRole('button', { name, exact: true })
  const hint = page.getByRole('tooltip')
  const start = cell('2101-01-01 23:00')
  await start.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await start.hover()
  await expect(hint).toBeHidden()
  await page.mouse.down()
  await expect(hint).toHaveText('토 23:00 → 토 23:30 · 30분')
  const last = cell('다음 날 새벽 · 2101-01-03 00:30')
  await expect(last).toBeDisabled()
  const box = (await last.boundingBox())!
  const x = box.x + box.width - 5, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await expect(hint.getByText('토 23:00 → 일 01:00 · 2시간', { exact: true })).toBeVisible()
  await expect(hint.getByText('일 23:00 → 월 00:00 · 1시간', { exact: true })).toBeVisible()
  const rect = (await hint.boundingBox())!
  expect(rect.x + rect.width).toBeLessThan(x)
  await page.mouse.move(x - 5, y)
  await expect.poll(async () => (await hint.boundingBox())?.x).toBeCloseTo(rect.x - 5)
  await page.mouse.move(1022, 847)
  const edge = (await hint.boundingBox())!
  expect(edge.y + edge.height).toBeLessThan(847)
  await page.keyboard.press('Escape')
  await expect(hint).toBeHidden()
  await page.mouse.up()
  await expect(start).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: '실행 취소' })).toBeDisabled()
})

test('paints and erases several nights in KST and saves real next-day endpoints', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '주간 칠하기 방장', role: 'member' })
  const event = await seedAvailabilityEvent(host.member.id!, '2100-12-27')
  const context = await browser.newContext({ viewport: { width: 1280, height: 960 }, timezoneId: 'America/Los_Angeles' })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    const grid = page.getByRole('table', { name: '30분 단위 주간 시간표' })
    const cell = (local: string) => grid.getByRole('button', { name: local, exact: true })
    const details = page.getByRole('dialog', { name: '선택한 시간' })
    const hint = page.getByRole('tooltip')
    async function expectRangeStarts(starts: string[]) {
      await expect.poll(() => grid.getByText('✓', { exact: true }).evaluateAll(nodes => {
        const labels = nodes.map(el => el.getAttribute('aria-label')!.replace('다음 날 새벽 · ', ''))
        return [...new Set(labels)].sort()
      })).toEqual([...starts].sort())
      for (const start of starts) await expect(cell(start)).toHaveText('✓')
    }
    async function drag(from: string, to: string, expected: string[], starts: string[]) {
      await cell(to).scrollIntoViewIfNeeded()
      const a = await cell(from).boundingBox(), b = await cell(to).boundingBox()
      if (!a || !b) throw new Error('Missing calendar slot')
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
      await page.mouse.down()
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
      for (const text of expected) await expect(hint.getByText(text, { exact: true })).toBeVisible()
      await expect(hint).toHaveCSS('pointer-events', 'none')
      await expectRangeStarts(starts)
      if (process.env.DRAG_HINT_EVIDENCE_PATH && !expected.includes('지울 범위')) {
        await grid.screenshot({ path: process.env.DRAG_HINT_EVIDENCE_PATH })
      }
      await page.mouse.up()
      await expect(hint).toBeHidden()
      await expectRangeStarts(starts)
    }
    const fri = '2100-12-31', sat = '2101-01-01', sun = '2101-01-02'
    await cell(fri + ' 23:30').press('Space')
    await cell(fri + ' 23:30').press('Space')
    await expect(details).toContainText(sat + ' 00:00')
    await page.keyboard.press('Escape')
    await expect(cell(fri + ' 23:30')).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '실행 취소' }).click()
    await expect(cell(fri + ' 23:00')).toHaveCSS('height', '24px')
    await expect(cell('다음 날 새벽 · 2101-01-03 00:00')).toBeDisabled()
    const nightStarts = [fri + ' 23:00', sat + ' 23:00']
    await drag('다음 날 새벽 · ' + sun + ' 00:30', fri + ' 23:00', ['금 23:00 → 토 01:00 · 2시간', '토 23:00 → 일 01:00 · 2시간'], nightStarts)
    await cell(fri + ' 23:30').click()
    await expect(details).toContainText(fri + ' 23:00 (금) – ' + sat + ' 01:00 (토)')
    if (process.env.RANGE_DETAIL_EVIDENCE) {
      const box = (await details.boundingBox())!
      const x = Math.min(1280 - 640, Math.max(0, box.x + box.width / 2 - 320))
      const y = Math.min(960 - 440, Math.max(0, box.y - 130))
      await page.screenshot({ path: process.env.RANGE_DETAIL_EVIDENCE, clip: { x, y, width: 640, height: 440 } })
    }
    await details.getByRole('button', { name: '구간 삭제' }).click()
    await expect(cell(fri + ' 23:30')).toHaveAttribute('aria-pressed', 'false')
    await expect(cell(sat + ' 23:30')).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '실행 취소' }).click()
    await cell(fri + ' 23:30').press('Enter')
    await details.getByRole('button', { name: '이 칸만 지우기' }).press('Enter')
    await expect(cell(fri + ' 23:30')).toHaveAttribute('aria-pressed', 'false')
    await expect(cell(fri + ' 23:00')).toHaveAttribute('aria-pressed', 'true')
    await expect(cell(sat + ' 00:00')).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '실행 취소' }).click()
    if (process.env.PAINT_EVIDENCE_PATH) {
      await page.setViewportSize({ width: 1280, height: 1400 })
      await page.getByRole('region', { name: '주간 시간 칠하기' }).screenshot({ path: process.env.PAINT_EVIDENCE_PATH })
      await page.setViewportSize({ width: 1280, height: 960 })
    }
    await drag('다음 날 새벽 · ' + sat + ' 00:00', '다음 날 새벽 · ' + sun + ' 00:00', ['지울 범위', '토 00:00 → 토 00:30 · 30분', '일 00:00 → 일 00:30 · 30분'], [...nightStarts, sat + ' 00:30', sun + ' 00:30'])
    await page.getByRole('button', { name: '실행 취소' }).click()
    await expectRangeStarts(nightStarts)
    await expect(cell('다음 날 새벽 · ' + sat + ' 00:30')).toHaveAttribute('aria-pressed', 'true')
    await expect(cell(sat + ' 00:30')).toHaveAttribute('aria-pressed', 'true')
    const first = cell('2100-12-27 00:00')
    await first.focus()
    await page.keyboard.press('Space')
    await expect(first).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '실행 취소' }).click()
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다' })).toBeVisible()
    await page.reload()
    await expectRangeStarts(nightStarts)
    await page.getByRole('button', { name: '제출하기', exact: true }).click()
    await expect(page.getByText('가능한 시간을 제출했습니다.', { exact: true })).toBeVisible()
    const db = new Client({ connectionString })
    await db.connect()
    try {
      const actual = (await db.query<{ starts_at: Date; ends_at: Date }>("SELECT starts_at, ends_at FROM availability_ranges r JOIN availability_responses a ON a.id=r.response_id WHERE a.round_id=$1 AND r.kind='submitted' ORDER BY starts_at", [event.roundId])).rows
      expect(actual.map(r => [r.starts_at.toISOString(), r.ends_at.toISOString()])).toEqual([
        ['2100-12-31T14:00:00.000Z', '2100-12-31T16:00:00.000Z'],
        ['2101-01-01T14:00:00.000Z', '2101-01-01T16:00:00.000Z'],
      ])
    } finally { await db.end() }
  } finally { await context.close() }
})

async function seedAvailabilityEvent(hostMemberId: string, monday = '2099-11-02'): Promise<{ readonly eventId: string; readonly participationId: string; readonly roundId: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990018, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['달력 조작 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990018, $2, 1, 1, 60, 'week', $4::timestamptz, $4::timestamptz + interval '168 hours', 'closed', 'availability', $3)`, [eventId, hostMemberId, roundId, monday + 'T00:00:00+09:00'])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, now() + interval '1 day')", [roundId, eventId])
  } finally { await client.end() }
  return { eventId, participationId, roundId }
}

async function seedSubmittedCommonWindow({ participationId, roundId }: { readonly participationId: string; readonly roundId: string }): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const response = await client.query<{ readonly id: string }>('INSERT INTO availability_responses (round_id, participation_id, submitted_at) VALUES ($1, $2, now()) RETURNING id', [roundId, participationId])
    await client.query("INSERT INTO availability_ranges (response_id, kind, starts_at, ends_at) VALUES ($1, 'submitted', '2099-11-06T12:30:00.000Z', '2099-11-06T16:00:00.000Z'), ($1, 'draft', '2099-11-06T12:30:00.000Z', '2099-11-06T16:00:00.000Z')", [response.rows[0]!.id])
  } finally { await client.end() }
}

async function savedDraftCount(roundId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return Number((await client.query<{ readonly count: string }>("SELECT count(*) FROM availability_ranges r JOIN availability_responses response ON response.id=r.response_id WHERE response.round_id=$1 AND r.kind='draft'", [roundId])).rows[0]?.count ?? 0) } finally { await client.end() }
}

async function submissionRecorded(roundId: string): Promise<boolean> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return (await client.query<{ readonly submitted: boolean }>('SELECT bool_or(submitted_at IS NOT NULL) AS submitted FROM availability_responses WHERE round_id=$1', [roundId])).rows[0]?.submitted === true } finally { await client.end() }
}

async function savedDraftsAreHalfHours(roundId: string): Promise<boolean> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return (await client.query<{ readonly valid: boolean }>("SELECT bool_and(mod(extract(epoch FROM starts_at)::bigint, 1800)=0 AND mod(extract(epoch FROM ends_at)::bigint, 1800)=0) AS valid FROM availability_ranges r JOIN availability_responses response ON response.id=r.response_id WHERE response.round_id=$1 AND r.kind='draft'", [roundId])).rows[0]?.valid === true } finally { await client.end() }
}

async function draftRange(roundId: string): Promise<{ readonly startAt: Date; readonly endAt: Date } | undefined> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return (await client.query<{ readonly startAt: Date; readonly endAt: Date }>("SELECT starts_at AS \"startAt\", ends_at AS \"endAt\" FROM availability_ranges r JOIN availability_responses response ON response.id=r.response_id WHERE response.round_id=$1 AND r.kind='draft' ORDER BY starts_at LIMIT 1", [roundId])).rows[0] as { readonly startAt: Date; readonly endAt: Date } | undefined } finally { await client.end() }
}

async function capture(page: import('@playwright/test').Page, name: string): Promise<void> {
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: `/private/tmp/game-resume/${name}` })
}
