import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedBrowserSession, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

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
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/calendar', { waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { level: 1, name: '캘린더' })).toBeVisible()
    await expect(page.getByText('자정 넘는 확정 게임')).toBeVisible()
    await expect(page.getByText('11월 30일 오후 11:30–12월 1일 오전 12:30')).toBeVisible()
    const event = page.locator(`a[href="/parties/${eventId}"]`).first()
    await expect(event).toBeVisible()
    await event.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/parties/${eventId}$`))
    await page.getByRole('link', { name: '캘린더' }).click()
    await expect(page).toHaveURL(/\/calendar$/)
    await page.reload()
    await expect(page.getByText('자정 넘는 확정 게임')).toBeVisible()
  } finally { await context.close() }
})

test('calendar controls remain keyboard usable on mobile and retain a user view within its breakpoint', async ({ browser }) => {
  const viewer = await seedReadyBrowserMember({ displayName: '모바일 캘린더', role: 'member' })
  const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/calendar')
    await expect(page.getByRole('button', { name: '목록', pressed: true })).toBeVisible()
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
