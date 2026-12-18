import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('the original party URL returns a public preview before login and a working detail for the member', async ({ page, request }) => {
  const host = await seedBrowserMember({ displayName: '비공개방장', role: 'member' })
  const db = new Client({ connectionString: testDatabaseUrl })
  await db.connect()
  try {
    await db.query("INSERT INTO steam_games(app_id,name) VALUES(30217774,'별빛 모험') ON CONFLICT DO NOTHING")
    const event = (await db.query(`INSERT INTO events(game_app_id,host_member_id,period_kind,period_starts_at,period_ends_at,minimum,capacity,duration_minutes,description)
      VALUES(30217774,$1,'month','2027-01-01 00:00+09','2027-02-01 00:00+09',2,4,120,'비공개모집설명') RETURNING id`, [host.member.id])).rows[0]
    await db.query('INSERT INTO event_participations(event_id,member_id) VALUES($1,$2)', [event.id, host.member.id])
    const path = '/parties/' + event.id
    const response = await request.get(path + '?v=untrusted', { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toContain('no-store')
    expect(response.headers()['set-cookie']).toBeUndefined()
    const html = await response.text()
    expect(html).toContain('별빛 모험 함께할 사람 모집합니다')
    expect(html).toContain('1/4명 · 2027년 1월 · 2시간')
    expect(html).not.toMatch(/비공개방장|비공개모집설명|browser-test-guild/)
    expect(html).not.toContain(host.member.id!)
    await db.query("UPDATE events SET recruitment_mode='invite' WHERE id=$1", [event.id])
    const invite = await (await request.get(path)).text()
    expect(invite).toContain('초대 모집')
    expect(invite).not.toMatch(/2027년 1월|2시간|비공개방장|비공개모집설명/)
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Discord로 계속하기' })).toBeEnabled()
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', new RegExp(path + '$'))
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/share\/recruit-.*\.png$/)
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
    expect((await db.query('SELECT count(*)::int AS n FROM enrollment_intents')).rows[0].n).toBe(0)
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto('/parties')
    await page.getByRole('link', { name: /별빛 모험/ }).first().click()
    await expect(page.getByText('비공개모집설명', { exact: true })).toBeVisible()
    await page.getByRole('link', { name: '모집 목록으로' }).click()
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(0)
  } finally { await db.end() }
})
