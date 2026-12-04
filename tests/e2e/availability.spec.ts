import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'
import { expectDatePickerVisible, openAvailabilityInput, openRangeDetails, setAvailabilityRange } from './input-form-helpers'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('a participant saves a short draft, then submits a sufficient range or an explicit empty response', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '시간 입력 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeDisabled()
  await expect(page.getByTestId('availability-calendar')).toBeVisible()
  await openAvailabilityInput(page)
  await expectDatePickerVisible(page, '가능한 날짜')
  await setAvailabilityRange(page, event.startInput, event.firstEndInput)
  await page.getByRole('button', { name: '추가', exact: true }).click()
  await expect(await openRangeDetails(page)).toContainText(event.startLabel)
  await page.keyboard.press('Escape')
  await expect(page.getByText('플레이 1시간 이상 연속으로 가능한 시간을 선택하십시오.')).toBeVisible()
  await expect(page.getByRole('button', { name: '제출하기' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByText('초안을 저장했습니다.')).toBeVisible()
  await (await openRangeDetails(page)).getByRole('button', { name: '시간 조정' }).click()
  await setAvailabilityRange(page, event.startInput, event.updatedEndInput)
  await page.getByRole('button', { name: '적용' }).click()
  await expect(await openRangeDetails(page)).toContainText(event.updatedEndLabel)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: '제출하기' })).toBeEnabled()
  const actualNow = Date.now()
  await page.clock.setFixedTime(
    new Date(`${event.updatedEndInput}:00+09:00`).getTime() + 30 * 60_000,
  )
  await page.getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByText('플레이 1시간 이상 연속으로 가능한 시간을 선택하십시오.')).toBeVisible()
  await page.clock.setFixedTime(actualNow)
  await (await openRangeDetails(page)).getByRole('button', { name: '시간 조정' }).click()
  await setAvailabilityRange(page, event.startInput, event.updatedEndInput)
  await page.getByRole('button', { name: '적용' }).click()
  await page.getByRole('button', { name: '제출하기' }).click()
  await page.getByRole('button', {name: '내 시간표 보기'}).click()
  await expect(page.getByText('제출함')).toBeVisible()
  await (await openRangeDetails(page)).getByRole('button', { name: '구간 삭제' }).click()
  await expect(page.getByText('변경 후 미제출')).toBeVisible()
  await expect(page.getByText('가능한 시간을 제출했습니다.', { exact: true })).toBeHidden()
  await expect(page.locator('.availability-calendar__mine')).toHaveCount(0)
  await page.getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByRole('heading', { name: '가능한 시간 없음으로 제출하시겠습니까?' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByText('제출함')).toBeVisible()
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: '/private/tmp/game-resume/t08-web-final-desktop.png' })
  await page.setViewportSize({ width: 360, height: 844 })
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: '/private/tmp/game-resume/t08-web-final-360.png' })
})

async function seedAvailabilityEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly roundId: string; readonly startInput: string; readonly firstEndInput: string; readonly updatedEndInput: string; readonly startLabel: string; readonly updatedEndLabel: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const week = nextKoreanWeek()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990008, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['시간 입력 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990008, $2, 1, 1, 60, 'week', $3, $4, 'closed', 'availability', $5)`, [eventId, hostMemberId, week.startsAt, week.endsAt, roundId])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, now() + interval \'1 day\')', [roundId, eventId])
  } finally { await client.end() }
  return { eventId, roundId, ...week }
}

function nextKoreanWeek(): { readonly startsAt: string; readonly endsAt: string; readonly startInput: string; readonly firstEndInput: string; readonly updatedEndInput: string; readonly startLabel: string; readonly updatedEndLabel: string } {
  const inKorea = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }))
  inKorea.setDate(inKorea.getDate() + ((8 - inKorea.getDay()) % 7 || 7))
  const date = `${inKorea.getFullYear()}-${String(inKorea.getMonth() + 1).padStart(2, '0')}-${String(inKorea.getDate()).padStart(2, '0')}`
  const next = new Date(inKorea); next.setDate(next.getDate() + 1)
  const nextDate = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
  const endWeek = new Date(inKorea); endWeek.setDate(endWeek.getDate() + 7)
  const endWeekDate = `${endWeek.getFullYear()}-${String(endWeek.getMonth() + 1).padStart(2, '0')}-${String(endWeek.getDate()).padStart(2, '0')}`
  return { startsAt: `${date}T00:00:00.000+09:00`, endsAt: `${endWeekDate}T00:00:00.000+09:00`, startInput: `${date}T23:30`, firstEndInput: `${nextDate}T00:00`, updatedEndInput: `${nextDate}T00:30`, startLabel: `${date} 23:30`, updatedEndLabel: `${nextDate} 00:30` }
}
