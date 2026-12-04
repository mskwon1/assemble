import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('an initial empty response requires confirmation and is recorded as a submission', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '빈 응답 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)

  await expect(page.getByRole('button', { name: '제출하기' })).toBeEnabled()
  await page.getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByRole('heading', { name: '가능한 시간 없음으로 제출하시겠습니까?' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '제출하기' }).click()
  await expect(page.getByText('제출함')).toBeVisible()
  await expect(submittedAt(event.roundId)).resolves.not.toBeNull()
})

test('cancellation has a confirmation boundary before the destructive request', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '취소 확인 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host member is required.')
  const event = await seedAvailabilityEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)

  await page.getByText('방장 관리', { exact: true }).click()
  await page.getByRole('button', { name: '모집 취소' }).click()
  await expect(page.getByRole('heading', { name: '모집을 취소하시겠습니까?' })).toBeVisible()
  await expect(eventPhase(event.eventId)).resolves.toBe('availability')
  await page.getByRole('dialog').getByRole('button', { name: '모집 취소' }).click()
  await expect.poll(() => eventPhase(event.eventId)).toBe('cancelled')
})

async function seedAvailabilityEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly roundId: string }> {
  const eventId = randomUUID(); const roundId = randomUUID(); const participationId = randomUUID(); const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990108, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', ['복원력 테스트 게임'])
    await client.query(`INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase,current_round_id)
      VALUES ($1,990108,$2,1,1,60,'week',now()+interval '1 day',now()+interval '8 days','closed','availability',$3)`, [eventId, hostMemberId, roundId])
    await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,now()+interval '1 day')", [roundId, eventId])
  } finally { await client.end() }
  return { eventId, roundId }
}

async function submittedAt(roundId: string): Promise<string | null> { const client = new Client({ connectionString }); await client.connect(); try { return (await client.query<{ readonly submittedAt: Date | null }>('SELECT submitted_at AS "submittedAt" FROM availability_responses WHERE round_id=$1', [roundId])).rows[0]?.submittedAt?.toISOString() ?? null } finally { await client.end() } }
async function eventPhase(eventId: string): Promise<string | undefined> { const client = new Client({ connectionString }); await client.connect(); try { return (await client.query<{ readonly phase: string }>('SELECT phase FROM events WHERE id=$1', [eventId])).rows[0]?.phase } finally { await client.end() } }
