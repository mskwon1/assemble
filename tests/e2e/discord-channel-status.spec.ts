import { randomUUID } from 'node:crypto'
import { expect, test, type TestInfo } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(async () => {
  await resetBrowserDatabase()
  await resetChannelStatus()
})

test('administrator can review the disabled channel response-status scope without a configured channel', async ({ page }, testInfo: TestInfo) => {
  const admin = await seedReadyBrowserMember({ displayName: '채널 현황 관리자', role: 'admin' })
  const client = new Client({ connectionString })
  await client.connect()
  try { await client.query('UPDATE guild_workspaces SET guild_id=NULL,channel_id=NULL WHERE id=1') } finally { await client.end() }
  await applySessionCookie({ cookie: admin.cookie, page })

  await page.goto('/admin/discord-channel-status')

  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  await expect(page.getByRole('heading', { name: 'Discord 채널 응답 현황' })).toBeVisible()
  await expect(page.getByText('가능한 날짜·시간은 표시하지 않습니다.')).toBeVisible()
  await expect(page.getByRole('button', { name: '게시 켜기' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '최신 상태 확인' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('channel-status-admin-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('channel-status-admin-mobile.png'), fullPage: true })
  await page.getByRole('link', { name: 'Discord 예약 이벤트 관리' }).click()
  await expect(page).toHaveURL(/\/admin\/discord-events$/)
})

test('returning to channel administration reads its current setting and message', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '채널 재방문 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enableChannelStatus()
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-channel-status')
  await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
  await seedUnknownBinding(admin.member.id)
  await page.getByRole('button', { name: '게시 끄기' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discord 채널 현황 게시 끄기' }).click()
  await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Discord 예약 이벤트 관리' }).click()
  await expect(page.getByRole('heading', { name: 'Discord 예약 이벤트' })).toBeVisible()
  await page.getByRole('link', { name: '채널 응답 현황 관리' }).click()
  await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '상태판 복구 게임' })).toBeVisible()
})

test('ordinary members are redirected away from channel response-status administration', async ({ page }) => {
  const member = await seedReadyBrowserMember({ displayName: '일반 회원', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })

  await page.goto('/admin/discord-channel-status')

  await expect(page).toHaveURL(/\/$/)
})

test('administrator can stop publication and recover from a stale setting revision', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '설정 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enableChannelStatus()
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-channel-status')
  await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()

  await incrementChannelStatusRevision()
  await page.getByRole('button', { name: '게시 끄기' }).click()
  await page.getByRole('dialog', { name: 'Discord 채널 현황 게시 끄기' }).getByRole('button', { name: 'Discord 채널 현황 게시 끄기' }).click()
  await expect(page.getByRole('alert')).toContainText('다른 관리자가 설정을 변경했습니다.')
  await page.getByRole('button', { name: '최신 상태 확인' }).click()
  await expect(page.getByRole('alert')).toBeHidden()

  await page.getByRole('button', { name: '게시 끄기' }).click()
  await page.getByRole('dialog', { name: 'Discord 채널 현황 게시 끄기' }).getByRole('button', { name: 'Discord 채널 현황 게시 끄기' }).click()
  await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()
  await expect(channelStatusEnabled()).resolves.toBe(false)
})

test('unknown creation requires acknowledgement before an administrator can request a replacement', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '복구 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enableChannelStatus()
  const bindingId = await seedUnknownBinding(admin.member.id)
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-channel-status')

  const recreate = page.getByRole('button', { name: '새 상태 메시지 게시' })
  await expect(recreate).toBeDisabled()
  await page.getByLabel('이전 요청 결과가 늦게 도착하면 상태 메시지가 중복될 수 있음을 확인했습니다.').check()
  await expect(recreate).toBeEnabled()
  await recreate.click()
  await expect(page.getByText('새 상태 메시지 게시를 요청했습니다.')).toBeVisible()
  await expect(recreate).toBeHidden()
  await expect(channelBindingState(bindingId)).resolves.toEqual({ errorCode: null, syncState: 'pending' })
})

test('channel status action RPC rejects anonymous and ordinary members', async ({ browser, page }) => {
  const admin = await seedReadyBrowserMember({ displayName: 'RPC 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enableChannelStatus()
  await seedUnknownBinding(admin.member.id)
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-channel-status')
  await page.getByLabel('이전 요청 결과가 늦게 도착하면 상태 메시지가 중복될 수 있음을 확인했습니다.').check()
  const captured = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/_serverFn/'))
  await page.getByRole('button', { name: '새 상태 메시지 게시' }).click()
  const request = await captured
  const headers = Object.fromEntries(Object.entries(request.headers()).filter(([name]) => name === 'accept' || name === 'content-type' || name === 'origin' || name === 'referer' || name.startsWith('x-')))
  const body = request.postData() ?? ''

  await resetBrowserDatabase()
  const anonymous = await browser.newContext()
  try {
    const response = await anonymous.request.fetch(request.url(), { data: body, headers, method: 'POST' })
    await expect(response.text()).resolves.toContain('로그인이 필요합니다.')
  } finally {
    await anonymous.close()
  }

  const member = await seedReadyBrowserMember({ displayName: 'RPC 일반 회원', role: 'member' })
  const ordinary = await browser.newContext()
  try {
    const ordinaryPage = await ordinary.newPage()
    await applySessionCookie({ cookie: member.cookie, page: ordinaryPage })
    const response = await ordinary.request.fetch(request.url(), { data: body, headers, method: 'POST' })
    await expect(response.text()).resolves.toContain('관리자만 Discord 채널 현황을 관리할 수 있습니다.')
  } finally {
    await ordinary.close()
  }
})

async function withClient<T>(operation: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return await operation(client) } finally { await client.end() }
}

async function resetChannelStatus(): Promise<void> {
  await withClient((client) => client.query('TRUNCATE discord_channel_status_bindings, discord_channel_status_settings CASCADE').then(() => undefined))
}

async function enableChannelStatus(): Promise<void> {
  await withClient((client) => client.query(`INSERT INTO discord_channel_status_settings (id,enabled,revision,guild_id,channel_id,public_origin,enabled_at)
    VALUES (1,true,1,'browser-test-guild','browser-test-channel','https://game-schedule.example',now())`))
}

async function incrementChannelStatusRevision(): Promise<void> {
  await withClient((client) => client.query('UPDATE discord_channel_status_settings SET revision=revision+1 WHERE id=1').then(() => undefined))
}

async function channelStatusEnabled(): Promise<boolean> {
  return withClient(async (client) => (await client.query<{ readonly enabled: boolean }>('SELECT enabled FROM discord_channel_status_settings WHERE id=1')).rows[0]!.enabled)
}

async function seedUnknownBinding(memberId: string): Promise<string> {
  const eventId = randomUUID()
  const bindingId = randomUUID()
  await withClient(async (client) => {
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (932100,'상태판 복구 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase) VALUES ($1,932100,$2,1,1,60,'week','2099-01-05T00:00:00Z','2099-01-12T00:00:00Z','closed','availability')", [eventId, memberId])
    await client.query("INSERT INTO discord_channel_status_bindings (id,event_id,guild_id,channel_id,public_origin,settings_revision,sync_state,error_code,create_nonce,create_started_at,create_unknown_at) VALUES ($1,$2,'browser-test-guild','browser-test-channel','https://game-schedule.example',1,'needs_attention','create_outcome_unknown','fixture-nonce',now(),now())", [bindingId, eventId])
  })
  return bindingId
}

async function channelBindingState(bindingId: string): Promise<{ readonly errorCode: string | null; readonly syncState: string }> {
  return withClient(async (client) => (await client.query<{ readonly errorCode: string | null; readonly syncState: string }>('SELECT error_code AS "errorCode",sync_state AS "syncState" FROM discord_channel_status_bindings WHERE id=$1', [bindingId])).rows[0]!)
}
