import { bindTestWorkspace } from '../helpers/workspace-fixture'
import { setDate } from './input-form-helpers'
import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalBrowserMember, seedAdditionalReadyBrowserMember, seedBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl
const game = { appId: 990001, name: '협동 테스트 게임' }

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('ready host creates a party, refreshes it, and navigates back from the home list', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '생성 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  const guild = '600000000000000188'
  const restoreWorkspace = await bindTestWorkspace(guild)
  let eventId: string
  try {
    eventId = await createParty(page, { capacity: 2 })
    const db = new Client({ connectionString })
    await db.connect()
    try {
      expect((await db.query('SELECT guild_id,channel_id FROM discord_recruitment_announcements WHERE event_id=$1', [eventId])).rows)
        .toEqual([{ guild_id: guild, channel_id: '600000000000000119' }])
    } finally { await db.end() }
  } finally { await restoreWorkspace() }
  await expect(page.getByRole('heading', { name: game.name, exact: true })).toBeVisible()
  await expect(page.getByText('1/2명 · 최소 2명')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: game.name, exact: true })).toBeVisible()
  await capture(page, 't07-web-desktop-detail.png')

  await page.getByRole('link', { name: '모집 목록으로' }).click()
  await expect(page).toHaveURL('/parties')
  await expect(page.getByRole('link', { name: game.name, exact: true }).first()).toBeVisible()
  await capture(page, 't07-web-desktop-home.png')
  await page.getByRole('link', { name: game.name, exact: true }).first().click()
  await expect(page).toHaveURL(`/parties/${eventId}`)
})

test('members can see invite recruitment and can join after the host invites their account', async ({ page, browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  const friend = await seedAdditionalReadyBrowserMember({ displayName: '초대받을 친구', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const id = await createParty(page, { capacity: 2, inviteOnly: true })
  const context = await browser.newContext()
  try {
    const guest = await context.newPage()
    await applySessionCookie({ cookie: friend.cookie, page: guest })
    await guest.goto('/')
    await expect(guest.getByText('초대 모집', { exact: true })).toBeVisible()
    await guest.goto(`/parties/${id}`)
    await expect(guest.getByText('방장이 초대한 회원만 참가할 수 있습니다.')).toBeVisible()
    await expect(guest.getByRole('button', { name: '참가하기' })).toHaveCount(0)
    await page.getByRole('button', { name: '친구 초대하기' }).click()
    await page.getByRole('checkbox', { name: '초대받을 친구' }).check()
    await page.getByRole('button', { name: '1명 초대하기' }).click()
    await page.getByRole('dialog', { name: '초대 결과' }).getByRole('button', { name: '닫기' }).click()
    await expect(page.getByText('발송 대기', { exact: true })).toBeVisible()
    await guest.reload()
    await guest.getByRole('button', { name: '참가하기' }).click()
    await expect(guest.getByText('모집 마감', { exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('recruitment consistently shows the Korean Steam price and sale state', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const host = await seedReadyBrowserMember({ displayName: '가격 확인 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  await setCatalogPrice({ kind: 'paid', currentWon: 8_000, originalWon: 16_000, discountPercent: 50 })
  const eventId = await createParty(page, { capacity: 2 })
  const saleLink = page.getByRole('link', { name: game.name + ' Steam 상점 (새 창)', exact: true })
  const price = page.locator('.steam-price')
  await expect(price.locator('del')).toHaveText('16,000원')
  await expect(price.locator('strong')).toHaveText('8,000원')
  await expect(price.getByText('−50%', { exact: true })).toBeVisible()
  await expect(saleLink).toHaveAttribute('href', `https://store.steampowered.com/app/${game.appId}/?cc=kr`)
  await expect(saleLink).toHaveAttribute('target', '_blank')
  if (process.env.CAPTURE_147) await page.locator('.party-detail-header').screenshot({ path: testInfo.outputPath('sale-price-360.png') })

  await page.getByRole('link', { name: '모집 목록으로' }).click()
  await expect(price.locator('del')).toHaveCSS('text-decoration-line', 'line-through')
  await expect(price.locator('strong')).toHaveText('8,000원')
  await expect(saleLink).toHaveText('')
  await page.context().route('https://store.steampowered.com/**', route => route.fulfill({ body: 'Steam' }))
  const popup = page.waitForEvent('popup')
  await saleLink.click()
  const store = await popup
  await expect(store).toHaveURL(`https://store.steampowered.com/app/${game.appId}/?cc=kr`)
  await store.close()
  await expect(page).toHaveURL('/parties')

  await setCatalogPrice({ kind: 'paid', currentWon: 16_000, originalWon: 16_000, discountPercent: 0 })
  await page.goto(`/parties/${eventId}`)
  await expect(price).toHaveText('16,000원')

  await setCatalogPrice({ kind: 'paid', currentWon: 0, originalWon: 16_000, discountPercent: 100 })
  await page.reload()
  await expect(price.locator('strong')).toHaveText('0원')
  await expect(price.getByText('−100%', { exact: true })).toBeVisible()

  await setCatalogPrice({ kind: 'free' })
  await page.reload()
  await expect(price).toHaveText('무료')

  await setCatalogPrice(null)
  await page.reload()
  await expect(price).toHaveText('가격 확인 불가')

  await setCatalogPrice({ kind: 'paid', currentWon: 8_000, originalWon: 16_000, discountPercent: 50 }, new Date(Date.now() - 60 * 60 * 1_000))
  await page.reload()
  await expect(price).toHaveText('가격 확인 불가')
})

test('host edits an open recruitment and returns to the same detail; closing removes edit access', async ({ page }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '모집 편집 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '모집 편집 참가자', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const id = await createParty(page, { capacity: 4 })
  await page.getByRole('link', { name: '모집 수정' }).click()
  await expect(page.getByRole('heading', { name: '모집 수정' })).toBeVisible()
  await expect(page.getByRole('radio', { name: '주 단위' })).toBeChecked()
  await expect(page.getByRole('region', { name: '선택한 게임' })).toContainText(game.name)
  await page.getByRole('radio', { name: '초대 모집' }).check()
  await page.getByRole('radio', { name: '일 단위' }).check()
  await setDate(page, '플레이 날짜', '2020-08-08')
  await page.getByRole('button', { name: '변경 저장' }).click()
  await expect(page.getByText('오늘 또는 이후의 날짜를 선택하십시오.')).toBeVisible()
  await setDate(page, '플레이 날짜', '2099-08-08')
  await expect(page.getByText('오늘 또는 이후의 날짜를 선택하십시오.')).toHaveCount(0)
  await page.getByRole('radio', { name: '4시간', exact: true }).check()
  await page.getByPlaceholder('오세요 오세요 다 오세요').fill('금요일 저녁에 모입니다.')
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(page.locator('body').evaluate(body => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  await page.screenshot({ path: info.outputPath('edit-recruitment-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: '변경 저장' }).click()
  await expect(page).toHaveURL(new RegExp('/parties/' + id + '$'))
  await expect(page.getByText('금요일 저녁에 모입니다.', { exact: true })).toBeVisible()
  await expect(readEventInput(id)).resolves.toMatchObject({ durationMinutes: 240, periodKind: 'day', capacity: 4 })
  await page.getByRole('link', { name: '모집 수정' }).click()
  await expect(page.getByPlaceholder('오세요 오세요 다 오세요')).toHaveValue('금요일 저녁에 모입니다.')
  await page.getByPlaceholder('오세요 오세요 다 오세요').fill('저장하지 않을 변경')
  await page.getByRole('link', { name: '취소', exact: true }).click()
  await expect(page.getByText('금요일 저녁에 모입니다.', { exact: true })).toBeVisible()
  await applySessionCookie({ cookie: guest.cookie, page })
  await page.goto('/parties/' + id + '/edit')
  await expect(page).toHaveURL(new RegExp('/parties/' + id + '$'))
  await expect(page.getByRole('link', { name: '모집 수정' })).toHaveCount(0)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.reload()
  await page.getByRole('button', { name: '모집 마감', exact: true }).click()
  await page.getByRole('dialog', { name: '모집 마감' }).getByRole('button', { name: '모집 마감', exact: true }).click()
  await expect(page.getByRole('link', { name: '모집 수정' })).toHaveCount(0)
  await page.goto('/parties/' + id + '/edit')
  await expect(page).toHaveURL(new RegExp('/parties/' + id + '$'))
})

test('creates a single-day party and schedules only that Korean date', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '하루 모집 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 360, height: 844 })
  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  await page.getByRole('radio', { name: '일 단위', exact: true }).check()
  await setDate(page, '플레이 날짜', '2099-01-11')
  await page.getByRole('button', { name: '플레이 날짜 달력 열기' }).click()
  const selected = page.locator('[role="gridcell"][aria-selected="true"]')
  await expect(selected).toHaveCount(1)
  await selected.click()
  await page.getByRole('radio', { name: '1시간 이하' }).check()
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
  const eventId = page.url().split('/').at(-1)!
  await expect(readEventInput(eventId)).resolves.toMatchObject({ periodKind: 'day' })
  await expect(page.locator('dt').filter({ hasText: '플레이 기간' }).locator('..').locator('dd')).toHaveText('2099년 1월 11일 (일)')
  await page.getByRole('button', { name: '모집 마감', exact: true }).click()
  await page.getByRole('dialog', { name: '모집 마감' }).getByRole('button', { name: '모집 마감', exact: true }).click()
  await page.locator('a[href*="/availability"]').first().click()
  await expect(page.getByRole('table', { name: '30분 단위 일간 시간표' })).toBeVisible()
  await page.getByRole('button', { name: '달력 보기' }).click()
  await expect(page.getByRole('table', { name: '2099년 1월 11일', exact: true }).getByRole('columnheader')).toHaveCount(1)
  await expect(page.getByRole('button', { name: '달력 날짜로 이동 달력 열기' })).toHaveCount(0)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: '시간 칠하기', exact: true }).click()
  const grid = page.getByRole('table', { name: '30분 단위 일간 시간표' })
  await expect(grid.getByRole('columnheader')).toHaveCount(2)
  await expect(grid.getByRole('rowheader')).toHaveCount(48)
  await expect(grid.getByRole('button', { name: /다음 날 새벽/ })).toHaveCount(0)
  await grid.getByRole('button', { name: '2099-01-11 23:00' }).press('Space')
  await grid.getByRole('button', { name: '2099-01-11 23:30' }).press('Space')
  await page.getByRole('button', { name: '제출하기', exact: true }).click()
  const common = page.getByRole('table', { name: '전원 공통 일간 시간표' })
  await expect(common.getByRole('columnheader')).toHaveCount(2)
  await expect(common.getByRole('button', { name: '2099-01-11 23:00 시작' })).toBeVisible()
  await expect(common.getByRole('button', { name: '2099-01-11 23:30 시작' })).toHaveCount(0)
})

test('host creates a month recruitment with period, people, and duration presets', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '빠른 입력 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  await page.getByRole('radio', { name: '월 단위' }).check()
  await page.getByRole('button', { name: '다음 달' }).click()
  await page.getByRole('slider', { name: /희망 최소 인원/ }).press('ArrowRight')
  await page.getByRole('slider', { name: /최대 인원/ }).press('ArrowRight')
  await expect(page.getByRole('radio', { name: '2시간', exact: true })).toBeChecked()
  await expect(page.getByLabel('직접 입력 (시간)')).toHaveCount(0)
  await page.getByRole('radio', { name: '4시간', exact: true }).check()
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)

  const eventId = page.url().split('/').at(-1)!
  await expect(readEventInput(eventId)).resolves.toEqual({ capacity: 5, durationMinutes: 240, minimum: 3, periodKind: 'month' })
})

for (const boundary of [2, 20]) {
  test(`creates a party for exactly ${boundary} people using a duration boundary`, async ({ browser }, info) => {
    const mobile = boundary === 2
    const context = await browser.newContext({ hasTouch: mobile, viewport: { width: mobile ? 360 : 1100, height: 860 } })
    try {
      const page = await context.newPage()
      const host = await seedReadyBrowserMember({ displayName: '모집 방장', role: 'member' })
      await seedCatalogGame()
      await applySessionCookie({ cookie: host.cookie, page })
      await page.goto('/parties/new')
      await waitForApplication(page)
      const form = page.locator('.party-create-fields')
      const low = form.getByRole('slider', { name: /희망 최소 인원/ })
      const high = form.getByRole('slider', { name: /최대 인원/ })
      await expect(low).toHaveValue('2')
      await expect(high).toHaveValue('4')
      await low.press('ArrowLeft')
      await expect(low).toHaveValue('2')
      await expect(form.getByPlaceholder('오세요 오세요 다 오세요')).toBeVisible()
      await expect(form.getByRole('group', { name: '필요한 플레이 시간' }).getByRole('radio')).toHaveCount(5)
      if (process.env.CAPTURE_CREATE_CONTROLS) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: info.outputPath(mobile ? 'create-mobile.png' : 'create-desktop.png'), fullPage: true })
        if (!mobile) {
          const start = await form.boundingBox()
          const end = await form.locator('.duration-picker').boundingBox()
          if (!start || !end) throw new Error('Missing creation fields')
          const scrollY = await page.evaluate(() => window.scrollY)
          await page.screenshot({ path: info.outputPath('guide-controls.png'), fullPage: true, clip: {
            x: start.x - 12, y: scrollY + start.y - 8, width: start.width + 24, height: end.y + end.height - start.y + 20,
          } })
        }
      }
      await selectGame(page)
      const track = form.locator('.party-size__track')
      await track.scrollIntoViewIfNeeded()
      const box = await track.boundingBox()
      if (!box) throw new Error('Missing participant slider')
      const x = (value: number) => box.x + box.width * (value - 2) / 18
      const y = box.y + box.height / 2
      if (mobile) await page.touchscreen.tap(x(10), y)
      else {
        await page.mouse.move(x(4), y)
        await page.mouse.down()
        await page.mouse.move(x(10), y, { steps: 6 })
        await page.mouse.up()
      }
      await expect(high).toHaveValue('10')
      if (mobile) { await low.press('Home'); await high.press('Home') }
      else { await high.press('End'); await low.press('End') }
      await expect(low).toHaveValue(String(boundary))
      await expect(high).toHaveValue(String(boundary))
      await form.getByRole('radio', { name: mobile ? '1시간 이하' : '8시간 이상' }).check()
      await expect(form.getByRole('group', { name: '필요한 플레이 시간' })).toHaveAccessibleDescription('')
      await expect(form.getByText(/일정 조율 시 연속/)).toHaveCount(0)
      await form.getByRole('button', { name: '모집 만들기', exact: true }).click()
      await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
      await expect(readEventInput(page.url().split('/').at(-1)!)).resolves.toMatchObject({
        capacity: boundary, minimum: boundary, durationMinutes: mobile ? 60 : 480,
      })
    } finally { await context.close() }
  })
}

test('host can create an undecided recruitment with a description, then choose its time-input period after closing', async ({ page }, testInfo) => {
  const host = await seedReadyBrowserMember({ displayName: '기간 지정 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 360, height: 844 })

  await page.goto('/parties/new')
  await waitForApplication(page)
  await expect(page.getByRole('radio', { name: '일정 미정', exact: true })).toBeChecked()
  await selectGame(page)
  await page.getByLabel('모집 설명 (선택)').fill('처음 하는 사람도 환영해요.\r\n<em>Discord에서 만나요!</em>')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.screenshot({ fullPage: true, path: testInfo.outputPath('undecided-create-360.png') })
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)

  const eventId = page.url().split('/').at(-1)!
  await expect(page.getByText('일정 미정', { exact: true })).toBeVisible()
  await expect(page.locator('.detail-description dt')).toHaveText('모집 설명')
  await expect(page.getByText('처음 하는 사람도 환영해요.')).toBeVisible()
  await expect(page.locator('.detail-description dd')).toContainText('<em>Discord에서 만나요!</em>')
  await expect(page.locator('.detail-description em')).toHaveCount(0)
  await expect(readUndecidedEvent(eventId)).resolves.toEqual({ description: '처음 하는 사람도 환영해요.\n<em>Discord에서 만나요!</em>', periodKind: 'undecided' })

  await page.getByRole('button', { name: '모집 마감', exact: true }).click()
  await page.getByRole('dialog', { name: '모집 마감' }).getByRole('button', { name: '모집 마감', exact: true }).click()
  await expect(page.getByText('기간 지정 대기', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '내가 할 일' }).getByRole('button', { name: '기간 정하기' })).toBeVisible()
  await page.goto('/me/parties')
  await page.getByRole('button', { name: '기간 정하기', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '시간 입력 기간 정하기' })).toBeVisible()
  await page.getByRole('button', { name: '돌아가기' }).click()
  await page.goto(`/parties/${eventId}`)
  await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 0, rounds: 0 })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ fullPage: true, path: testInfo.outputPath('undecided-detail-390.png') })
  await page.getByRole('button', { name: '기간 정하기', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '시간 입력 기간 정하기', exact: true })
  await expect(dialog).toBeVisible()
  await page.screenshot({ fullPage: true, path: testInfo.outputPath('undecided-set-period-390.png') })
  await dialog.getByRole('button', { name: '다음 주', exact: true }).click()
  let firstSetPeriodPayload: string | undefined
  let retrySetPeriodPayload: string | undefined
  await page.route('**/*', async (route) => {
    const request = route.request()
    const payload = request.postData()
    if (request.method() === 'POST' && payload?.includes('"period"')) {
      if (!firstSetPeriodPayload) {
        firstSetPeriodPayload = payload
        await route.fetch()
        await route.abort('failed')
        return
      }
      retrySetPeriodPayload = payload
    }
    await route.continue()
  })
  await dialog.getByRole('button', { name: '기간을 정하고 시간 요청 보내기', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('네트워크 연결을 확인한 뒤 다시 시도하십시오.')
  await dialog.getByRole('button', { name: '기간을 정하고 시간 요청 보내기', exact: true }).click()
  await expect(page.getByText('시간 입력 중', { exact: true })).toBeVisible()
  await page.unroute('**/*')
  expect(firstSetPeriodPayload).toBeTruthy()
  expect(retrySetPeriodPayload).toBe(firstSetPeriodPayload)
  await expect(readEventPeriod(eventId)).resolves.toMatchObject({ periodKind: 'week' })
  await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 1, rounds: 1 })
})

test.describe('period cards on an open recruitment', () => {
  test.use({ hasTouch: true })
  test('host picks a period with the keyboard or touch and keeps recruitment open', async ({ page }, info) => {
    const host = await seedReadyBrowserMember({ displayName: '기간 선택 방장', role: 'member' })
    await seedCatalogGame()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.setViewportSize({ width: 1100, height: 840 })
    await page.goto('/parties/new')
    await waitForApplication(page)
    await selectGame(page)
    await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
    await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
    const eventId = page.url().split('/').at(-1)!
    await page.getByRole('button', { name: '기간 정하기', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '시간 입력 기간 정하기' })
    const options = dialog.getByRole('group', { name: '입력 가능한 기간' })
    await expect(options.getByRole('radio')).toHaveCount(3)
    const week = options.getByRole('radio', { name: '주 단위', exact: true })
    await expect(week).toBeChecked()
    await expect(week).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(options.getByRole('radio', { name: '월 단위' })).toBeChecked()
    await expect(dialog.getByRole('button', { name: '다음 달' })).toBeVisible()
    const saveButton = dialog.getByRole('button', { name: '기간 저장', exact: true })
    await expect(saveButton).toBeInViewport({ ratio: 1 })
    const positions = () => options.locator('label.party-option').evaluateAll(cards =>
      cards.map(card => Math.round(card.getBoundingClientRect().top)))
    expect(new Set(await positions()).size).toBe(1)
    await dialog.screenshot({ path: info.outputPath('set-period-desktop.png') })
    await page.setViewportSize({ width: 360, height: 800 })
    await options.getByRole('radio', { name: '일 단위' }).tap()
    await expect(options.getByRole('radio', { name: '일 단위' })).toHaveAccessibleDescription('고른 하루 안에서 조율')
    expect(new Set(await positions()).size).toBe(3)
    await expect(dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).resolves.toBe(true)
    await dialog.getByRole('button', { name: '내일', exact: true }).tap()
    await expect(saveButton).toBeInViewport({ ratio: 1 })
    await dialog.screenshot({ path: info.outputPath('set-period-mobile.png') })
    await dialog.getByRole('button', { name: '플레이 날짜 달력 열기' }).tap()
    await dialog.locator('[role="gridcell"][aria-selected="true"]').tap()
    await saveButton.tap()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('button', { name: '모집 마감', exact: true })).toBeVisible()
    await expect(readEventPeriod(eventId)).resolves.toMatchObject({ periodKind: 'day' })
    await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 0, rounds: 0 })
  })
})

test('guest waits for an undecided closed recruitment without host controls', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '대기 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '대기 참가자', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  await page.getByRole('slider', { name: /최대 인원/ }).press('Home')
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
  const eventId = page.url().split('/').at(-1)!
  await applySessionCookie({ cookie: guest.cookie, page })
  await page.goto(`/parties/${eventId}`)
  await waitForApplication(page)
  await page.getByRole('button', { name: '참가하기', exact: true }).click()
  await expect(page.getByText('기간 지정 대기', { exact: true })).toBeVisible()
  await expect(page.getByText('방장이 시간 입력 기간을 정하면 조율을 시작합니다.')).toBeVisible()
  await expect(page.getByRole('button', { name: '기간 정하기', exact: true })).toHaveCount(0)

  await applySessionCookie({ cookie: host.cookie, page })
  await page.reload()
  await expect(page.getByRole('button', { name: '기간 정하기', exact: true })).toBeVisible()
  await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 0, rounds: 0 })
  await page.getByRole('button', { name: '기간 정하기', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '시간 입력 기간 정하기' })
  await dialog.getByRole('radio', { name: '일 단위' }).check()
  await dialog.getByRole('button', { name: '내일', exact: true }).click()
  await dialog.getByRole('button', { name: '기간을 정하고 시간 요청 보내기' }).click()
  await expect(page.getByText('시간 입력 중', { exact: true })).toBeVisible()
  await expect(readEventPeriod(eventId)).resolves.toMatchObject({ periodKind: 'day' })
  await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 2, rounds: 1 })
})

test('description preserves 500 Unicode code points and rejects 501 without truncation', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '설명 글자수 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const validDescription = '🎮'.repeat(500)

  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  const description = page.getByLabel('모집 설명 (선택)')
  await description.fill(validDescription)
  await expect(description).toHaveValue(validDescription)
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
  const validEventId = page.url().split('/').at(-1)!
  await expect(readUndecidedEvent(validEventId)).resolves.toEqual({ description: validDescription, periodKind: 'undecided' })

  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  const tooLongDescription = '가'.repeat(501)
  await description.fill(tooLongDescription)
  await expect(description).toHaveValue(tooLongDescription)
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page.getByLabel('모집 설명 (선택)')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('모집 설명은 500자 이내의 일반 텍스트로 입력하십시오.')).toBeVisible()
  await expect(page).toHaveURL('/parties/new')
})

test('switching back to a week submits only the normalized week period', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '주 전환 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  await page.getByRole('radio', { name: '월 단위' }).check()
  await page.getByRole('button', { name: '다음 달' }).click()
  await page.getByRole('radio', { name: '주 단위' }).check()
  await page.getByRole('button', { name: '다음 주' }).click()
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)

  const eventId = page.url().split('/').at(-1)!
  const stored = await readEventPeriod(eventId)
  expect(stored.periodKind).toBe('week')
  expect(koreanWeekday(stored.periodStartsAt)).toBe('Mon')
})

test('an old leave confirmation cannot cancel a later participation after rejoining', async ({ page, browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '재참가자', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const eventId = await createParty(page, { capacity: 4 })
  const context = await browser.newContext()
  try {
    const current = await context.newPage()
    await applySessionCookie({ cookie: guest.cookie, page: current })
    await current.goto(`/parties/${eventId}`)
    await current.getByRole('button', { name: '참가하기' }).click()
    const old = await context.newPage()
    await old.goto(`/parties/${eventId}`)
    await old.getByRole('button', { name: '참가 취소' }).click()
    const oldDialog = old.getByRole('dialog', { name: '참가 취소' })
    await current.getByRole('button', { name: '참가 취소' }).click()
    await current.getByRole('dialog').getByRole('button', { name: '참가 취소' }).click()
    await current.getByRole('button', { name: '참가하기' }).click()
    await expect(current.getByRole('button', { name: '참가 취소' })).toBeVisible()
    await oldDialog.getByRole('button', { name: '참가 취소' }).click()
    await expect(oldDialog.getByText(/참가 상태가 변경/)).toBeVisible()
    await current.reload()
    await expect(current.getByRole('button', { name: '참가 취소' })).toBeVisible()
    expect(await countHostLeaveNotifications(host.member.id)).toBe(1)
  } finally { await context.close() }
})

test('second ready member fills the last place once and the host sees time collection start', async ({ browser, page }) => {
  const host = await seedReadyBrowserMember({ displayName: '자동 마감 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const eventId = await createParty(page, { capacity: 2 })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '마지막 참가자', role: 'member' })
  const guestContext = await browser.newContext()
  try {
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${eventId}`)
    await waitForApplication(guestPage)
    await guestPage.getByRole('button', { name: '참가하기' }).click()
    await expect(guestPage.getByText('시간 입력 중')).toBeVisible()
    await expect(guestPage.getByRole('button', { name: '참가하기' })).toHaveCount(0)

    const other = await seedAdditionalReadyBrowserMember({ displayName: '늦은 참가자', role: 'member' })
    const otherContext = await browser.newContext()
    try {
      const otherPage = await otherContext.newPage()
      await applySessionCookie({ cookie: other.cookie, page: otherPage })
      await otherPage.goto(`/parties/${eventId}`)
      await waitForApplication(otherPage)
      await expect(otherPage.getByRole('button', { name: '참가하기' })).toHaveCount(0)
      await expect(otherPage.getByText('모집 마감')).toBeVisible()
    } finally {
      await otherContext.close()
    }
  } finally {
    await guestContext.close()
  }

  await page.goto(`/parties/${eventId}`)
  await expect(page.getByText('2/2명 · 최소 2명')).toBeVisible()
  await expect(page.getByText('시간 입력 중')).toBeVisible()
  await expect(countAvailabilityRoundAndRequests(eventId)).resolves.toEqual({ requests: 2, rounds: 1 })
})

test('a new guest can opt into this server directly after joining an open party', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장',role:'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie:host.cookie,page })
  const eventId = await createParty(page, { capacity:3 })
  const guest = await seedAdditionalBrowserMember({ displayName:'첫 참가자',role:'member' })
  await applySessionCookie({ cookie:guest.cookie,page })
  await page.goto('/parties/'+eventId)
  await waitForApplication(page)
  await expect(page.getByLabel('Discord 알림 선택')).toHaveCount(0)
  await page.getByRole('button',{ name:'참가하기' }).click()
  const nudge = page.getByLabel('Discord 알림 선택')
  await expect(nudge.getByText('모집에 참가했습니다.')).toBeVisible()
  await nudge.getByRole('button',{ name:'이 서버의 DM 알림 켜기' }).click()
  await expect(page.getByText('이 서버의 DM 알림을 켰습니다.')).toBeVisible()
  await page.reload()
  await expect(nudge).toHaveCount(0)
  await page.goto('/settings')
  await expect(page.getByText('켜짐',{ exact:true })).toBeVisible()
})

test('guest cancellation notifies the host and a host can close below minimum then cancel from my parties', async ({ browser, page }) => {
  const host = await seedReadyBrowserMember({ displayName: '알림 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const eventId = await createParty(page, { capacity: 4 })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '취소 참가자', role: 'member' })
  const guestContext = await browser.newContext()
  try {
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${eventId}`)
    await waitForApplication(guestPage)
    await guestPage.getByRole('button', { name: '참가하기' }).click()
    await guestPage.getByRole('button', { name: '참가 취소' }).click()
    const dialog = guestPage.getByRole('dialog', { name: '참가 취소' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: '참가 취소', exact: true }).click()
    await expect(guestPage.getByRole('button', { name: '참가하기' })).toBeVisible()
  } finally {
    await guestContext.close()
  }

  await expect(countHostLeaveNotifications(host.member.id)).resolves.toBe(1)
  await page.goto(`/parties/${eventId}`)
  await page.getByRole('button', { name: '모집 마감' }).click()
  const closeDialog = page.getByRole('dialog', { name: '모집 마감' })
  await expect(closeDialog.getByRole('button', { name: '돌아가기' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(closeDialog).toBeHidden()

  let allowCloseRequest!: () => void
  const closeRequestAllowed = new Promise<void>((resolve) => { allowCloseRequest = resolve })
  let observeCloseRequest!: () => void
  const closeRequestObserved = new Promise<void>((resolve) => { observeCloseRequest = resolve })
  let closeRequestPaused = false
  await page.route('**/*', async (route) => {
    if (!closeRequestPaused && route.request().method() === 'POST') {
      closeRequestPaused = true
      observeCloseRequest()
      await closeRequestAllowed
    }
    await route.continue()
  })

  await page.getByRole('button', { name: '모집 마감' }).click()
  await closeDialog.getByRole('button', { name: '모집 마감', exact: true }).click()
  await closeRequestObserved
  await expect(page.getByRole('button', { name: '전체 취소', exact: true })).toBeDisabled()
  allowCloseRequest()
  await expect(page.getByText('시간 입력 중')).toBeVisible()
  await page.unroute('**/*')

  const documentStart = await page.evaluate(() => performance.timeOrigin)
  await page.getByRole('button', { name: '전체 취소' }).click()
  await page.getByRole('dialog', { name: '전체 취소' }).getByRole('button', { name: '전체 취소', exact: true }).click()
  await expect(page.getByText('이 모집은 전체 취소되었습니다. 새 참가나 시간 입력은 할 수 없습니다.')).toBeVisible()
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
  await openAccountMenu(page)
  await page.getByRole('link', { name: '내 약속', exact: true }).click()
  await expect(page.getByRole('heading', { name: '종료된 약속' })).toBeVisible()
  await expect(page.getByRole('link', { name: game.name, exact: true })).toBeVisible()
})

test('a new member can create, dismiss the private DM offer, and opt in later from My Parties', async ({ page }, testInfo) => {
  await page.goto('/parties/new')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fparties%2Fnew$/)

  const member = await seedBrowserMember({ displayName: '미확인 생성자', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/parties/new')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await selectGame(page)
  const low = page.getByRole('slider', { name: /희망 최소 인원/ })
  const high = page.getByRole('slider', { name: /최대 인원/ })
  await low.press('End')
  await low.press('ArrowRight')
  await expect(low).toHaveValue('4')
  await expect(high).toHaveValue('4')
  await low.press('Tab')
  await expect(high).toBeFocused()
  await high.press('ArrowLeft')
  await expect(high).toHaveValue('4')
  await high.press('ArrowRight')
  await low.press('ArrowLeft')
  await expect(low).toHaveValue('3')
  await expect(high).toHaveValue('5')
  await expect(page.getByRole('region', { name: '선택한 게임' }).getByText(game.name, { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  const nudge = page.getByLabel('Discord 알림 선택')
  await expect(nudge.getByText('모집을 만들었습니다.')).toBeVisible()
  await nudge.screenshot({ path: testInfo.outputPath('dm-nudge.png') })
  await nudge.getByRole('button', { name: '나중에' }).click()
  await expect(nudge).toHaveCount(0)
  await page.reload()
  await expect(nudge).toHaveCount(0)
  await page.goto('/me/parties')
  await page.getByRole('button', { name: '이 서버의 DM 알림 켜기' }).click()
  await expect(page.getByRole('status')).toContainText('DM 알림을 켰습니다.')
  await page.goto('/settings')
  await expect(page.getByText('켜짐',{ exact:true })).toBeVisible()
  await page.locator('[aria-labelledby="discord-delivery-title"]').screenshot({ path: testInfo.outputPath('dm-settings.png') })
})

test('malformed party link shows not found, and a stale join can refresh to the current state', async ({ browser, page }) => {
  const host = await seedReadyBrowserMember({ displayName: '새로고침 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto('/parties/not-a-uuid')
  await expect(page.getByRole('heading', { name: '이 모집은 없거나 볼 수 없습니다' })).toBeVisible()

  const eventId = await createParty(page, { capacity: 3 })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '오래된 화면 참가자', role: 'member' })
  const guestContext = await browser.newContext()
  try {
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${eventId}`)
    await waitForApplication(guestPage)
    await expect(guestPage.getByRole('button', { name: '참가하기' })).toBeVisible()

    await page.getByRole('button', { name: '모집 마감' }).click()
    await page.getByRole('dialog', { name: '모집 마감' }).getByRole('button', { name: '모집 마감', exact: true }).click()
    await expect(page.getByText('시간 입력 중')).toBeVisible()

    await guestPage.getByRole('button', { name: '참가하기' }).click()
    await expect(guestPage.getByRole('alert')).toContainText('이미 마감되었거나 시간 조율을 시작한 모집입니다.')
    await guestPage.getByRole('link', { name: '최신 상태 새로고침' }).click()
    await expect(guestPage.getByText('시간 입력 중')).toBeVisible()
    await expect(guestPage.getByRole('button', { name: '참가하기' })).toHaveCount(0)
  } finally {
    await guestContext.close()
  }
})

test('a real detail query failure shows a safe error and retry succeeds after the test table is restored', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '조회 복구 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  const eventId = await createParty(page, { capacity: 2 })
  const client = new Client({ connectionString })
  let tableRenamed = false
  let restoredTableName: string | null = null

  await client.connect()
  try {
    await client.query('ALTER TABLE public.events RENAME TO events_unavailable_for_query_test')
    tableRenamed = true
    await page.goto(`/parties/${eventId}`)
    await expect(page.getByRole('heading', { name: '모집을 불러오지 못했습니다' })).toBeVisible()
    await expect(page.getByText('요청을 처리하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')).toBeVisible()
    await expect(page.locator('body')).not.toContainText('relation "events" does not exist')
    await expect(page.getByRole('link', { name: '다시 시도' })).toHaveAttribute('href', `/parties/${eventId}`)
  } finally {
    if (tableRenamed) await client.query('ALTER TABLE public.events_unavailable_for_query_test RENAME TO events')
    try {
      const restored = await client.query<{ readonly table_name: string | null }>("SELECT to_regclass('public.events')::text AS table_name")
      restoredTableName = restored.rows[0]?.table_name ?? null
    } finally { await client.end() }
  }
  expect(restoredTableName).toBe('events')

  await page.getByRole('link', { name: '다시 시도' }).click()
  await expect(page.getByRole('heading', { name: game.name, exact: true })).toBeVisible()
})

test('mobile detail keeps actions and the manual copy fallback exposes a selectable link', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '공유 방장', role: 'member' })
  await seedCatalogGame()
  await applySessionCookie({ cookie: host.cookie, page })
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied') } } }))
  await page.setViewportSize({ width: 360, height: 844 })
  await page.goto('/parties/new')
  await waitForApplication(page)
  await capture(page, 't07-web-360-create.png')
  const createButton = page.getByRole('button', { name: '모집 만들기', exact: true })
  await createButton.scrollIntoViewIfNeeded()
  await expect(createButton).toBeInViewport()
  await createButton.focus()
  await expect(createButton).toBeFocused()
  await createParty(page, { capacity: 3 })
  await page.getByRole('button', { name: '링크 복사' }).click()
  await expect(page.getByText('복사할 수 없습니다. 브라우저 주소창에서 복사해 주십시오.')).toBeVisible()
  await expect(page.getByLabel('공유할 모집 링크')).toHaveCount(0)
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  await capture(page, 't07-web-360-detail.png')
})

async function createParty(page: import('@playwright/test').Page, { capacity, inviteOnly = false }: { readonly capacity: number; readonly inviteOnly?: boolean }): Promise<string> {
  await page.goto('/parties/new')
  await waitForApplication(page)
  await selectGame(page)
  if (inviteOnly) await page.getByRole('radio', { name: '초대 모집' }).check()
  await page.getByRole('radio', { name: '주 단위', exact: true }).check()
  const high = page.getByRole('slider', { name: /최대 인원/ })
  await high.press('Home')
  for (let count = 2; count < capacity; count++) await high.press('ArrowRight')
  await page.getByRole('button', { name: '모집 만들기', exact: true }).click()
  await expect(page).toHaveURL(/\/parties\/[0-9a-f-]+$/)
  return page.url().split('/').at(-1)!
}

async function waitForApplication(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
}

async function capture(page: import('@playwright/test').Page, name: string): Promise<void> {
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: `/private/tmp/game-resume/${name}` })
}

async function selectGame(page: import('@playwright/test').Page): Promise<void> {
  await page.getByLabel('게임 이름').fill('협동 테스트')
  await page.getByRole('button', { name: '검색', exact: true }).click()
  await page.getByRole('option', { name: new RegExp(game.name) }).click()
  await expect(page.getByRole('region', { name: '선택한 게임' }).getByText(game.name, { exact: true })).toBeVisible()
}

async function seedCatalogGame(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES ($1, $2, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', [game.appId, game.name])
  } finally {
    await client.end()
  }
}

async function setCatalogPrice(price: object | null, checkedAt = new Date()): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query(
      'UPDATE steam_games SET kr_price=$2::jsonb,kr_price_checked_at=$3 WHERE app_id=$1',
      [game.appId, price === null ? null : JSON.stringify(price), checkedAt],
    )
  } finally {
    await client.end()
  }
}

async function readEventInput(eventId: string): Promise<{ readonly capacity: number; readonly durationMinutes: number; readonly minimum: number; readonly periodKind: string }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly capacity: number; readonly durationMinutes: number; readonly minimum: number; readonly periodKind: string }>('SELECT capacity, duration_minutes AS "durationMinutes", minimum, period_kind AS "periodKind" FROM events WHERE id=$1', [eventId])
    return result.rows[0]!
  } finally {
    await client.end()
  }
}

async function readEventPeriod(eventId: string): Promise<{ readonly periodKind: string; readonly periodStartsAt: string }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly periodKind: string; readonly periodStartsAt: string }>('SELECT period_kind AS "periodKind", period_starts_at AS "periodStartsAt" FROM events WHERE id=$1', [eventId])
    return result.rows[0]!
  } finally {
    await client.end()
  }
}

async function readUndecidedEvent(eventId: string): Promise<{ readonly description: string | null; readonly periodKind: string }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly description: string | null; readonly periodKind: string }>('SELECT description, period_kind AS "periodKind" FROM events WHERE id=$1', [eventId])
    return result.rows[0]!
  } finally {
    await client.end()
  }
}

function koreanWeekday(value: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' }).format(new Date(value))
}

async function countHostLeaveNotifications(memberId: string | null): Promise<number> {
  if (!memberId) throw new Error('Host member ID is required.')
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='participant-left.v1' AND resolved_recipient_member_id = $1", [memberId])
    return Number(result.rows[0]?.count ?? 0)
  } finally {
    await client.end()
  }
}

async function countAvailabilityRoundAndRequests(eventId: string): Promise<{ readonly requests: number; readonly rounds: number }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly requests: string; readonly rounds: string }>(`SELECT
      (SELECT count(*) FROM availability_rounds WHERE event_id = $1) AS rounds,
      (SELECT count(*) FROM notification_outbox n JOIN availability_rounds r ON n.semantic_key LIKE 'round:' || r.id::text || ':%' WHERE n.kind = 'availability-request.v1' AND r.event_id = $1) AS requests`, [eventId])
    const row = result.rows[0]
    return { requests: Number(row?.requests ?? 0), rounds: Number(row?.rounds ?? 0) }
  } finally {
    await client.end()
  }
}
