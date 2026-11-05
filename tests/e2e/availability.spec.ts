import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'

const connectionString = 'postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('a participant edits, saves, submits, and removes the same Korean-time draft', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '시간 입력 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })

  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
  await expect(page.getByLabel('시작 (한국 시간)')).toBeVisible()
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeDisabled()
  await expect(page.getByTestId('availability-calendar')).toBeVisible()
  await page.getByLabel('시작 (한국 시간)').fill('2026-11-06T21:30')
  await page.getByLabel('종료 (한국 시간)').fill('2026-11-07T00:30')
  await page.getByRole('button', { name: '직접 시간 추가' }).click()
  await expect(page.getByLabel('입력한 가능 시간')).toContainText('2026-11-06 21:30')
  await page.getByRole('button', { name: '수정' }).click()
  await page.getByLabel('종료 (한국 시간)').fill('2026-11-07T01:00')
  await page.getByRole('button', { name: '시간 수정' }).click()
  await page.getByRole('button', { name: '초안 저장' }).click()
  await expect(page.getByLabel('입력한 가능 시간')).toContainText('2026-11-07 01:00')
  await page.getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByText('제출함')).toBeVisible()
  await page.getByRole('button', { name: '삭제' }).click()
  await expect(page.getByLabel('입력한 가능 시간')).toBeEmpty()
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: '/private/tmp/game-resume/t08-web-final-desktop.png' })
  await page.setViewportSize({ width: 360, height: 844 })
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ caret: 'initial', fullPage: true, path: '/private/tmp/game-resume/t08-web-final-360.png' })
})

async function seedAvailabilityEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly roundId: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990008, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name = EXCLUDED.name', ['시간 입력 테스트 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990008, $2, 1, 1, 60, 'week', now() + interval '1 day', now() + interval '8 days', 'closed', 'availability', $3)`, [eventId, hostMemberId, roundId])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, now() + interval \'1 day\')', [roundId, eventId])
  } finally { await client.end() }
  return { eventId, roundId }
}
