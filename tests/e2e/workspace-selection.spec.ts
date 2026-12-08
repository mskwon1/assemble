import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('starts each invitation with its own workspace and retries the correct tab after Discord cancellation', async ({ page, context }) => {
  const db = new Client({ connectionString:testDatabaseUrl })
  await db.connect()
  const hash = 'ab'.repeat(16)
  const icon = 'https://cdn.discordapp.com/icons/600000000000000198/' + hash + '.png?size=128'
  const second = (await db.query<{ id: number }>("INSERT INTO guild_workspaces(guild_id,channel_id,name,icon_hash) VALUES ('600000000000000198','600000000000000199','초대 B',$1) RETURNING id", [hash])).rows[0]!.id
  const invites: string[] = []
  try {
    for (const workspace of [1,second]) {
      const token = randomBytes(32).toString('base64url')
      invites.push(token)
      await db.query("INSERT INTO invitations(workspace_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')",[workspace,createHash('sha256').update(token).digest('hex')])
    }
    const b = await context.newPage()
    await b.route(icon, route => route.fulfill({ path: 'src/assets/brand/fox-favicon.png', contentType: 'image/png' }))
    await page.goto('/invite/' + invites[0])
    await b.goto('/invite/' + invites[1])
    const flows: string[] = []
    await expect(b).toHaveTitle('초대 B - 어셈블')
    const avatar = b.locator('.invite-server-heading img')
    await expect(avatar).toHaveAttribute('src', icon)
    await expect.poll(() => avatar.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await expect(page.locator('.invite-server-heading [role="img"]')).toBeVisible()
    await b.route(icon, route => route.abort())
    await b.reload()
    await expect(b.locator('.invite-server-heading [role="img"]')).toHaveText('초')
    expect((await db.query('SELECT count(*)::int AS n FROM enrollment_intents i JOIN invitations v ON v.id=i.invitation_id WHERE v.token_hash=ANY($1)', [invites.map(token => createHash('sha256').update(token).digest('hex'))])).rows[0]?.n).toBe(0)
    await context.route('https://discord.com/**', route => route.fulfill({contentType:'text/html',body:'<main>Discord fixture</main>'}))
    const states: string[] = []
    for (const [index,tab] of [page,b].entries()) {
      const [start] = await Promise.all([
        tab.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/sign-in/social' && response.request().method() === 'POST'),
        tab.getByRole('button',{name:'Discord로 로그인'}).click(),
      ])
      expect(start.status()).toBe(200)
      flows.push((await start.request().allHeaders())['x-assemble-enrollment-flow']!)
      expect(flows[index]).toMatch(/^[a-f0-9]{64}$/)
      await expect(tab).toHaveURL(/^https:\/\/discord\.com\//)
      const state = new URL(tab.url()).searchParams.get('state')!
      states.push(state)
      const result = await db.query(`SELECT v.workspace_id FROM verification state JOIN enrollment_intents i
        ON i.id::text=state.value::jsonb->'serverContext'->>'enrollmentIntentId'
        JOIN invitations v ON v.id=i.invitation_id WHERE state.value::jsonb->>'oauthState'=$1`,[state])
      expect(result.rows).toEqual([{workspace_id:index === 0 ? 1 : second}])
    }
    expect(flows[0]).not.toBe(flows[1])
    for (const [index,tab] of [page,b].entries()) {
      const response = tab.waitForResponse(result => result.url().includes('/api/auth/callback/discord?'))
      await tab.goto('/api/auth/callback/discord?error=access_denied&state=' + states[index])
      expect(await (await response).headerValue('location')).toContain('error=access_denied')
      const retry = new URL(tab.url())
      expect(retry.searchParams.getAll('error')).toEqual(['access_denied'])
      expect(retry.searchParams.get('flow')).toBe(flows[index])
    }
  } finally {
    const hashes = invites.map(token => createHash('sha256').update(token).digest('hex'))
    await db.query('DELETE FROM enrollment_intents WHERE invitation_id IN (SELECT id FROM invitations WHERE token_hash = ANY($1))',[hashes])
    await db.query('DELETE FROM invitations WHERE token_hash = ANY($1)',[hashes])
    await db.query('DELETE FROM guild_workspaces WHERE id=$1',[second])
    await db.end()
  }
})

test('keeps old-tab mutations in A and opens an A party link after switching to B', async ({ page, context }, testInfo) => {
  const client = new Client({ connectionString: testDatabaseUrl })
  const seeded = await seedBrowserMember({ displayName: '두 서버 회원', role: 'admin' })
  await client.connect()
  const guildId = '60000' + Date.now().toString()
  const second = (await client.query<{ id: number }>(
    "INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ($1,'600000000000000132','두 번째 테스트 서버') RETURNING id", [guildId])).rows[0]!.id
  try {
    await client.query(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role)
      SELECT $2,auth_user_id,discord_subject,display_name,'active','member' FROM members WHERE id=$1`, [seeded.member.id, second])
    await client.query(`INSERT INTO discord_delivery_preferences(member_id,generation,consent_at)
      SELECT id,1,now() FROM members WHERE workspace_id=$1`, [second])
    await client.query("INSERT INTO steam_games(app_id,name) VALUES(30119119,'서버 선택 테스트 게임') ON CONFLICT DO NOTHING")
    const party = (await client.query<{ id: string }>(`INSERT INTO events(workspace_id,game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes)
      VALUES(1,30119119,$1,'undecided',1,3,30) RETURNING id`, [seeded.member.id])).rows[0]!.id
    await client.query('INSERT INTO event_participations(event_id,member_id) VALUES($1,$2)', [party, seeded.member.id])
    await applySessionCookie({ page, cookie: seeded.cookie })
    await page.goto('/admin/invitations')
    await openAccountMenu(page)
    await expect(page.getByLabel('현재 Discord 서버')).toHaveValue('1')
    const picker = page.getByLabel('현재 Discord 서버')
    expect((await picker.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(picker).toBeEnabled()
    await picker.focus()
    await expect(picker).toBeFocused()
    if (process.env.CAPTURE_147) await page.locator('.account-panel').screenshot({ path: testInfo.outputPath('server-picker.png') })
    if (process.env.GNB_EVIDENCE) await page.locator('.account-panel').screenshot({ path: `${process.env.GNB_EVIDENCE}/gnb-server-menu.png` })
    await picker.press('Escape')
    await expect(picker).toBeHidden()
    const other = await context.newPage()
    await other.goto('/')
    await expect(other.getByRole('link', { name: 'DM 수신 설정' })).toBeVisible()
    await openAccountMenu(other)
    const failSwitch = (route: import('@playwright/test').Route) => route.request().method() === 'POST' ? route.abort() : route.continue()
    await other.route('**/*', failSwitch)
    await other.getByLabel('현재 Discord 서버').selectOption(String(second))
    await expect(other.getByRole('alert')).toContainText('서버를 전환할 수 없습니다.')
    await expect(other.locator('.app-shell')).toHaveAttribute('data-workspace-id', '1')
    await other.unroute('**/*', failSwitch)
    await other.getByLabel('현재 Discord 서버').selectOption(String(second))
    await expect(other.locator('.app-shell')).toHaveAttribute('data-workspace-id', String(second))
    await expect(other.getByRole('link', { name: 'DM 수신 설정' })).toHaveCount(0)
    await openAccountMenu(other)
    await expect(other.getByLabel('현재 Discord 서버')).toHaveValue(String(second))
    await expect(other.getByRole('link', { name: '회원·초대 관리', exact: true })).toHaveCount(0)
    await other.reload()
    await expect(other.locator('.app-shell')).toHaveAttribute('data-workspace-id', String(second))
    await context.clearCookies({ name: 'assemble_workspace' })
    const freshTab = await context.newPage()
    const freshResponse = await freshTab.goto('/')
    expect(await freshResponse!.text()).toContain('data-workspace-id="' + second + '"')
    await expect(freshTab.locator('.app-shell')).toHaveAttribute('data-workspace-id', String(second))
    await page.getByRole('button', { name: '초대 발급', exact: true }).click()
    await expect(page.getByLabel('방금 발급한 초대 링크')).toBeVisible()
    expect((await client.query('SELECT workspace_id FROM invitations')).rows).toEqual([{ workspace_id: 1 }])
    await other.goto('/parties/' + party)
    await expect(other.getByRole('heading', { name: '서버 선택 테스트 게임' })).toBeVisible()
    await openAccountMenu(other)
    await expect(other.getByLabel('현재 Discord 서버')).toHaveValue('1')
    await expect(other.getByRole('heading', { name: '서버 선택 테스트 게임' })).toBeVisible()
    await freshTab.reload()
    await expect(freshTab.locator('.app-shell')).toHaveAttribute('data-workspace-id', String(second))
    await client.query('DELETE FROM members WHERE workspace_id=$1', [second])
    expect((await client.query('SELECT 1 FROM account_workspace_preferences WHERE workspace_id=$1', [second])).rowCount).toBe(0)
    await freshTab.reload()
    await expect(freshTab.locator('.app-shell')).toHaveAttribute('data-workspace-id', '1')
  } finally {
    await client.query('DELETE FROM members WHERE workspace_id=$1', [second])
    await client.query('DELETE FROM guild_workspaces WHERE id=$1', [second])
    await client.end()
  }
})
