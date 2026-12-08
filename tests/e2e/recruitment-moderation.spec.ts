import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { openAccountMenu } from './shell-helpers'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('a server administrator reviews, cancels and removes another member’s recruitment', async ({ page, browser }) => {
  const admin = await seedReadyBrowserMember({ displayName: '관리자 별빛', role: 'admin' })
  const host = await seedAdditionalReadyBrowserMember({ displayName: '단풍', role: 'member' })
  const db = new Client({ connectionString:testDatabaseUrl })
  await db.connect()
  let id: string
  try {
    const row = await db.query(`INSERT INTO events (host_member_id,game_app_id,minimum,capacity,duration_minutes,period_kind)
      VALUES ($1,-4,2,4,120,'undecided') RETURNING id`, [host.member.id])
    id = row.rows[0].id
    await db.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [id,host.member.id])
  } finally { await db.end() }

  await page.goto('/admin/recruitments')
  await expect(page).toHaveURL(/\/login\?returnTo=/)
  await applySessionCookie({cookie:admin.cookie,page})
  await page.goto('/')
  await openAccountMenu(page)
  await page.getByRole('link',{name:'모집 관리',exact:true}).click()
  const row = page.getByRole('region',{name:/발로란트 · 방장 단풍/})
  await expect(row).toBeVisible()
  for (const width of [1280,360]) {
    await page.setViewportSize({width,height:800})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await row.getByRole('button',{name:'제거',exact:true}).click({trial:true})
    if (process.env.CAPTURE_ADMIN === 'true') await page.screenshot({path:`.artifacts/moderation-${width}.png`})
  }
  await row.getByRole('button',{name:'모집 취소',exact:true}).click()
  await expect(page.getByRole('dialog')).toContainText('발로란트 · 방장 단풍')
  await page.getByRole('button',{name:'돌아가기'}).click()
  await expect(row).toBeVisible()
  await row.getByRole('button',{name:'모집 취소',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'모집 취소',exact:true}).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('link',{name:'취소됨',exact:true}).click()
  await expect(row).toContainText('관리자 별빛')
  await row.getByRole('button',{name:'제거',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'모집 제거',exact:true}).click()
  await expect(row).toHaveCount(0)
  await page.getByRole('link',{name:'제거됨',exact:true}).click()
  await expect(row).toContainText('관리자 별빛')
  await expect(row.getByRole('button')).toHaveCount(0)

  const memberPage = await browser.newPage()
  try {
    await applySessionCookie({cookie:host.cookie,page:memberPage})
    await memberPage.goto('/admin/recruitments')
    await expect(memberPage).toHaveURL('/')
    await openAccountMenu(memberPage)
    await expect(memberPage.getByRole('link',{name:'모집 관리'})).toHaveCount(0)
    await memberPage.goto('/me/parties')
    await expect(memberPage.getByRole('heading',{name:'발로란트'})).toHaveCount(0)
    await memberPage.goto('/parties/'+id)
    await expect(memberPage.getByRole('heading',{name:'발로란트'})).toHaveCount(0)
  } finally { await memberPage.close() }
})
