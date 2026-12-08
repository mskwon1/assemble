import { openAccountMenu } from './shell-helpers'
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
  expect(await response!.text()).toMatch(/<h1\b[^>]*>어셈블<\/h1>/)
  await expect(page.getByRole('heading', { name: '어셈블' })).toBeVisible()
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  expect(documentNavigations).toBe(1)

  const navigation = page.getByRole('navigation', { name: '주요 탐색' })
  await navigation.getByRole('link', { name: '모집', exact: true }).click()
  await expect(page).toHaveURL('/parties')
  await expect(page.getByRole('heading', { name: '열린 모집', exact: true })).toBeVisible()
  expect(documentNavigations).toBe(1)

  await navigation.getByRole('link', { name: '게임', exact: true }).click()
  await expect(page.getByRole('combobox', { name: '게임 이름' })).toBeVisible()
  await expect(page.getByRole('region', { name: '친구들의 관심 게임' })).toHaveCount(0)
  expect(documentNavigations).toBe(1)

  await openAccountMenu(page)
  await page.getByRole('link', { name: '내 설정' }).click()
  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('heading', { name: '내 설정' })).toBeVisible()
  expect(documentNavigations).toBe(1)

  await page.getByRole('button', { name: 'DM 수신에 동의' }).click()
  await expect(page.getByText('이 서버의 DM 알림을 켰습니다.')).toBeVisible()

  const client = new Client({ connectionString: testDatabaseUrl })
  await client.connect()
  try {
    const stored = await client.query<{ readonly consented: boolean }>('SELECT consent_at IS NOT NULL AS consented FROM discord_delivery_preferences WHERE member_id=$1', [seeded.member.id])
    expect(stored.rows).toEqual([{ consented: true }])
  } finally {
    await client.end()
  }
})
