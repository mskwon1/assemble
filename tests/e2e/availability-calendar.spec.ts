import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'
import { setAvailabilityRange, setDate } from './input-form-helpers'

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
  await expect(page.getByTestId('availability-calendar')).toHaveAttribute('aria-busy', 'false')
  const common = page.getByTestId('availability-calendar').locator('.availability-calendar__common')
  const mine = page.getByTestId('availability-calendar').locator('.availability-calendar__mine')
  await expect(common).toHaveCount(2)
  await expect(mine).toHaveCount(2)
  await expect(common.first()).toContainText('전원 공통')
  await expect(common.first()).toHaveCSS('pointer-events', 'none')
  await expect(common.first()).toHaveCSS('padding-inline-start', '4px')
  await expect(common.first()).toHaveCSS('background-color', 'rgb(34, 61, 50)')
  await expect(common.first()).toContainText('21:30')
  await expect(common.first()).not.toContainText('~')
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()
  expect(hydrationErrors).toEqual([])
  await capture(page, 't08-calendar-hydrated.png')
  await page.setViewportSize({ width: 360, height: 844 })
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  await capture(page, 't08-calendar-hydrated-360.png')
})

for (const [width, view] of [[360, '일'], [390, '일'], [430, '일'], [1280, '주']] as const) {
  test(`the initial ${width}px availability calendar applies the responsive view after client mount`, async ({ page }) => {
    const host = await seedReadyBrowserMember({ displayName: `${width}px 초기 달력 방장`, role: 'member' })
    if (!host.member.id) throw new Error('Host member is required.')
    const event = await seedAvailabilityEvent(host.member.id)
    await applySessionCookie({ cookie: host.cookie, page })
    await page.setViewportSize({ width, height: 844 })

    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    const calendar = page.getByTestId('availability-calendar')
    await expect(calendar).toHaveAttribute('aria-busy', 'false')
    await expect(calendar.getByRole('tab', { name: view })).toHaveAttribute('aria-selected', 'true')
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
  await page.getByRole('button', { name: '직접 시간 추가' }).click()
  await setDate(page, '달력 날짜로 이동', '2099-11-07')
  await expect(page.getByTestId('availability-calendar').getByRole('columnheader', { name: '2099년 11월 7일' })).toBeVisible()
  await expect(page.getByLabel('입력한 가능 시간')).toContainText('2099-11-06 21:00')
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
  await page.getByRole('button', { name: '직접 시간 추가' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('입력한 가능 시간')).toContainText('2099-11-06 21:30')
  await page.getByRole('button', { name: '수정' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '시간 수정' })).toBeVisible()
  await setAvailabilityRange(page, '2099-11-06T21:30', '2099-11-07T01:00')
  await page.getByRole('button', { name: '시간 수정' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '삭제' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('입력한 가능 시간')).toBeEmpty()
  await page.getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('제출함')).toBeVisible()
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
  await expect(calendar.getByRole('button', { name: '오늘' })).toBeVisible()
  await expect(calendar.getByText('All-day')).toHaveCount(0)
  await expect(page.getByLabel('달력 범례')).toContainText('전원 공통 시간 (읽기 전용)')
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
  await expect(page.getByRole('alert')).toContainText('초안을 저장했습니다.')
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
  await expect(page.getByRole('alert')).toContainText('초안을 저장했습니다.')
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
  await expect(page.getByRole('alert')).toContainText('초안을 저장했습니다.')
  await expect.poll(() => savedDraftsAreHalfHours(event.roundId)).toBe(true)
  const afterResize = await draftRange(event.roundId)
  expect(afterResize?.startAt).toEqual(afterMove.startAt)
  expect(afterResize?.endAt).not.toEqual(afterMove.endAt)

  const editButton = page.getByRole('button', { name: '수정' })
  await editButton.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '시간 수정' })).toBeVisible()
  await setAvailabilityRange(page, '2099-11-06T21:30', '2099-11-08T00:30')
  await page.getByRole('button', { name: '시간 수정' }).focus()
  await page.keyboard.press('Enter')
  const deleteButton = page.getByRole('button', { name: '삭제' })
  await deleteButton.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('입력한 가능 시간')).toBeEmpty()
  await page.getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('제출함')).toBeVisible()
})

async function seedAvailabilityEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly participationId: string; readonly roundId: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990018, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['달력 조작 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990018, $2, 1, 1, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'closed', 'availability', $3)`, [eventId, hostMemberId, roundId])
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
