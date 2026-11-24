import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('built Nitro serves an authenticated SSR page, client navigation, and a persisted server mutation', async ({ baseURL, page }) => {
  const seeded = await seedBrowserMember({ displayName: 'Nitro 검증 친구', role: 'member' })
  if (!seeded.member.id) throw new Error('Production canary requires an active member.')
  if (typeof baseURL !== 'string') throw new Error('Production canary requires a configured browser base URL.')
  await applySessionCookie({ cookie: seeded.cookie, origin: baseURL, page })

  let documentNavigations = 0
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.resourceType() === 'document') documentNavigations += 1
  })

  const response = await page.goto('/')
  expect(response).not.toBeNull()
  expect(await response!.text()).toMatch(/<h1\b[^>]*>게임 약속<\/h1>/)
  await expect(page.getByRole('heading', { name: '게임 약속' })).toBeVisible()
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  expect(documentNavigations).toBe(1)

  await page.getByRole('navigation', { name: '주요 탐색' }).getByRole('link', { name: '게임', exact: true }).click()
  await expect(page.getByRole('region', { name: '친구들의 관심 게임' })).toBeVisible()
  expect(documentNavigations).toBe(1)

  await page.getByRole('link', { name: '내 설정' }).click()
  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('heading', { name: '내 설정' })).toBeVisible()
  expect(documentNavigations).toBe(1)

  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  await expect(page.getByText('Discord 알림 수신에 동의했습니다. 이제 테스트 DM을 보낼 수 있어요.')).toBeVisible()

  const client = new Client({ connectionString: testDatabaseUrl })
  await client.connect()
  try {
    const stored = await client.query<{ readonly consented: boolean }>('SELECT consent_at IS NOT NULL AS consented FROM discord_delivery_preferences WHERE member_id=$1', [seeded.member.id])
    expect(stored.rows).toEqual([{ consented: true }])
  } finally {
    await client.end()
  }
})
