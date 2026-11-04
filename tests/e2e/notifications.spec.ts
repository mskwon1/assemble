import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember } from './identity-fixtures'

const connectionString = 'postgresql://game_schedule:game_schedule_test@127.0.0.1:55433/game_schedule_test'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('settings shows only the signed-in member’s safe recent notification failure without changing Discord readiness', async ({ page }) => {
  const own = await seedBrowserMember({ displayName: '알림 실패 본인', role: 'member' })
  await seedOtherMember()
  await seedRecentFailures()
  await applySessionCookie({ cookie: own.cookie, page })

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings')

  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByText('수신 준비 완료')).toBeVisible()
  await expect(page.getByRole('heading', { name: '최근 Discord 알림 실패' })).toBeVisible()
  await expect(page.getByText('Discord에서 이 앱의 DM을 받을 수 없어요. 개인정보와 서버 DM 설정을 확인해 주세요.')).toBeVisible()
  await expect(page.getByText(/발생 시각: 2026\. 11\. 5\./)).toBeVisible()
  await expect(page.getByText('다른 회원 전용 비밀 내용')).toHaveCount(0)
  await expect(page.getByText('내 알림 원문 비밀 내용')).toHaveCount(0)
  await expect(page.getByText('discord-subject-private')).toHaveCount(0)
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
})

test('anonymous settings request cannot read a member notification failure', async ({ page }) => {
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fsettings$/)
  await expect(page.getByRole('heading', { name: '최근 Discord 알림 실패' })).toHaveCount(0)
})

async function seedRecentFailures(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const members = await client.query<{ readonly displayName: string; readonly id: string }>('SELECT id, display_name AS "displayName" FROM members WHERE display_name = ANY($1::text[])', [['알림 실패 본인', '알림 실패 다른 회원']])
    const memberId = new Map(members.rows.map((member) => [member.displayName, member.id]))
    const ownId = memberId.get('알림 실패 본인')
    const otherId = memberId.get('알림 실패 다른 회원')
    if (!ownId || !otherId) throw new Error('Browser notification fixtures were not seeded.')

    await client.query('INSERT INTO discord_delivery_preferences (member_id, generation, consent_at, confirmed_at) VALUES ($1, 1, now(), now()), ($2, 1, now(), now())', [ownId, otherId])
    await client.query(`INSERT INTO notification_outbox (kind, payload_version, payload, semantic_key, recipient_key, resolved_recipient_member_id, resolved_delivery_generation, scheduled_at, next_attempt_at, expires_at, state, failure_code, last_attempted_at)
      VALUES
        ('test-notification', 1, '{"content":"내 알림 원문 비밀 내용","discordSubject":"discord-subject-private"}', 'own-recent-failure', 'member:own', $1, 1, '2026-11-05T00:00:00.000Z', '2026-11-05T00:00:00.000Z', '2026-11-06T00:00:00.000Z', 'failed_terminal', 'dm-blocked', '2026-11-05T01:02:03.000Z'),
        ('test-notification', 1, '{"content":"다른 회원 전용 비밀 내용"}', 'other-newer-failure', 'member:other', $2, 1, '2026-11-05T00:00:00.000Z', '2026-11-05T00:00:00.000Z', '2026-11-06T00:00:00.000Z', 'failed_terminal', 'unauthorized', '2026-11-05T02:03:04.000Z')`, [ownId, otherId])
  } finally {
    await client.end()
  }
}

async function seedOtherMember(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const userId = randomUUID()
    await client.query('INSERT INTO "user" (id, name, email) VALUES ($1, $2, $3)', [userId, '알림 실패 다른 회원', `${userId}@discord.placeholder.invalid`])
    await client.query('INSERT INTO members (auth_user_id, discord_subject, display_name, status, role) VALUES ($1, $2, $3, $4, $5)', [userId, 'other-discord-subject', '알림 실패 다른 회원', 'active', 'member'])
  } finally {
    await client.end()
  }
}
