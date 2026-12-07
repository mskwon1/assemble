import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('completed cleanups are distinguished from pending, blocked and failed work', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '정리 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enablePublication(admin.member.id)
  const eventId = await seedPublishedFinalEvent(admin.member.id)
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await applySessionCookie({ cookie: admin.cookie, page })
    for (const observed of ['cancelled', 'completed', 'deleted']) {
      await client.query(`UPDATE discord_event_bindings SET desired_state='absent',sync_state='succeeded',observed_state=$2,
        provider_event_id=CASE WHEN $2='deleted' THEN NULL ELSE provider_event_id END WHERE event_id=$1`, [eventId, observed])
      await page.goto('/admin/discord-events')
      await expect(page.getByText('정리 완료', { exact: true })).toBeVisible()
      await expect(page.getByText('예약 이벤트 정리가 끝났습니다.')).toBeVisible()
      await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '상태 확인 요청' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: '최신 상태 확인' })).toBeVisible()
    }
    await client.query(`INSERT INTO discord_event_sync_jobs(binding_id,revision,operation,operation_key,remote_target_id)
      SELECT id,desired_revision,'cleanup','cleanup:other','other' FROM discord_event_bindings WHERE event_id=$1`, [eventId])
    const refresh = page.getByRole('button', { name: '최신 상태 확인' })
    await refresh.click()
    await expect(page.getByText('정리 중', { exact: true })).toBeVisible()
    await expect(page.getByText('이전 예약 이벤트를 정리하는 중입니다.')).toBeVisible()
    await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
    await client.query("UPDATE discord_event_sync_jobs SET state='blocked' WHERE binding_id=(SELECT id FROM discord_event_bindings WHERE event_id=$1)", [eventId])
    await refresh.click()
    await expect(page.getByText('관리자 확인 필요', { exact: true })).toBeVisible()
    await client.query("UPDATE discord_event_sync_jobs SET state='obsolete' WHERE binding_id=(SELECT id FROM discord_event_bindings WHERE event_id=$1)", [eventId])
    await client.query("UPDATE discord_event_bindings SET sync_state='failed' WHERE event_id=$1", [eventId])
    await refresh.click()
    await expect(page.getByText('실패', { exact: true })).toBeVisible()
  } finally {
    await client.end()
  }
})

test('expired publication rate limits disappear on load and while the console is open', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '요청 제한 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enablePublication(admin.member.id)
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("UPDATE discord_event_publication_settings SET rate_limited_until=now()-interval '2 hours' WHERE id=1")
    await applySessionCookie({ cookie: admin.cookie, page })
    await page.goto('/admin/discord-events')
    await expect(page.getByRole('heading', { name: '게시 설정' })).toBeVisible()
    const notice = page.getByText('Discord 요청 제한이', { exact: false })
    await expect(notice).toHaveCount(0)
    await page.clock.install()
    await client.query("UPDATE discord_event_publication_settings SET rate_limited_until=now()+interval '10 minutes' WHERE id=1")
    await page.getByRole('button', { name: '최신 상태 확인' }).click()
    await expect(notice).toBeVisible()
    await page.clock.fastForward('11:00')
    await expect(notice).toHaveCount(0)
  } finally {
    await client.end()
  }
})

test('administrator acknowledges the server-wide event visibility before enabling future publication', async ({ page }) => {
  const clientErrors: string[] = []
  page.on('pageerror', (error) => clientErrors.push(error.message))
  const admin = await seedReadyBrowserMember({ displayName: '이벤트 관리자', role: 'admin' })
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  await expect(page.getByRole('heading', { name: 'Discord 예약 이벤트' })).toBeVisible()
  await expect(page.getByText(/확정 참가자 전원의 Discord 멘션/)).toBeVisible()
  await capture(page, 'd04-admin-config-desktop.png')
  await expect(page.getByRole('button', { name: '게시 켜기' })).toBeDisabled()
  await page.getByLabel('서버 전체 공개 범위를 확인했습니다.').check()
  await expect(page.getByRole('button', { name: '게시 켜기' })).toBeEnabled()
  await page.getByRole('button', { name: '게시 켜기' }).click()
  await expect(page.getByText('Discord 예약 이벤트 게시를 켰습니다.')).toBeVisible()
  await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
  await expect(page.getByText(/확정 참가자 전원의 Discord 멘션/)).toBeVisible()
  await expect(publicationSettings()).resolves.toMatchObject({ enabled: true, guildId: 'browser-test-guild', publicOrigin: 'https://assemble.example' })
  await openAccountMenu(page)
  await page.getByRole('link', { name: '내 설정' }).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByRole('heading', { name: '내 설정', exact: true })).toBeVisible()
  await openAccountMenu(page)
  await page.getByRole('link', { name: 'Discord 이벤트' }).click()
  await expect(page).toHaveURL(/\/admin\/discord-events$/)
  await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
  expect(clientErrors).toEqual([])
})

test('returning to event administration reads the current guild and its new event jobs', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '두 서버 이벤트 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  const db = new Client({ connectionString })
  await db.connect()
  const second = (await db.query<{ id: number }>(
    "INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ('600000000000000161','600000000000000162','다른 게시 서버') RETURNING id")).rows[0]!.id
  try {
    await db.query(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role)
      SELECT $2,auth_user_id,discord_subject,display_name,'active','admin' FROM members WHERE id=$1`, [admin.member.id, second])
    await applySessionCookie({ cookie: admin.cookie, page })
    await page.goto('/admin/discord-events')
    await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()
    await page.getByLabel('서버 전체 공개 범위를 확인했습니다.').check()
    await page.getByRole('button', { name: '게시 켜기' }).click()
    await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: '채널 응답 현황 관리' }).click()
    await expect(page.getByRole('heading', { name: 'Discord 채널 응답 현황' })).toBeVisible()
    await seedPublishedFinalEvent(admin.member.id)
    await page.getByRole('link', { name: 'Discord 예약 이벤트 관리' }).click()
    await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Discord 이벤트 E2E 게임' })).toBeVisible()

    await openAccountMenu(page)
    await page.getByLabel('현재 Discord 서버').selectOption(String(second))
    await expect(page.locator('.app-shell')).toHaveAttribute('data-workspace-id', String(second))
    await expect(page.getByLabel('현재 Discord 서버')).toHaveValue(String(second))
    await openAccountMenu(page)
    await page.getByRole('link', { name: 'Discord 이벤트', exact: true }).click()
    await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()
    await expect(page.getByText('아직 Discord 예약 이벤트 작업이 없습니다.')).toBeVisible()
    await page.getByRole('link', { name: '채널 응답 현황 관리' }).click()
    await expect(page.getByText('600000000000000162', { exact: true })).toBeVisible()
    await expect(page.getByText('게시 꺼짐', { exact: true })).toBeVisible()

    await openAccountMenu(page)
    await page.getByLabel('현재 Discord 서버').selectOption('1')
    await expect(page.locator('.app-shell')).toHaveAttribute('data-workspace-id', '1')
    await expect(page.getByLabel('현재 Discord 서버')).toHaveValue('1')
    await openAccountMenu(page)
    await page.getByRole('link', { name: 'Discord 이벤트', exact: true }).click()
    await expect(page.getByText('게시 켜짐', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Discord 이벤트 E2E 게임' })).toBeVisible()
  } finally {
    await db.query('DELETE FROM discord_event_publication_settings WHERE id=$1', [second])
    await db.query('DELETE FROM discord_channel_status_settings WHERE id=$1', [second])
    await db.query('DELETE FROM members WHERE workspace_id=$1', [second])
    await db.query('DELETE FROM guild_workspaces WHERE id=$1', [second])
    await db.end()
  }
})

test('a stale administrator setting preserves the exposure acknowledgement and explains how to recover', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '오래된 이벤트 관리자', role: 'admin' })
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  const acknowledgement = page.getByLabel('서버 전체 공개 범위를 확인했습니다.')
  await acknowledgement.check()
  await incrementSettingsRevision()
  await page.getByRole('button', { name: '게시 켜기' }).click()
  await expect(page.getByRole('alert')).toContainText('다른 관리자가 설정을 변경했습니다.')
  await expect(acknowledgement).toBeChecked()
  await page.getByRole('button', { name: '최신 상태 확인' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
})

test('a failed settings refresh preserves the acknowledgement and can be retried', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '재시도 관리자', role: 'admin' })
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  const acknowledgement = page.getByLabel('서버 전체 공개 범위를 확인했습니다.')
  await acknowledgement.check()
  let failed = false
  const failRefresh = async (route: import('@playwright/test').Route) => {
    if (failed || route.request().method() !== 'GET' || !route.request().url().includes('/_serverFn/')) return route.continue()
    failed = true
    await route.abort('failed')
    await page.unroute('**/*', failRefresh)
  }
  await page.route('**/*', failRefresh)
  await page.getByRole('button', { name: '최신 상태 확인' }).click()
  await expect(page.getByRole('alert')).toContainText('Discord 예약 이벤트 상태를 불러오지 못했습니다.')
  await expect(acknowledgement).toBeChecked()
  await page.getByRole('button', { name: '최신 상태 확인' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
})

test('destructive and adoption dialogs keep keyboard focus recoverable', async ({ page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '복구 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enablePublication(admin.member.id)
  const eventId = await seedPublishedFinalEvent(admin.member.id)
  await markBindingNeedsAttention(eventId)
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  await capture(page, 'd04-admin-attention-desktop.png')
  const adoption = page.getByRole('button', { name: '기존 이벤트 연결' })
  await adoption.focus()
  await adoption.click()
  await expect(page.getByLabel('Discord 이벤트 주소')).toBeFocused()
  await page.getByRole('button', { name: '취소' }).click()
  await expect(adoption).toBeFocused()
  const disable = page.getByRole('button', { name: '게시 끄기' })
  await disable.focus()
  await disable.click()
  const dialog = page.getByRole('dialog', { name: 'Discord 이벤트 게시 끄기' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '돌아가기' }).click()
  await expect(disable).toBeFocused()
})

test('direct publication-action RPC rejects anonymous and ordinary members', async ({ browser, page }) => {
  const admin = await seedReadyBrowserMember({ displayName: 'RPC 관리자', role: 'admin' })
  if (!admin.member.id) throw new Error('Administrator is required.')
  await enablePublication(admin.member.id)
  await seedPublishedFinalEvent(admin.member.id)
  await applySessionCookie({ cookie: admin.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  const captured = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/_serverFn/'))
  await page.getByRole('button', { name: '상태 확인 요청' }).click()
  const request = await captured
  await expect(page.getByText('Discord 이벤트 요청을 보냈습니다.')).toBeVisible()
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

  const member = await seedBrowserMember({ displayName: 'RPC 일반 멤버', role: 'member' })
  const ordinary = await browser.newContext()
  try {
    const memberPage = await ordinary.newPage()
    await applySessionCookie({ cookie: member.cookie, page: memberPage })
    const response = await ordinary.request.fetch(request.url(), { data: body, headers, method: 'POST' })
    await expect(response.text()).resolves.toContain('관리자만 Discord 예약 이벤트 게시를 관리할 수 있습니다.')
  } finally {
    await ordinary.close()
  }
})

test('members can see a published event link, while only administrators can open the publication console', async ({ browser, page }) => {
  const admin = await seedReadyBrowserMember({ displayName: '콘솔 관리자', role: 'admin' })
  const member = await seedAdditionalReadyBrowserMember({ displayName: '일반 참가자', role: 'member' })
  if (!admin.member.id || !member.member.id) throw new Error('Active members are required.')
  await enablePublication(admin.member.id)
  const eventId = await seedPublishedFinalEvent(member.member.id)
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto(`/parties/${eventId}`)
  await expect(page.getByRole('heading', { name: 'Discord 예약 이벤트' })).toBeVisible()
  const link = page.getByRole('link', { name: 'Discord 이벤트 열기' })
  await expect(link).toHaveAttribute('href', /https:\/\/discord\.com\/events\/browser-test-guild\//)
  await page.goto('/admin/discord-events')
  await expect(page).toHaveURL(/\/$/)

  const memberMobile = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const memberPage = await memberMobile.newPage()
    await applySessionCookie({ cookie: member.cookie, page: memberPage })
    await memberPage.goto(`/parties/${eventId}`)
    await expect(memberPage.getByRole('heading', { name: 'Discord 예약 이벤트' })).toBeVisible()
    await capture(memberPage, 'd04-member-detail-published-360.png')
  } finally {
    await memberMobile.close()
  }

  const mobile = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const adminPage = await mobile.newPage()
    await applySessionCookie({ cookie: admin.cookie, page: adminPage })
    await adminPage.goto('/admin/discord-events')
    await expect(adminPage.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
    await expect(adminPage.getByText('게시·복구 작업')).toBeVisible()
    for (const width of [360, 390, 430]) {
      await adminPage.setViewportSize({ width, height: 844 })
      await expect(adminPage.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
      await capture(adminPage, `d04-admin-published-${width}.png`)
    }
    await adminPage.getByRole('button', { name: '상태 확인 요청' }).focus()
    await adminPage.keyboard.press('Enter')
    await expect(adminPage.getByText('Discord 이벤트 요청을 보냈습니다.')).toBeVisible()
  } finally {
    await mobile.close()
  }
})

test('anonymous requests cannot load an event publication or the administrator console', async ({ page }) => {
  await page.goto('/admin/discord-events')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fadmin%2Fdiscord-events$/)
  const member = await seedBrowserMember({ displayName: '권한 없음', role: 'member' })
  await applySessionCookie({ cookie: member.cookie, page })
  await page.goto('/admin/discord-events')
  await expect(page).toHaveURL(/\/$/)
})

async function capture(page: { screenshot(options: { readonly fullPage: boolean; readonly path: string }): Promise<Buffer> }, name: string): Promise<void> {
  await page.screenshot({ fullPage: true, path: `docs/notes/issue-36-discord-scheduled-events/findings/screenshots/${name}` })
}

async function enablePublication(memberId: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query(`INSERT INTO discord_event_publication_settings (id,enabled,revision,guild_id,public_origin,exposure_acknowledged_by_member_id,exposure_acknowledged_at,enabled_at)
      VALUES (1,true,1,'browser-test-guild','https://assemble.example',$1,now(),now())`, [memberId])
  } finally {
    await client.end()
  }
}

async function publicationSettings(): Promise<{ readonly enabled: boolean; readonly guildId: string; readonly publicOrigin: string }> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly enabled: boolean; readonly guildId: string; readonly publicOrigin: string }>('SELECT enabled,guild_id AS "guildId",public_origin AS "publicOrigin" FROM discord_event_publication_settings WHERE id=1')
    if (!result.rows[0]) throw new Error('Publication settings are missing.')
    return result.rows[0]
  } finally {
    await client.end()
  }
}

async function incrementSettingsRevision(): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('UPDATE discord_event_publication_settings SET revision=revision+1 WHERE id=1')
  } finally {
    await client.end()
  }
}

async function seedPublishedFinalEvent(hostMemberId: string): Promise<string> {
  const eventId = randomUUID()
  const proposalId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const bindingId = randomUUID()
  const startsAt = '2099-11-07T12:00:00.000Z'
  const endsAt = '2099-11-07T14:00:00.000Z'
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id,name,image_url) VALUES (993610,$1,NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', ['Discord 이벤트 E2E 게임'])
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase,current_round_id) VALUES ($1,993610,$2,1,2,120,'week','2099-11-03T00:00:00.000Z','2099-11-10T00:00:00.000Z','closed','final',$3)", [eventId, hostMemberId, roundId])
    await client.query("INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,'2099-11-06T12:00:00.000Z')", [roundId, eventId])
    await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status,resolved_at) VALUES ($1,$2,$3,$4,$5,$6,'2099-11-06T12:00:00.000Z','final',now())", [proposalId, eventId, roundId, participationId, startsAt, endsAt])
    await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [eventId, proposalId])
    await client.query("INSERT INTO discord_event_bindings (id,event_id,proposal_id,guild_id,settings_revision,marker,provider_event_id,desired_state,observed_state,sync_state,desired_payload) VALUES ($1,$2,$3,'browser-test-guild',1,$4,$5,'scheduled','scheduled','succeeded',$6)", [bindingId, eventId, proposalId, randomUUID(), 'published-event-id', JSON.stringify({ gameName: 'Discord 이벤트 E2E 게임', startsAt, endsAt })])
  } finally {
    await client.end()
  }
  return eventId
}

async function markBindingNeedsAttention(eventId: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("UPDATE discord_event_bindings SET sync_state='needs_attention',error_code='manual_review_required' WHERE event_id=$1", [eventId])
  } finally {
    await client.end()
  }
}
