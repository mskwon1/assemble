import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'
import { openRangeDetails, showAvailabilityCalendar, setAvailabilityRange, setDate, setKstDateTime } from './input-form-helpers'

const connectionString = testDatabaseUrl
const baseURL = 'http://127.0.0.1:3100'
type FixturePeriod = { readonly startsAt: string; readonly endsAt: string; readonly monday: string }

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('home keeps recruitment cards when availability requests fail, keeps retry available after a network abort, then loads the real outstanding request', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '홈 요청 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const request = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  await seedOpenParty(host.member.id)
  const context = await browser.newContext()
  let tableRenamed = false
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await renameAvailabilityRoundsForHomeFailure()
    tableRenamed = true
    await page.goto(baseURL)
    await expect(page.getByRole('heading', { name: '시간 입력 요청을 불러오지 못했습니다' })).toBeVisible()
    await expect(page.getByRole('link', { name: '모집 유지 테스트 게임', exact: true })).toBeVisible()
    await restoreAvailabilityRoundsAfterHomeFailure()
    tableRenamed = false

    const requests = page.getByRole('region', { name: '시간 입력 요청', exact: true })
    let releaseAbort!: () => void
    let observeRequest!: () => void
    const retryRequestObserved = new Promise<void>((resolve) => { observeRequest = resolve })
    const abortReleased = new Promise<void>((resolve) => { releaseAbort = resolve })
    const abortRetry = async (route: import('@playwright/test').Route) => {
      const request = route.request()
      const isAvailabilityRpc = request.method() === 'GET'
        && request.headers()['x-tsr-serverfn'] === 'true'
        && new URL(request.url()).pathname.includes('/_serverFn/')
      if (!isAvailabilityRpc) return route.continue()
      observeRequest()
      await abortReleased
      await route.abort('failed')
      await page.unroute('**/*', abortRetry)
    }
    await page.route('**/*', abortRetry)
    await requests.getByRole('button', { name: '다시 시도' }).click()
    await retryRequestObserved
    await expect(requests.getByRole('button', { name: '다시 불러오는 중' })).toBeVisible()
    releaseAbort()
    await expect(page.getByRole('heading', { name: '시간 입력 요청을 불러오지 못했습니다' })).toBeVisible()
    await expect(requests.getByRole('button', { name: '다시 시도' })).toBeEnabled()

    await requests.getByRole('button', { name: '다시 시도' }).click()
    await expect(page.getByRole('heading', { name: '시간 입력 요청을 불러오지 못했습니다' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '수용 테스트 게임' })).toBeVisible()
    const requestLink = page.getByRole('link', { name: '가능한 시간 입력 수용 테스트 게임' })
    await expect(requestLink).toHaveAttribute('href', `/parties/${request.eventId}/availability?roundId=${request.roundId}`)
    await expect(page.getByRole('link', { name: '모집 유지 테스트 게임', exact: true })).toBeVisible()
  } finally {
    if (tableRenamed) await restoreAvailabilityRoundsAfterHomeFailure()
    await context.close()
  }
})

test('home identifies each pending recruitment and links to its own current round', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '별빛', role: 'member' })
  const friend = await seedAdditionalReadyBrowserMember({ displayName: '단풍', role: 'member' })
  const own = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  const repeat = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  const day = await seedAvailabilityEvent({ hostMemberId: friend.member.id!, participantMemberIds: [host.member.id!] })
  const otherGame = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  await seedAvailabilityEvent({ hostMemberId: friend.member.id! })
  await withClient(async (client) => {
    await client.query("UPDATE steam_games SET name='Stardew Valley' WHERE app_id=990081")
    await client.query("UPDATE events SET period_kind='day', period_ends_at=period_starts_at + interval '24 hours' WHERE id=$1", [day.eventId])
    await client.query('UPDATE events SET game_app_id=-4 WHERE id=$1', [otherGame.eventId])
  })
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto('/')
  const list = page.getByRole('region', { name: '시간 입력 요청', exact: true })
  await expect(list.getByRole('heading', { level: 3 })).toHaveCount(4)
  for (const [event, heading, hostName] of [
    [own, `Stardew Valley #${own.eventId.slice(0, 8)}`, '별빛'],
    [repeat, `Stardew Valley #${repeat.eventId.slice(0, 8)}`, '별빛'],
    [day, 'Stardew Valley', '단풍'],
    [otherGame, '발로란트', '별빛'],
  ] as const) {
    const card = list.getByRole('region', { name: heading, exact: true })
    await expect(card.getByRole('heading').getByRole('link')).toHaveAttribute('href', `/parties/${event.eventId}`)
    const action = card.getByRole('link', { name: `가능한 시간 입력 ${heading}`, exact: true })
    await expect(action).toHaveAttribute('href', `/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    await expect(action).toHaveAccessibleDescription(new RegExp(`플레이 기간 .*방장 ${hostName}`))
    await expect(card.getByText(event === day ? /플레이 기간 .*\(월\)/ : /플레이 기간 .*–/)).toBeVisible()
    await expect(card.getByText(/입력 마감/)).toBeVisible()
  }
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const action of await list.getByRole('link', { name: /가능한 시간 입력/ }).all()) {
      await action.click({ trial: true })
    }
    if (process.env.CAPTURE_REQUEST_CARDS === 'true') {
      await list.screenshot({ path: `docs/notes/issue-8-availability/screenshots/request-cards-${width}.png` })
    }
  }
  const dayCard = list.getByRole('region', { name: 'Stardew Valley', exact: true })
  await dayCard.getByRole('link', { name: 'Stardew Valley', exact: true }).click()
  await expect(page).toHaveURL(`/parties/${day.eventId}`)
  await page.goBack()
  await dayCard.getByRole('link', { name: /가능한 시간 입력/ }).click()
  await expect(page).toHaveURL(availabilityURL(day))
  await expect(page.getByRole('region', { name: '내 가능한 시간' })).toBeVisible()
})

test('home previews the existing cards and opens the complete recruitment list', async ({ page }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '별빛', role: 'member' })
  const host = await seedAdditionalReadyBrowserMember({ displayName: '단풍', role: 'member' })
  const request = await seedAvailabilityEvent({ hostMemberId: viewer.member.id! })
  const ids = await seedOpenParties([viewer.member.id!, host.member.id!])
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.goto('/')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  const mine = page.getByRole('region', { name: '내 약속', exact: true })
  const open = page.getByRole('region', { name: '열린 모집', exact: true })
  const cardLinks = (section: typeof mine) => section.locator('.party-card .card-detail-link')
  await expect(cardLinks(mine)).toHaveCount(3)
  await expect(cardLinks(open)).toHaveCount(3)
  for (const [section, expected] of [[mine, ids.slice(0, 3)], [open, ids.slice(4, 7)]] as const) {
    for (const [index, id] of expected.entries()) await expect(cardLinks(section).nth(index)).toHaveAttribute('href', `/parties/${id}`)
  }
  await expect(mine.locator(`a[href="/parties/${request.eventId}"]`)).toHaveCount(0)
  await expect(page.getByRole('region', { name: '시간 입력 요청', exact: true }).getByRole('link', { name: /가능한 시간 입력/ })).toBeVisible()
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.CAPTURE_HOME === 'true') await page.screenshot({ path: `.artifacts/home-existing-cards-${width}.png`, fullPage: true })
  }
  await open.getByRole('link', { name: '모집 전체 보기' }).click()
  await expect(page).toHaveURL('/parties')
  await expect(page.locator('.party-card')).toHaveCount(8)
  await expect(page.getByRole('region', { name: /시간 입력 요청|일정 동의 요청|방장 요청/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: /가능한 시간 입력/ })).toHaveCount(0)
  await expect(page.getByRole('navigation', { name: '주요 탐색' }).getByRole('link', { name: '모집', exact: true })).toHaveAttribute('aria-current', 'page')
  if (process.env.CAPTURE_HOME === 'true') {
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 900 })
      await page.screenshot({ path: `.artifacts/recruitment-list-${width}.png` })
    }
  }
  await page.locator(`.party-card a[href="/parties/${ids[7]}"]`).click()
  await expect(page).toHaveURL(`/parties/${ids[7]}`)
  await page.getByRole('link', { name: '모집 목록으로' }).click()
  await expect(page).toHaveURL('/parties')
  await page.getByRole('link', { name: '어셈블 홈' }).click()
  await expect(page).toHaveURL('/')
})

async function seedOpenParties([viewer, otherHost]: [string, string]): Promise<string[]> {
  const games = [-1, -3, -4, -5, -6, -7, -3, -4]
  const ids = games.map(() => randomUUID())
  await withClient(async client => {
    for (const [index, game] of games.entries()) {
      const host = index < 4 ? viewer : otherHost
      await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, created_at)
        VALUES ($1, $2, $3, 2, 4, 120, 'undecided', now() - $4 * interval '1 hour')`, [ids[index], game, host, index])
      await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [randomUUID(), ids[index], host])
    }
  })
  return ids
}

test('personal time entry keeps the calendar first and account, status and submit actions reachable', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '별빛', role: 'admin' })
  const guestIds = []
  for (const name of ['단풍', '여울', '노을', '달빛']) {
    const guest = await seedAdditionalReadyBrowserMember({ displayName: name, role: 'member' })
    guestIds.push(guest.member.id!)
  }
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id!, participantMemberIds: guestIds, durationMinutes: 120 })
  await withClient(async client => {
    await client.query("UPDATE steam_games SET name = '스타듀 밸리 (Stardew Valley)' WHERE app_id = 990081")
    await client.query(`INSERT INTO availability_responses (round_id, participation_id, submitted_at)
      SELECT $1, id, CASE WHEN member_id = $2 THEN NULL ELSE now() END FROM event_participations WHERE event_id = $3`, [event.roundId, host.member.id, event.eventId])
    for (const day of [0, 4, 5]) {
      await client.query(`INSERT INTO availability_ranges (response_id, kind, starts_at, ends_at)
        SELECT a.id, CASE WHEN p.member_id = $2 THEN 'draft' ELSE 'submitted' END, $3, $4
        FROM availability_responses a JOIN event_participations p ON p.id = a.participation_id WHERE round_id = $1`,
      [event.roundId, host.member.id, kstInstant(kstDateTime(event.period, day, '18:00')), kstInstant(kstDateTime(event.period, day, '20:00'))])
    }
  })
  await applySessionCookie({ cookie: host.cookie, page })
  await openAvailability(page, event)
  const editor = page.getByRole('region', { name: '내 가능한 시간' })
  const status = page.getByRole('region', { name: '제출 현황' })
  for (const width of [1280, 1024, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByTestId('availability-calendar')).toHaveAttribute('aria-busy', 'false')
    await expect(editor.getByRole('table', { name: '30분 단위 주간 시간표' })).toBeVisible()
    await expect(status.getByRole('progressbar')).toHaveAttribute('value', '4')
    const boardBox = (await editor.boundingBox())!
    const statusBox = (await status.boundingBox())!
    if (width >= 1200) expect(statusBox.x).toBeGreaterThan(boardBox.x + boardBox.width)
    else expect(statusBox.y).toBeGreaterThan(boardBox.y + boardBox.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.getByRole('button', { name: '제출하기', exact: true })).toBeInViewport()
    const account = page.getByLabel('계정 및 서버 메뉴, 별빛', { exact: true })
    await account.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('link', { name: '초대 관리' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(account).toBeFocused()
    await expect(page.getByRole('link', { name: '초대 관리' })).toBeHidden()
    if (process.env.CAPTURE_INPUT_LAYOUT === 'true' && width !== 1024) {
      await account.blur()
      await page.screenshot({ path: `docs/notes/issue-8-availability/screenshots/input-after-${width}.png` })
    }
  }
})

test('host can expand and refresh the submission roster without losing edits, while guests see only counts', async ({ page, browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '별빛', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '단풍', role: 'member' })
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id!, participantMemberIds: [guest.member.id!] })
  await applySessionCookie({ cookie: host.cookie, page })
  await openAvailability(page, event)
  const panel = page.getByRole('region', { name: '제출 현황', exact: true })
  const toggle = panel.getByText('참가자별 제출 현황', { exact: true })
  const waiting = panel.getByRole('region', { name: '미제출', exact: true })
  const done = panel.getByRole('region', { name: '제출 완료', exact: true })
  await expect(waiting).toBeHidden()
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(waiting.getByRole('listitem')).toHaveCount(2)
  await expect(done.getByRole('heading')).toContainText('0명')
  await addRange(page, kstDateTime(event.period, 0, '19:00'), kstDateTime(event.period, 0, '20:00'))
  const guestContext = await browser.newContext()
  try {
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await openAvailability(guestPage, event)
    await expect(guestPage.getByRole('progressbar')).toHaveAttribute('value', '0')
    await expect(guestPage.getByText('참가자별 제출 현황')).toHaveCount(0)
    await guestPage.getByRole('button', { name: '시간 없음으로 제출하기' }).click()
    await guestPage.getByRole('dialog').getByRole('button', { name: '제출하기' }).click()
    await expect(guestPage.getByText('제출함', { exact: true })).toBeVisible()
  } finally { await guestContext.close() }
  await panel.getByRole('button', { name: '현황 새로고침' }).click()
  await expect(done.getByRole('listitem')).toHaveCount(1)
  await expect(done.locator('.submission-member-name')).toHaveText('단풍')
  await expect(waiting.getByRole('listitem')).toHaveCount(1)
  await expect(waiting.locator('.submission-member-name')).toHaveText('별빛')
  await expect(panel.getByRole('progressbar')).toHaveAttribute('value', '1')
  await expect(page.getByRole('button', { name: '제출하기', exact: true })).toBeEnabled()
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(done).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.CAPTURE_HOST_ROSTER === 'true') {
      await panel.getByRole('button', { name: '현황 새로고침' }).blur()
      await page.getByRole('complementary', { name: '제출 현황 및 관리' }).screenshot({ path: `docs/notes/issue-8-availability/screenshots/host-submission-roster-${width}.png` })
    }
  }
  await toggle.click()
  await expect(waiting).toBeHidden()
})

test('same tab restores unsaved time and deletions without submitting them', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '임시 입력 방장', role: 'member' })
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  await applySessionCookie({ cookie: host.cookie, page })
  await openAvailability(page, event)
  const start = kstDateTime(event.period, 0, '19:00')
  const end = kstDateTime(event.period, 0, '21:00')
  await addRange(page, start, end)
  await page.goto('/me/parties')
  await page.goBack()
  await showAvailabilityCalendar(page)
  const painted = page.locator('.availability-calendar__mine')
  await expect(painted).toHaveCount(1)
  expect(await readPersistedRange(event.roundId, host.member.id!, 'draft')).toEqual([])
  expect(await readPersistedRange(event.roundId, host.member.id!, 'submitted')).toEqual([])
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
  await (await openRangeDetails(page)).getByRole('button', { name: '구간 삭제' }).click()
  await page.reload()
  await showAvailabilityCalendar(page)
  await expect(painted).toHaveCount(0)
  expect(await readPersistedRange(event.roundId, host.member.id!, 'draft')).toHaveLength(1)
  expect(await readPersistedRange(event.roundId, host.member.id!, 'submitted')).toEqual([])
})

test('explicit saves still work when the browser denies tab storage', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '저장 확인 방장', role: 'member' })
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  await applySessionCookie({ cookie: host.cookie, page })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage disabled', 'SecurityError') } })
  })
  await openAvailability(page, event)
  const start = kstDateTime(event.period, 0, '20:00')
  const end = kstDateTime(event.period, 0, '21:00')
  await addRange(page, start, end)
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByText('초안을 저장했습니다.')).toBeVisible()
  await page.reload()
  await showAvailabilityCalendar(page)
  await expect(page.locator('.availability-calendar__mine')).toHaveCount(1)
  expect(await readPersistedRange(event.roundId, host.member.id!, 'draft')).toEqual([{ startAt: kstInstant(start), endAt: kstInstant(end) }])
  expect(await readPersistedRange(event.roundId, host.member.id!, 'submitted')).toEqual([])
})

test('restoring a tab respects newer server drafts and a replacement round', async ({ page, context }) => {
  const host = await seedReadyBrowserMember({ displayName: '여러 탭 방장', role: 'member' })
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id! })
  await applySessionCookie({ cookie: host.cookie, page })
  await openAvailability(page, event)
  await addRange(page, kstDateTime(event.period, 0, '18:00'), kstDateTime(event.period, 0, '19:00'))
  const other = await context.newPage()
  await openAvailability(other, event)
  await showAvailabilityCalendar(other)
  await expect(other.locator('.availability-calendar__mine')).toHaveCount(0)
  const start = kstDateTime(event.period, 0, '20:00')
  await addRange(other, start, kstDateTime(event.period, 0, '22:00'))
  await other.getByRole('button', { name: '초안 저장' }).click()
  await expect(other.getByText('초안을 저장했습니다.')).toBeVisible()
  await page.reload()
  const details = await openRangeDetails(page)
  await expect(details).toContainText('20:00')
  await details.getByRole('button', { name: '구간 삭제' }).click()
  await addRange(page, kstDateTime(event.period, 0, '12:00'), kstDateTime(event.period, 0, '13:00'))
  const roundId = await replaceCurrentRound(event.eventId, event.roundId)
  await openAvailability(page, { ...event, roundId })
  await showAvailabilityCalendar(page)
  await expect(page.locator('.availability-calendar__mine')).toHaveCount(0)
})

test('save A then B then A persists the final normalized draft instead of reusing an earlier receipt', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '초안 왕복 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await openAvailability(page, event)
    const a = { start: kstDateTime(event.period, 0, '20:00'), end: kstDateTime(event.period, 0, '21:00') }
    const b = { start: kstDateTime(event.period, 1, '20:00'), end: kstDateTime(event.period, 1, '21:00') }
    await addRange(page, a.start, a.end)
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toEqual([{ startAt: kstInstant(a.start), endAt: kstInstant(a.end) }])
    await addRange(page, b.start, b.end)
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toHaveLength(2)
    const detail = await openRangeDetails(page, b.start)
    await detail.getByRole('button', { name: '구간 삭제' }).click()
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toEqual([{ startAt: kstInstant(a.start), endAt: kstInstant(a.end) }])
  } finally { await context.close() }
})

test('an aborted save keeps the visible draft and retries the identical command payload', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '중단 저장 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    const postBodies: string[] = []
    await applySessionCookie({ cookie: host.cookie, page })
    await openAvailability(page, event)
    const start = kstDateTime(event.period, 0, '20:00')
    const end = kstDateTime(event.period, 0, '21:00')
    await addRange(page, start, end)
    const abort = async (route: import('@playwright/test').Route) => { if (route.request().method() !== 'POST') return route.continue(); postBodies.push(route.request().postData() ?? ''); await route.abort('failed'); await page.unroute('**/*', abort) }
    await page.route('**/*', abort)
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('alert')).toContainText('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    await expect(await openRangeDetails(page)).toContainText(start.replace('T', ' '))
    await page.keyboard.press('Escape')
    page.on('request', (request) => { if (request.method() === 'POST') postBodies.push(request.postData() ?? '') })
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('status').filter({ hasText: '초안을 저장했습니다.' })).toBeVisible()
    expect(postBodies).toHaveLength(2)
    expect(postBodies[1]).toBe(postBodies[0])
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toEqual([{ startAt: kstInstant(start), endAt: kstInstant(end) }])
  } finally { await context.close() }
})

test('a stale refresh after a local edit keeps a visible recoverable draft', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '오래된 초안 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await openAvailability(page, event)
    const start = kstDateTime(event.period, 0, '20:00')
    await addRange(page, start, kstDateTime(event.period, 0, '21:00'))
    const nextRoundId = await replaceCurrentRound(event.eventId, event.roundId)
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('alert')).toContainText('현재 회차 또는 기한이 변경되었습니다.')
    await page.getByRole('button', { name: '최신 상태 확인' }).click()
    await expect(page.getByRole('heading', { name: '새 시간 입력 회차가 있습니다' })).toBeVisible()
    await expect(page.getByLabel('복구할 초안')).toContainText(start.replace('T', ' '))
    await expect(page.getByRole('link', { name: '현재 회차 열기' })).toHaveAttribute('href', `/parties/${event.eventId}/availability?roundId=${nextRoundId}`)
  } finally { await context.close() }
})

test('a persisted save reports success separately when its post-mutation refresh fails', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '새로고침 실패 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await openAvailability(page, event)
    const start = kstDateTime(event.period, 0, '20:00')
    const end = kstDateTime(event.period, 0, '21:00')
    await addRange(page, start, end)
    let mutationSeen = false
    const failRefresh = async (route: import('@playwright/test').Route) => {
      if (route.request().method() === 'POST') { mutationSeen = true; return route.continue() }
      if (mutationSeen && route.request().method() === 'GET') { await route.abort('failed'); await page.unroute('**/*', failRefresh); return }
      await route.continue()
    }
    await page.route('**/*', failRefresh)
    await page.getByRole('button', { name: '초안 저장' }).click()
    await expect(page.getByRole('alert')).toContainText('초안을 저장했습니다. 최신 화면을 불러오지 못했습니다.')
    await page.getByRole('button', { name: '최신 상태 확인' }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toEqual([{ startAt: kstInstant(start), endAt: kstInstant(end) }])
  } finally { await context.close() }
})

test('UTC and Los Angeles browsers persist the same Korean manual range and host deadline instant', async ({ browser }) => {
  for (const timezoneId of ['UTC', 'America/Los_Angeles'] as const) {
    const host = await seedReadyBrowserMember({ displayName: `${timezoneId} 방장`, role: 'member' })
    if (!host.member.id) throw new Error('Host member is required.')
    const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
    const context = await browser.newContext({ timezoneId })
    try {
      const page = await context.newPage()
      await applySessionCookie({ cookie: host.cookie, page })
      await openAvailability(page, event)
      const rangeStart = kstDateTime(event.period, 0, '21:30')
      const rangeEnd = kstDateTime(event.period, 0, '23:00')
      const deadline = kstDateTime(event.period, 5, '22:00')
      await addRange(page, rangeStart, rangeEnd)
      await page.getByRole('button', { name: '제출하기' }).click()
      await expect(page.getByRole('heading', {name: '전원 공통 시간'})).toBeVisible()
      await page.locator('summary').filter({ hasText: '방장 관리' }).click()
      await page.getByRole('button', { name: '기한 변경' }).click()
      const dialog = page.getByRole('dialog', { name: '입력 기한 변경' })
      await setKstDateTime(page, { date: '새 기한 (한국 시간) 날짜', time: '새 기한 (한국 시간) 시각' }, deadline)
      await dialog.getByRole('button', { name: '다음', exact: true }).click()
      await dialog.getByRole('button', { name: '기한 변경 확인' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('status').filter({ hasText: '입력 기한을 변경했습니다.' })).toBeVisible()

      await expect(readPersistedRange(event.roundId, host.member.id, 'submitted')).resolves.toEqual([{ startAt: kstInstant(rangeStart), endAt: kstInstant(rangeEnd) }])
      await expect(readDeadline(event.roundId)).resolves.toBe(kstInstant(deadline))
    } finally {
      await context.close()
    }
  }
})

test('an explicit empty submission is a response, while an unsubmitted edit does not change the common submitted window', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '교집합 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '교집합 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id, participantMemberIds: [guest.member.id], durationMinutes: 60 })
  const hostContext = await browser.newContext({ timezoneId: 'UTC' })
  const guestContext = await browser.newContext({ timezoneId: 'America/Los_Angeles' })
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await openAvailability(hostPage, event)
    await addRange(hostPage, kstDateTime(event.period, 0, '21:00'), kstDateTime(event.period, 0, '23:30'))
    await hostPage.getByRole('button', { name: '제출하기' }).click()
    await openAvailability(guestPage, event)
    await addRange(guestPage, kstDateTime(event.period, 0, '22:00'), kstDateTime(event.period, 0, '23:00'))
    await guestPage.getByRole('button', { name: '제출하기' }).click()

    await expect.poll(() => submittedCount(event.roundId)).toBe(2)
    await hostPage.reload()
    await expect(hostPage.getByRole('heading', { name: '전원 공통 시간' })).toBeVisible()
    const rosterToggle = hostPage.getByText('참가자별 제출 현황', { exact: true })
    await rosterToggle.click()
    await expect(hostPage.getByRole('region', { name: '제출 완료', exact: true }).getByRole('listitem')).toHaveCount(2)
    await expect(hostPage.getByRole('region', { name: '미제출', exact: true }).getByRole('heading')).toContainText('0명')
    const commonStart = kstDateTime(event.period, 0, '22:00').replace('T', ' ') + ' 시작'
    const startCell = hostPage.getByRole('button', { name: commonStart })
    await expect(startCell).toBeVisible()
    await hostPage.getByRole('button', { name: '내 시간표 보기' }).click()
    await addRange(hostPage, kstDateTime(event.period, 1, '20:00'), kstDateTime(event.period, 1, '21:00'))
    await hostPage.getByRole('button', { name: '공통 시간표 보기' }).click()
    await expect(startCell).toBeVisible()
    await expect(hostPage.getByRole('table', { name: '전원 공통 주간 시간표' }).getByRole('button')).toHaveCount(1)
    await expect(readPersistedRange(event.roundId, host.member.id, 'submitted')).resolves.toEqual([{ startAt: kstInstant(kstDateTime(event.period, 0, '21:00')), endAt: kstInstant(kstDateTime(event.period, 0, '23:30')) }])
    await expect(readPersistedRange(event.roundId, host.member.id, 'draft')).resolves.toEqual([{ startAt: kstInstant(kstDateTime(event.period, 0, '21:00')), endAt: kstInstant(kstDateTime(event.period, 0, '23:30')) }])

    const empty = await seedAdditionalReadyBrowserMember({ displayName: '빈 응답 참가자', role: 'member' })
    if (!empty.member.id) throw new Error('Empty-response member is required.')
    const emptyEvent = await seedAvailabilityEvent({ hostMemberId: empty.member.id })
    const emptyContext = await browser.newContext()
    try {
      const emptyPage = await emptyContext.newPage()
      await applySessionCookie({ cookie: empty.cookie, page: emptyPage })
      await openAvailability(emptyPage, emptyEvent)
      await emptyPage.getByRole('button', { name: '제출하기' }).click()
      await emptyPage.getByRole('dialog', { name: '가능한 시간 없음으로 제출하시겠습니까?' }).getByRole('button', { name: '제출하기' }).click()
      await expect(emptyPage.getByText('제출함')).toBeVisible()
      await expect(submissionState(emptyEvent.roundId, empty.member.id)).resolves.toEqual({ submitted: true, rangeCount: 0 })
    } finally {
      await emptyContext.close()
    }
  } finally {
    await hostContext.close()
    await guestContext.close()
  }
})

test('no-common all-submitted period change creates a draft-only 24-hour round and rejects stale or nonparticipant input', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '회차 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '회차 참가자', role: 'member' })
  const outsider = await seedAdditionalReadyBrowserMember({ displayName: '회차 외부인', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Participants are required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id, participantMemberIds: [guest.member.id], durationMinutes: 60 })
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await openAvailability(hostPage, event)
    await addRange(hostPage, kstDateTime(event.period, 0, '20:00'), kstDateTime(event.period, 0, '21:00'))
    await hostPage.getByRole('button', { name: '제출하기' }).click()
    await openAvailability(guestPage, event)
    await addRange(guestPage, kstDateTime(event.period, 1, '20:00'), kstDateTime(event.period, 1, '21:00'))
    await guestPage.getByRole('button', { name: '제출하기' }).click()

    await expect.poll(() => submittedCount(event.roundId)).toBe(2)
    await hostPage.reload()
    await expect(hostPage.getByText(/연속으로 플레이할 수 있는 시간이 없습니다/)).toBeVisible()
    await hostPage.getByRole('button', { name: '기간 변경' }).click()
    const dialog = hostPage.getByRole('dialog', { name: '플레이 기간 변경' })
    const monday = nextMondayAfter(event.period)
    await setDate(hostPage, '플레이 주', monday)
    await dialog.getByRole('button', { name: '다음', exact: true }).click()
    await dialog.getByRole('button', { name: '기간 변경 확인' }).click()
    await expect.poll(() => currentRound(event.eventId)).not.toBe(event.roundId)
    const newRoundId = await currentRound(event.eventId)
    if (!newRoundId) throw new Error('New availability round is required.')
    await expect(hostPage).toHaveURL(availabilityURL({ eventId: event.eventId, roundId: newRoundId }))
    await expect(roundTransition(event.eventId, event.roundId, newRoundId)).resolves.toEqual({ closed: true, currentRound: newRoundId, submittedCount: 0, deadlineWithin24Hours: true })

    await hostPage.goto(availabilityURL(event))
    await expect(hostPage.getByRole('heading', { name: '새 시간 입력 회차가 있습니다' })).toBeVisible()
    await applySessionCookie({ cookie: outsider.cookie, page: await outsiderContext.newPage() })
    const outsiderPage = outsiderContext.pages()[0]!
    await outsiderPage.goto(availabilityURL({ eventId: event.eventId, roundId: newRoundId }))
    await expect(outsiderPage.getByRole('heading', { name: '시간 입력 권한이 없습니다' })).toBeVisible()
  } finally {
    await hostContext.close()
    await guestContext.close()
    await outsiderContext.close()
  }
})

test('expired input remains blocked until the host extends the current round', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '연장 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '연장 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id, participantMemberIds: [guest.member.id], deadlineAt: '2001-01-01T00:00:00.000Z' })
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await openAvailability(guestPage, event)
    await showAvailabilityCalendar(guestPage)
    await expect(guestPage.getByRole('button', { name: '시간 추가' })).toBeDisabled()
    await expect(guestPage.getByRole('button', { name: '제출하기' })).toBeDisabled()

    await openAvailability(hostPage, event)
    await hostPage.getByText('방장 관리', { exact: true }).click()
    await hostPage.getByRole('button', { name: '기한 변경' }).click()
    const deadlineDialog = hostPage.getByRole('dialog', { name: '입력 기한 변경' })
    await setKstDateTime(hostPage, { date: '새 기한 (한국 시간) 날짜', time: '새 기한 (한국 시간) 시각' }, kstDateTime(event.period, 5, '22:00'))
    await deadlineDialog.getByRole('button', { name: '다음', exact: true }).click()
    await deadlineDialog.getByRole('button', { name: '기한 변경 확인' }).click()
    await expect(deadlineDialog).toBeHidden()
    await expect(hostPage.getByRole('status').filter({ hasText: '입력 기한을 변경했습니다.' })).toBeVisible()
    await guestPage.reload()
    await showAvailabilityCalendar(guestPage)
    await expect(guestPage.getByRole('button', { name: '시간 추가' })).toBeEnabled()
    await addRange(guestPage, kstDateTime(event.period, 0, '21:00'), kstDateTime(event.period, 0, '22:00'))
    await expect(guestPage.getByRole('button', { name: '제출하기' })).toBeEnabled()
  } finally {
    await hostContext.close()
    await guestContext.close()
  }
})

test('failed host deadline and period forms retain entered values, and a pending request locks other host actions after closing its dialog', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '관리 실패 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '관리 실패 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id, participantMemberIds: [guest.member.id], durationMinutes: 60 })
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await submitRange(hostPage, event, kstDateTime(event.period, 0, '20:00'), kstDateTime(event.period, 0, '21:00'))
    await submitRange(guestPage, event, kstDateTime(event.period, 1, '20:00'), kstDateTime(event.period, 1, '21:00'))
    await hostPage.reload()

    const deadlineValue = kstDateTime(event.period, 5, '22:00')
    await hostPage.getByText('방장 관리', { exact: true }).click()
    await hostPage.getByRole('button', { name: '기한 변경' }).click()
    const deadlineDialog = hostPage.getByRole('dialog', { name: '입력 기한 변경' })
    await setKstDateTime(hostPage, { date: '새 기한 (한국 시간) 날짜', time: '새 기한 (한국 시간) 시각' }, deadlineValue)
    await deadlineDialog.getByRole('button', { name: '다음', exact: true }).click()
    const heldDeadline = await holdNextPost(hostPage)
    await deadlineDialog.getByRole('button', { name: '기한 변경 확인' }).click()
    await heldDeadline.observed
    await expect(deadlineDialog.getByRole('button', { name: '취소' })).toBeDisabled()
    await expect(hostPage.getByRole('button', { name: '모집 취소' })).toBeDisabled()
    await heldDeadline.abort()
    await expect(hostPage.getByRole('alert')).toContainText('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    await expect(deadlineDialog).toBeVisible()
    await deadlineDialog.getByRole('button', { name: '취소' }).click()

    const monday = nextMondayAfter(event.period)
    await hostPage.getByRole('button', { name: '기간 변경' }).click()
    const periodDialog = hostPage.getByRole('dialog', { name: '플레이 기간 변경' })
    await expect(periodDialog.getByRole('radio')).toHaveCount(3)
    await expect(periodDialog.getByRole('radio', { name: '주 단위' })).toBeChecked()
    await periodDialog.getByRole('button', { name: '다음', exact: true }).click()
    await expect(periodDialog.getByText('현재와 다른 플레이 기간을 선택하십시오.')).toBeVisible()
    await setDate(hostPage, '플레이 주', monday)
    await periodDialog.getByRole('button', { name: '다음', exact: true }).click()
    await failNextPost(hostPage)
    await periodDialog.getByRole('button', { name: '기간 변경 확인' }).click()
    await expect(periodDialog).toBeVisible()
    await expect(periodDialog).toContainText(`새 기간: ${monday}부터 7일`)
  } finally {
    await hostContext.close()
    await guestContext.close()
  }
})

test('home, party detail, and the persisted availability-request deep link all open and refresh the same current route', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '탐색 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent({ hostMemberId: host.member.id })
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(baseURL)
    await page.getByRole('link', { name: '가능한 시간 입력' }).click()
    await expect(page).toHaveURL(availabilityURL(event))
    await page.reload()
    await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
    await page.getByRole('link', { name: '모집으로' }).click()
    await page.getByRole('link', { name: '가능한 시간 입력' }).click()
    await expect(page).toHaveURL(availabilityURL(event))
    await page.goto('/me/parties')
    const task = page.getByRole('region', { name: '내가 할 일' }).getByRole('link', { name: '가능한 시간 입력' })
    await task.click()
    await expect(page).toHaveURL(availabilityURL(event))
    const deepLink = await availabilityRequestDeepLink(event.roundId)
    expect(deepLink).toBe(availabilityURL(event))
    if (!deepLink) throw new Error('Availability request deep link is required.')
    await page.goto(deepLink)
    await page.reload()
    await expect(page).toHaveURL(availabilityURL(event))
    await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
  } finally {
    await context.close()
  }
})

async function seedAvailabilityEvent({ hostMemberId, participantMemberIds = [], durationMinutes = 60, deadlineAt }: { readonly hostMemberId: string; readonly participantMemberIds?: readonly string[]; readonly durationMinutes?: number; readonly deadlineAt?: string }): Promise<{ readonly eventId: string; readonly roundId: string; readonly period: FixturePeriod }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const fixturePeriod = futureKstWeek()
  const resolvedDeadline = deadlineAt ?? kstInstant(kstDateTime(fixturePeriod, 5, '22:00'))
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990081, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['수용 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990081, $2, 1, $3, $4, 'week', $5, $6, 'closed', 'availability', $7)`, [eventId, hostMemberId, participantMemberIds.length + 1, durationMinutes, fixturePeriod.startsAt, fixturePeriod.endsAt, roundId])
    const participations = [hostMemberId, ...participantMemberIds].map((memberId) => ({ id: randomUUID(), memberId }))
    for (const participation of participations) await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participation.id, eventId, participation.memberId])
    await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, $3)', [roundId, eventId, resolvedDeadline])
    for (const participation of participations) await client.query(`INSERT INTO notification_outbox (id, kind, payload_version, payload, semantic_key, recipient_key, resolved_recipient_member_id, resolved_delivery_generation, scheduled_at, next_attempt_at, expires_at, state)
      VALUES ($1, 'availability-request.v1', 1, $2, $3, $4, $5, 1, now(), now(), $6, 'scheduled')`, [randomUUID(), JSON.stringify({ roundId, participationId: participation.id }), `round:${roundId}:participation:${participation.id}`, `member:${participation.memberId}`, participation.memberId, resolvedDeadline])
  } finally {
    await client.end()
  }
  return { eventId, roundId, period: fixturePeriod }
}

async function seedOpenParty(hostMemberId: string): Promise<void> {
  const eventId = randomUUID()
  const fixturePeriod = futureKstWeek()
  await withClient(async (client) => {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990082, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['모집 유지 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase)
      VALUES ($1, 990082, $2, 1, 2, 60, 'week', $3, $4, 'open', 'uncoordinated')`, [eventId, hostMemberId, fixturePeriod.startsAt, fixturePeriod.endsAt])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [randomUUID(), eventId, hostMemberId])
  })
}

async function renameAvailabilityRoundsForHomeFailure(): Promise<void> { await withClient(async (client) => { await client.query('ALTER TABLE availability_rounds RENAME TO availability_rounds_home_request_failure') }) }
async function restoreAvailabilityRoundsAfterHomeFailure(): Promise<void> { await withClient(async (client) => { await client.query('ALTER TABLE availability_rounds_home_request_failure RENAME TO availability_rounds') }) }

async function openAvailability(page: Page, event: { readonly eventId: string; readonly roundId: string }): Promise<void> {
  await page.goto(availabilityURL(event))
  await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
}

async function submitRange(page: Page, event: { readonly eventId: string; readonly roundId: string }, start: string, end: string): Promise<void> {
  await openAvailability(page, event)
  await addRange(page, start, end)
  await page.getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByRole('status').filter({ hasText: '가능한 시간을 제출했습니다.' })).toBeVisible()
  await expect(page.getByText('제출함')).toBeVisible()
}

async function addRange(page: Page, start: string, end: string): Promise<void> {
  await setAvailabilityRange(page, start, end)
  await page.getByRole('button', { name: '추가', exact: true }).click()
  await expect(page.locator('.availability-calendar__mine').first()).toBeVisible()
}

function availabilityURL(event: { readonly eventId: string; readonly roundId: string }): string {
  return `${baseURL}/parties/${event.eventId}/availability?roundId=${event.roundId}`
}

function futureKstWeek(): FixturePeriod {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  const current = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  current.setUTCDate(current.getUTCDate() + 14 + ((8 - current.getUTCDay()) % 7))
  const monday = current.toISOString().slice(0, 10)
  current.setUTCDate(current.getUTCDate() + 7)
  return { monday, startsAt: kstInstant(`${monday}T00:00`), endsAt: kstInstant(`${current.toISOString().slice(0, 10)}T00:00`) }
}

function kstDateTime(period: FixturePeriod, daysAfterMonday: number, time: string): string { const date = new Date(`${period.monday}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + daysAfterMonday); return `${date.toISOString().slice(0, 10)}T${time}` }
function kstInstant(value: string): string { return new Date(`${value}:00+09:00`).toISOString() }
function nextMondayAfter(period: FixturePeriod): string { return kstDateTime(period, 7, '00:00').slice(0, 10) }

async function readPersistedRange(roundId: string, memberId: string, kind: 'draft' | 'submitted'): Promise<readonly { readonly startAt: string; readonly endAt: string }[]> {
  return withClient(async (client) => (await client.query<{ readonly startAt: Date; readonly endAt: Date }>(`SELECT r.starts_at AS "startAt", r.ends_at AS "endAt" FROM availability_ranges r
    JOIN availability_responses response ON response.id=r.response_id JOIN event_participations participation ON participation.id=response.participation_id
    WHERE response.round_id=$1 AND participation.member_id=$2 AND r.kind=$3 ORDER BY r.starts_at`, [roundId, memberId, kind])).rows.map((row) => ({ startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() })))
}

async function readDeadline(roundId: string): Promise<string | null> { return withClient(async (client) => (await client.query<{ readonly deadlineAt: Date }>('SELECT deadline_at AS "deadlineAt" FROM availability_rounds WHERE id=$1', [roundId])).rows[0]?.deadlineAt.toISOString() ?? null) }
async function submissionState(roundId: string, memberId: string): Promise<{ readonly submitted: boolean; readonly rangeCount: number }> { return withClient(async (client) => {
  const row = (await client.query<{ readonly submitted: boolean; readonly rangeCount: string }>(`SELECT response.submitted_at IS NOT NULL AS submitted, count(r.id) AS "rangeCount" FROM availability_responses response
    JOIN event_participations participation ON participation.id=response.participation_id LEFT JOIN availability_ranges r ON r.response_id=response.id AND r.kind='submitted'
    WHERE response.round_id=$1 AND participation.member_id=$2 GROUP BY response.submitted_at`, [roundId, memberId])).rows[0]
  return { submitted: row?.submitted ?? false, rangeCount: Number(row?.rangeCount ?? 0) }
}) }
async function submittedCount(roundId: string): Promise<number> { return withClient(async (client) => Number((await client.query<{ readonly count: string }>('SELECT count(*) FROM availability_responses WHERE round_id=$1 AND submitted_at IS NOT NULL', [roundId])).rows[0]?.count ?? 0)) }
async function currentRound(eventId: string): Promise<string | null> { return withClient(async (client) => (await client.query<{ readonly roundId: string | null }>('SELECT current_round_id AS "roundId" FROM events WHERE id=$1', [eventId])).rows[0]?.roundId ?? null) }
async function replaceCurrentRound(eventId: string, roundId: string): Promise<string> { return withClient(async (client) => {
  const nextRoundId = randomUUID()
  await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, now() + interval \'1 day\')', [nextRoundId, eventId])
  await client.query('UPDATE availability_rounds SET closed_at=now() WHERE id=$1', [roundId])
  await client.query('UPDATE events SET current_round_id=$2 WHERE id=$1', [eventId, nextRoundId])
  return nextRoundId
}) }
async function roundTransition(eventId: string, oldRoundId: string, newRoundId: string): Promise<{ readonly closed: boolean; readonly currentRound: string | null; readonly submittedCount: number; readonly deadlineWithin24Hours: boolean }> { return withClient(async (client) => {
  const oldRound = await client.query<{ readonly closed: boolean }>('SELECT closed_at IS NOT NULL AS closed FROM availability_rounds WHERE id=$1', [oldRoundId])
  const event = await client.query<{ readonly currentRound: string }>('SELECT current_round_id AS "currentRound" FROM events WHERE id=$1', [eventId])
  const submitted = await client.query<{ readonly count: string }>('SELECT count(*) FROM availability_responses WHERE round_id=$1 AND submitted_at IS NOT NULL', [newRoundId])
  const deadline = await readDeadline(newRoundId)
  const remaining = deadline ? new Date(deadline).getTime() - Date.now() : Number.NaN
  return { closed: oldRound.rows[0]?.closed ?? false, currentRound: event.rows[0]?.currentRound ?? null, submittedCount: Number(submitted.rows[0]?.count ?? 0), deadlineWithin24Hours: remaining > 23 * 60 * 60 * 1000 && remaining <= 24 * 60 * 60 * 1000 }
}) }
async function availabilityRequestDeepLink(roundId: string): Promise<string | null> { return withClient(async (client) => {
  const row = (await client.query<{ readonly eventId: string; readonly requestRoundId: string }>(`SELECT round.event_id AS "eventId", payload::jsonb->>'roundId' AS "requestRoundId" FROM notification_outbox request
    JOIN availability_rounds round ON request.semantic_key LIKE 'round:' || round.id::text || ':%' WHERE request.kind='availability-request.v1' AND round.id=$1 ORDER BY request.created_at LIMIT 1`, [roundId])).rows[0]
  return row ? availabilityURL({ eventId: row.eventId, roundId: row.requestRoundId }) : null
}) }
async function withClient<T>(operation: (client: Client) => Promise<T>): Promise<T> { const client = new Client({ connectionString }); await client.connect(); try { return await operation(client) } finally { await client.end() } }

async function holdNextPost(page: Page): Promise<{ readonly observed: Promise<void>; readonly abort: () => Promise<void> }> {
  let release!: () => void
  let seen!: () => void
  const observed = new Promise<void>((resolve) => { seen = resolve })
  const released = new Promise<void>((resolve) => { release = resolve })
  const handler = async (route: import('@playwright/test').Route) => { if (route.request().method() !== 'POST') return route.continue(); seen(); await released; await route.abort('failed'); await page.unroute('**/*', handler) }
  await page.route('**/*', handler)
  return { observed, abort: async () => release() }
}

async function failNextPost(page: Page): Promise<void> {
  const handler = async (route: import('@playwright/test').Route) => { if (route.request().method() !== 'POST') return route.continue(); await route.abort('failed'); await page.unroute('**/*', handler) }
  await page.route('**/*', handler)
}
