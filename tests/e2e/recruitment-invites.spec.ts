import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('a host sends one recruitment invitation and sees its delivery status', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '초대하는 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '초대받는 친구', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Active members are required.')
  const eventId = await seedRecruitmentEvent(host.member.id)
  const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${eventId}`)
    await expect(page.getByRole('heading', { name: '친구 초대' })).toBeVisible()
    await page.getByRole('button', { name: '친구 초대하기' }).click()
    const dialog = page.getByRole('dialog', { name: '친구에게 모집 초대 보내기' })
    await expect(dialog.getByLabel('초대할 친구')).toHaveValue(target.member.id)
    await dialog.getByRole('button', { name: 'Discord DM 보내기' }).click()
    await expect(page.getByText('초대받는 친구', { exact: true })).toBeVisible()
    await expect(page.getByText('발송 대기', { exact: true })).toBeVisible()
    await expect(invitationCount(eventId, target.member.id)).resolves.toBe(1)
    await expect(page.getByRole('button', { name: '친구 초대하기' })).toHaveCount(0)
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  } finally {
    await context.close()
  }
})

test('a participant cannot see the host invitation controls', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '초대 권한 방장', role: 'member' })
  const participant = await seedAdditionalReadyBrowserMember({ displayName: '일반 참가자', role: 'member' })
  const candidate = await seedAdditionalReadyBrowserMember({ displayName: '초대 후보', role: 'member' })
  if (!host.member.id || !participant.member.id || !candidate.member.id) throw new Error('Active members are required.')
  const eventId = await seedRecruitmentEvent(host.member.id, participant.member.id)
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: participant.cookie, page })
    await page.goto(`/parties/${eventId}`)
    await expect(page.getByRole('heading', { name: '친구 초대' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '친구 초대하기' })).toHaveCount(0)
    await expect(invitationCount(eventId, candidate.member.id)).resolves.toBe(0)
  } finally {
    await context.close()
  }
})

async function seedRecruitmentEvent(hostMemberId: string, participantMemberId?: string): Promise<string> {
  const client = new Client({ connectionString })
  const eventId = randomUUID()
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (990190,'모집 초대 브라우저 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase) VALUES ($1,990190,$2,1,4,60,'week','2099-11-01T15:00:00.000Z','2099-11-08T15:00:00.000Z','open','uncoordinated')", [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, hostMemberId])
    if (participantMemberId) await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, participantMemberId])
  } finally {
    await client.end()
  }
  return eventId
}

async function invitationCount(eventId: string, targetMemberId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='recruitment-invitation.v1' AND semantic_key='event:' || $1::text AND recipient_key='member:' || $2::text", [eventId, targetMemberId])
    return Number(result.rows[0]?.count ?? 0)
  } finally {
    await client.end()
  }
}
