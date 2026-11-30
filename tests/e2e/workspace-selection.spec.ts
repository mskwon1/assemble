import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('keeps old-tab mutations in A and opens an A party link after switching to B', async ({ page, context }) => {
  const client = new Client({ connectionString: testDatabaseUrl })
  const seeded = await seedBrowserMember({ displayName: '두 서버 회원', role: 'admin' })
  await client.connect()
  const second = (await client.query<{ id: number }>(
    "INSERT INTO guild_workspaces(guild_id,channel_id,name) VALUES ('600000000000000131','600000000000000132','두 번째 테스트 서버') RETURNING id")).rows[0]!.id
  try {
    await client.query(`INSERT INTO members(workspace_id,auth_user_id,discord_subject,display_name,status,role)
      SELECT $2,auth_user_id,discord_subject,display_name,'active','member' FROM members WHERE id=$1`, [seeded.member.id, second])
    await client.query("INSERT INTO steam_games(app_id,name) VALUES(30119119,'서버 선택 테스트 게임') ON CONFLICT DO NOTHING")
    const party = (await client.query<{ id: string }>(`INSERT INTO events(workspace_id,game_app_id,host_member_id,period_kind,minimum,capacity,duration_minutes)
      VALUES(1,30119119,$1,'undecided',1,3,30) RETURNING id`, [seeded.member.id])).rows[0]!.id
    await client.query('INSERT INTO event_participations(event_id,member_id) VALUES($1,$2)', [party, seeded.member.id])
    await applySessionCookie({ page, cookie: seeded.cookie })
    await page.goto('/admin/invitations')
    await expect(page.getByLabel('현재 Discord 서버')).toHaveValue('1')
    const other = await context.newPage()
    await other.goto('/')
    await other.getByLabel('현재 Discord 서버').selectOption(String(second))
    await expect(other.getByLabel('현재 Discord 서버')).toHaveValue(String(second))
    await expect(other.getByRole('link', { name: '초대 관리' })).toHaveCount(0)
    await page.getByRole('button', { name: '초대 발급', exact: true }).click()
    await expect(page.getByLabel('방금 발급한 초대 링크')).toBeVisible()
    expect((await client.query('SELECT workspace_id FROM invitations')).rows).toEqual([{ workspace_id: 1 }])
    await other.goto('/parties/' + party)
    await expect(other.getByLabel('현재 Discord 서버')).toHaveValue('1')
    await expect(other.getByRole('heading', { name: '서버 선택 테스트 게임' })).toBeVisible()
  } finally {
    await client.query('DELETE FROM members WHERE workspace_id=$1', [second])
    await client.query('DELETE FROM guild_workspaces WHERE id=$1', [second])
    await client.end()
  }
})
