import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember, seedBrowserSession, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('member can save Discord DM consent and receives a clear missing-bot result', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '수신 설정 친구', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })

  await page.goto('/settings')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByRole('heading', { name: '내 설정' })).toBeVisible()
  await expect(page.getByText('Discord 로그인 연결됨')).toBeVisible()
  await expect(page.getByText('꺼짐')).toBeVisible()
  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  await expect(page.getByText('켜짐')).toBeVisible()
  await expect(page.getByRole('button', { name: '테스트 DM 보내기' })).toBeVisible()

  await page.getByRole('button', { name: '테스트 DM 보내기' }).click()
  await expect(page.getByRole('alert')).toHaveText('Discord 봇 설정이 아직 완료되지 않았습니다. 운영자에게 알려 주십시오.')
})

test('home shows the DM settings nudge until consent and again after withdrawal', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '알림 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/')
  const nudge = page.getByRole('link', { name: 'DM 수신 설정' })
  await expect(nudge).toBeVisible()
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  if (process.env.CAPTURE_HOME_DM) await page.screenshot({ path: '.artifacts/home-dm-nudge.png' })
  await nudge.click()
  await expect(page).toHaveURL('/settings#discord-delivery-title')
  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  await expect(page.getByRole('button', { name: '테스트 DM 보내기' })).toBeVisible()
  await page.getByRole('link', { name: '어셈블 홈' }).click()
  await expect(nudge).toHaveCount(0)
  await page.goto('/settings')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('button', { name: '수신 동의 철회' }).click()
  await expect(page.getByRole('button', { name: 'DM 수신에 동의' })).toBeVisible()
  await page.getByRole('link', { name: '어셈블 홈' }).click()
  await expect(nudge).toBeVisible()
  await page.getByRole('navigation', { name: '주요 탐색' }).getByRole('link', { name: '모집', exact: true }).click()
  await expect(page).toHaveURL('/parties')
  await expect(nudge).toHaveCount(0)
})

test('shared signup guides consent and test confirmation for the intended server', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '신규 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/settings?welcome=2')
  await expect(page).toHaveURL('/')
  await page.goto('/settings?welcome=1')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByRole('heading', { name: 'DM 수신 확인' })).toBeVisible()
  if (process.env.CAPTURE_SHARED_JOIN) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: '.artifacts/shared-join-dm.png' })
  }
  await expect(page.getByRole('link', { name: '나중에 하고 홈으로' })).toHaveAttribute('href', '/')
  await expect(page.getByRole('button', { name: '테스트 DM 보내기' })).toHaveCount(0)
  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  await expect(page.getByRole('button', { name: '테스트 DM 보내기' })).toBeVisible()
  const token = 'b'.repeat(43)
  await seedChallenge(member.member.id!, token)
  await page.goto('/notifications/confirm?token=' + token)
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('button', { name: '수신 확인 완료' }).click()
  await expect(page).toHaveURL('/settings')
  await page.goto('/settings?welcome=1')
  await expect(page.getByRole('link', { name: '홈으로', exact: true })).toBeVisible()
  await expect(page.getByText('이 서버의 테스트 DM 수신을 이미 확인했습니다.')).toBeVisible()
})

test('returning from the guide shows consent revoked in another tab', async ({ page, context }) => {
  const member = await seedReadyBrowserMember({ displayName: '알림 설정 친구', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/settings')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByText('켜짐', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '이용 가이드' }).click()
  await expect(page).toHaveURL('/guide')

  const editor = await context.newPage()
  await editor.goto('/settings')
  await expect(editor.locator('[data-app-ready="true"]')).toBeAttached()
  await editor.getByRole('button', { name: '수신 동의 철회' }).click()
  await expect(editor.getByText('꺼짐', { exact: true })).toBeVisible()

  await openAccountMenu(page)
  await page.getByRole('link', { name: '내 설정', exact: true }).click()
  await expect(page.getByText('꺼짐', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'DM 수신에 동의' })).toBeVisible()
})

test('confirmation page only presents an explicit POST action', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '확인 친구', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  const token = 'a'.repeat(43)
  const memberId = await memberIdFor('확인 친구')
  await seedChallenge(memberId, token)
  const posts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.url())
  })

  await page.goto(`/notifications/confirm?token=${token}`)
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(page.getByRole('heading', { name: '테스트 DM을 받으셨습니까?' })).toBeVisible()
  await expect(page.getByRole('button', { name: '수신 확인 완료' })).toBeEnabled()
  expect(posts).toEqual([])
  await expect(readChallengeState(memberId)).resolves.toEqual({ confirmedAt: null, consumedAt: null })
})

test('Discord preference mutation rejects anonymous and inactive replayed sessions', async ({ browser, page }) => {
  const active = await seedBrowserMember({ displayName: '요청용 활성 회원', role: 'member' })
  await applySessionCookie({ cookie: active.cookie, page })
  await page.goto('/settings')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const captured = page.waitForRequest((request) => request.method() === 'POST' && !request.url().includes('/api/auth/'))
  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  const request = await captured
  const headers = Object.fromEntries(Object.entries(request.headers()).filter(([name]) => name === 'accept' || name === 'content-type' || name === 'origin' || name === 'referer' || name.startsWith('x-')))
  const body = request.postData() ?? ''

  await resetBrowserDatabase()
  const anonymous = await browser.newContext()
  try {
    const response = await anonymous.request.fetch(request.url(), { data: body, headers, method: 'POST' })
    expect(await response.text()).toContain('An active member session is required.')
  } finally {
    await anonymous.close()
  }

  const inactive = await seedBrowserSession({ displayName: '비활성 수신 회원', role: 'member', state: 'inactive' })
  const inactiveContext = await browser.newContext()
  try {
    const inactivePage = await inactiveContext.newPage()
    await applySessionCookie({ cookie: inactive.cookie, page: inactivePage })
    const response = await inactiveContext.request.fetch(request.url(), { data: body, headers, method: 'POST' })
    expect(await response.text()).toContain('An active member session is required.')
  } finally {
    await inactiveContext.close()
  }
})

async function memberIdFor(displayName: string): Promise<string> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return (await client.query<{ readonly id: string }>('SELECT id FROM members WHERE display_name = $1', [displayName])).rows[0]!.id
  } finally {
    await client.end()
  }
}

async function seedChallenge(memberId: string, token: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO discord_delivery_preferences (member_id, generation, consent_at) VALUES ($1, 1, now()) ON CONFLICT (member_id) DO NOTHING', [memberId])
    await client.query("INSERT INTO discord_delivery_challenges (member_id, generation, token_hash, expires_at) SELECT member_id, generation, $2, now() + interval '30 minutes' FROM discord_delivery_preferences WHERE member_id=$1", [memberId, createHash('sha256').update(token).digest('hex')])
  } finally {
    await client.end()
  }
}

async function readChallengeState(memberId: string): Promise<{ readonly confirmedAt: Date | null; readonly consumedAt: Date | null }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly confirmedAt: Date | null; readonly consumedAt: Date | null }>('SELECT p.confirmed_at AS "confirmedAt", c.consumed_at AS "consumedAt" FROM discord_delivery_preferences p JOIN discord_delivery_challenges c ON c.member_id = p.member_id WHERE p.member_id = $1', [memberId])
    return result.rows[0]!
  } finally {
    await client.end()
  }
}
