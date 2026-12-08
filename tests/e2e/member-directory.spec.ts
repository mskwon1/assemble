import { expect, test } from '@playwright/test'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

test.beforeAll(prepareBrowserDatabase)

test('admin can find members, review invite use and page through historical records', async ({page}) => {
  const admin = await seedReadyBrowserMember({displayName:'별빛',role:'admin'})
  await seedAdditionalReadyBrowserMember({displayName:'단풍',role:'member'})
  const db = new Client({ connectionString:testDatabaseUrl })
  await db.connect()
  try {
    await db.query(`INSERT INTO invitations(token_hash,expires_at,issued_by_member_id)
      SELECT gen_random_uuid()::text,now()-interval '1 day',$1 FROM generate_series(1,26)`,[admin.member.id])
  } finally { await db.end() }

  await applySessionCookie({cookie:admin.cookie,page})
  await page.goto('/admin/recruitments')
  await page.getByRole('link',{name:'회원·초대 현황'}).click()
  await expect(page.getByRole('heading',{name:'어셈블 회원 2명'})).toBeVisible()
  const row = page.getByRole('listitem').filter({hasText:'단풍'})
  await expect(row).toContainText('일반 회원')
  await expect(row).toContainText('활성')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready','true')
  for (const width of [1280,360]) {
    await page.setViewportSize({width,height:850})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    if (process.env.CAPTURE_DIRECTORY === 'true') await page.screenshot({path:`.artifacts/directory-members-${width}.png`})
  }
  await page.getByRole('searchbox').fill('단풍')
  await page.getByRole('button',{name:'검색',exact:true}).click()
  await expect(page.getByRole('heading',{name:'어셈블 회원 검색 결과 1명'})).toBeVisible()
  await page.getByRole('link',{name:'가입 링크',exact:true}).click()
  await expect(page.getByRole('heading',{name:'가입 링크 26건'})).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(25)
  await page.getByRole('link',{name:'다음',exact:true}).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem')).toContainText('만료됨')
  await expect(page.getByRole('listitem')).toContainText('발급자 별빛')
  await page.getByRole('button',{name:'초대 발급',exact:true}).click()
  await expect(page.getByLabel('방금 발급한 초대 링크')).toHaveValue(/\/invite\//)
  await expect(page.getByRole('heading',{name:'가입 링크 27건'})).toBeVisible()
  await page.getByRole('navigation',{name:'상태별 현황'}).getByRole('link',{name:'사용 가능 1'}).click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem')).toContainText('대상 미지정')
  await page.getByRole('link',{name:'모집 초대',exact:true}).click()
  await expect(page.getByRole('heading',{name:'모집 초대 0건'})).toBeVisible()
  await expect(page.getByLabel('방금 발급한 초대 링크')).toHaveCount(0)
})
