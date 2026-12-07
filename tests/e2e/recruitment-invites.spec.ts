import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('duplicate friend names keep their candidate labels when selected in reverse order', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  await seedAdditionalReadyBrowserMember({ displayName: '같은 이름', role: 'member' })
  await seedAdditionalReadyBrowserMember({ displayName: '같은 이름', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto('/parties/' + eventId)
  await page.getByRole('button', { name: '친구 초대하기' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: '같은 이름 (2)', exact: true }).check()
  await dialog.getByRole('checkbox', { name: '같은 이름 (1)', exact: true }).check()
  await expect(dialog.getByRole('group', { name: '선택한 사람' }).getByRole('button')).toHaveText(['같은 이름 (2) ×', '같은 이름 (1) ×'])
  await dialog.getByRole('button', { name: '2명 초대하기' }).click()
  await expect(dialog.locator('.invite-results strong')).toHaveText(['같은 이름 (2)', '같은 이름 (1)'])
})

test('a host sends one recruitment invitation and sees its delivery status', async ({ browser }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '초대하는 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '초대받는 친구', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Active members are required.')
  const eventId = await seedRecruitmentEvent(host.member.id)
  const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${eventId}`)
    await expect(page.getByRole('heading', { name: '친구 초대' })).toBeVisible()
    await page.getByRole('button', { name: '친구 초대하기' }).click()
    const dialog = page.getByRole('dialog', { name: '친구 초대하기' })
    await expect(dialog.getByRole('button', { name: '초대하기', exact: true })).toBeDisabled()
    await dialog.getByRole('checkbox', { name: '초대받는 친구' }).check()
    if (process.env.CAPTURE_147) await dialog.screenshot({ path: info.outputPath('invite-360.png') })
    await dialog.getByRole('button', { name: '1명 초대하기' }).click()
    await page.getByRole('dialog', { name: '초대 결과' }).getByRole('button', { name: '닫기' }).click()
    await expect(page.getByText('초대받는 친구', { exact: true })).toBeVisible()
    await expect(page.getByText('발송 대기', { exact: true })).toBeVisible()
    await expect(invitationCount(eventId, target.member.id)).resolves.toBe(1)
    await page.getByRole('button', { name: '친구 초대하기' }).click()
    await expect(dialog.getByLabel('서버 멤버 이름 또는 Discord ID')).toBeVisible()
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  } finally {
    await context.close()
  }
})

test('after candidate refresh, the remaining friend can be explicitly selected without substituting a target', async ({ page, context }) => {
  const host = await seedReadyBrowserMember({ displayName: '호스트', role: 'member' })
  const first = await seedAdditionalReadyBrowserMember({ displayName: 'A', role: 'member' })
  const second = await seedAdditionalReadyBrowserMember({ displayName: 'B', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${eventId}`)
  await page.getByRole('button', { name: '친구 초대하기' }).click()
  const dialog = page.getByRole('dialog', { name: '친구 초대하기' })
  await dialog.getByRole('checkbox', { name: 'A', exact: true }).check()
  await dialog.getByRole('button', { name: '돌아가기' }).click()

  const other = await context.newPage()
  await other.goto(`/parties/${eventId}`)
  await other.getByRole('button', { name: '친구 초대하기' }).click()
  await other.getByRole('checkbox', { name: 'A', exact: true }).check()
  await other.getByRole('button', { name: '1명 초대하기' }).click()
  await other.getByRole('dialog', { name: '초대 결과' }).getByRole('button', { name: '닫기' }).click()
  await expect(other.getByText('발송 대기', { exact: true })).toBeVisible()

  for (const action of ['모집 마감', '빈자리 모집 열기']) {
    await page.getByRole('button', { name: action, exact: true }).click()
    await page.getByRole('dialog', { name: action }).getByRole('button', { name: action, exact: true }).click()
  }
  await page.getByRole('button', { name: '친구 초대하기' }).click()
  await expect(dialog.getByRole('checkbox')).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: '초대하기', exact: true })).toBeDisabled()
  await dialog.getByRole('checkbox', { name: 'B', exact: true }).check()
  await dialog.getByRole('button', { name: '1명 초대하기' }).click()
  await page.getByRole('dialog', { name: '초대 결과' }).getByRole('button', { name: '닫기' }).click()
  await expect(page.getByText('발송 대기', { exact: true })).toHaveCount(2)
  expect(await invitationCount(eventId, second.member.id!)).toBe(1)
  expect(await invitationCount(eventId, first.member.id!)).toBe(1)
})

test('a batch retries only the lost response and queues each selected DM exactly once', async ({ page }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  const first = await seedAdditionalReadyBrowserMember({ displayName: '하루', role: 'member' })
  const second = await seedAdditionalReadyBrowserMember({ displayName: '만두', role: 'member' })
  const skipped = await seedAdditionalReadyBrowserMember({ displayName: '라온', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(`/parties/${eventId}`)
  await page.getByRole('button', { name: '친구 초대하기' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: '하루' }).check()
  await dialog.getByRole('checkbox', { name: '만두' }).check()
  if (process.env.CAPTURE_MULTI_INVITE) await dialog.screenshot({ path: info.outputPath('selected-360.png') })
  const requests: string[] = []
  let firstCalls = 0
  await page.route('**/_serverFn/**', async route => {
    const body = route.request().postData() ?? ''
    if (body.includes(first.member.id!)) firstCalls++
    if (body.includes(second.member.id!)) {
      requests.push(body)
      if (requests.length === 1) {
        await route.fetch()
        await route.abort('failed')
        return
      }
    }
    await route.continue()
  })
  await dialog.getByRole('button', { name: '2명 초대하기' }).click()
  const retry = dialog.getByRole('button', { name: '실패한 1명 다시 시도' })
  await expect(retry).toBeVisible()
  await expect(dialog.getByText('DM 발송 요청')).toHaveCount(1)
  expect(await invitationCount(eventId, second.member.id!)).toBe(1)
  await retry.click()
  await expect(dialog.getByText('DM 발송 요청')).toHaveCount(2)
  expect(requests).toHaveLength(2)
  expect(requests[1]).toBe(requests[0])
  expect(firstCalls).toBe(1)
  await dialog.getByRole('button', { name: '닫기' }).click()
  await expect(page.getByText('발송 대기', { exact: true })).toHaveCount(2)
  expect(await invitationCount(eventId, first.member.id!)).toBe(1)
  expect(await invitationCount(eventId, second.member.id!)).toBe(1)
  expect(await invitationCount(eventId, skipped.member.id!)).toBe(0)
})

test('one selection spans sources and searches, and each directory link can be copied separately', async ({ page, context }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  const friend = await seedAdditionalReadyBrowserMember({ displayName: '등록된 친구', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  const accounts = ['600000000000000151', '600000000000000152', '600000000000000153']
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query('UPDATE members SET discord_subject=$1,profile_image_url=$3 WHERE id=$2', [accounts[0], friend.member.id, '/fixture-avatar.svg'])
  } finally { await db.end() }
  await page.route('**/fixture-avatar.svg', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16" fill="#9286d7"/></svg>',
  }))
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${eventId}`)
  await page.getByRole('button', { name: '친구 초대하기' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.invite-avatar img')).toHaveAttribute('src', '/fixture-avatar.svg')
  await dialog.getByRole('checkbox', { name: '등록된 친구' }).check()
  // The browser has no live Discord directory. Mock only its search and invite responses.
  const directoryCalls: string[] = []
  const queries: string[] = []
  let releaseSlow!: () => void
  const slow = new Promise<void>(resolve => { releaseSlow = resolve })
  await page.route('**/_serverFn/**', async route => {
    const request = route.request()
    const name = decodeURIComponent(request.url())
    if (request.method() === 'GET' && name.includes(eventId) && name.includes('query')) {
      const term = name.match(/directory-fixture-[a-z]+/)?.[0] ?? ''
      queries.push(term)
      if (term === 'directory-fixture-slow') await slow
      if (!term) {
        const people = Array.from({ length: 10 }, (_, i) => ({
          subject: String(610000000000000000n + BigInt(i)), displayName: `미리보기 ${i + 1}`, profileImageUrl: '/fixture-avatar.svg',
        }))
        await route.fulfill({ json: { result: { ok: true, value: people } } })
        return
      }
      const people = name.includes('directory-fixture-one')
        ? [{ displayName: '등록된 친구', subject: accounts[0] }, { displayName: '동명', username: 'friend.one', subject: accounts[1] }]
        : [{ displayName: '동명', username: 'friend.two', subject: accounts[2] }]
      await route.fulfill({ json: { result: { ok: true, value: people } } })
      return
    }
    const subject = accounts.slice(1).find(id => request.postData()?.includes(id!))
    if (subject) {
      directoryCalls.push(subject)
      await route.fulfill({ json: { result: { ok: true, value: { kind: 'link', url: `https://example.invalid/invite/${subject}` } } } })
      return
    }
    await route.continue()
  })
  await dialog.getByRole('button', { name: '서버에서 찾기' }).click()
  const query = dialog.getByLabel('서버 멤버 이름 또는 Discord ID')
  await expect(dialog.getByRole('checkbox')).toHaveCount(10)
  await expect(dialog.locator('.invite-avatar img')).toHaveCount(10)
  await expect(dialog.locator('.invite-people')).not.toContainText(/\d{17,20}/)
  await expect(dialog.getByRole('button', { name: '서버 멤버 검색' })).toHaveCount(0)
  await query.dispatchEvent('compositionstart')
  await query.fill('한')
  await page.waitForTimeout(360)
  expect(queries).toEqual([''])
  await query.fill('directory-fixture-on')
  await query.dispatchEvent('compositionend')
  await query.press('End')
  await query.press('e')
  await expect(dialog.getByRole('checkbox', { name: /등록된 친구/ })).toBeChecked()
  await dialog.getByRole('checkbox', { name: /동명/ }).check()
  await query.fill('directory-fixture-slow')
  await expect.poll(() => queries.at(-1)).toBe('directory-fixture-slow')
  await query.fill('directory-fixture-two')
  await dialog.getByRole('checkbox', { name: /동명/ }).check()
  await query.fill('')
  await expect(dialog.getByRole('checkbox')).toHaveCount(10)
  const lateResponse = page.waitForResponse(response => decodeURIComponent(response.url()).includes('directory-fixture-slow'))
  releaseSlow()
  await lateResponse
  await expect(dialog.getByRole('checkbox')).toHaveCount(10)
  expect(queries).toEqual(['', 'directory-fixture-one', 'directory-fixture-slow', 'directory-fixture-two', ''])
  await dialog.getByRole('button', { name: '친구 목록' }).click()
  await expect(dialog.getByRole('checkbox', { name: '등록된 친구' })).toBeChecked()
  await expect(dialog.getByRole('group', { name: '선택한 사람' })).not.toContainText(/\d{17,20}/)
  await dialog.getByRole('button', { name: '3명 초대하기' }).click()
  await expect(dialog.getByText('DM 발송 요청')).toHaveCount(1)
  await expect(dialog.locator('.invite-results strong')).not.toContainText([/\d{17,20}/])
  for (const id of accounts.slice(1)) {
    const label = id === accounts[1] ? '동명 (@friend.one)' : '동명 (@friend.two)'
    const expected = `https://example.invalid/invite/${id}`
    await expect(dialog.getByRole('textbox', { name: `${label}에게 보낼 초대 링크` })).toHaveValue(expected)
    await dialog.getByRole('button', { name: `${label} 초대 링크 복사` }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(expected)
  }
  expect(directoryCalls).toEqual(accounts.slice(1))
  expect(await invitationCount(eventId, friend.member.id!)).toBe(1)
})

test('a participant cannot see the host invitation controls', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '초대 권한 방장', role: 'member' })
  const participant = await seedAdditionalReadyBrowserMember({ displayName: '일반 참가자', role: 'member' })
  const candidate = await seedAdditionalReadyBrowserMember({ displayName: '초대 후보', role: 'member' })
  if (!host.member.id || !participant.member.id || !candidate.member.id) throw new Error('Active members are required.')
  const eventId = await seedRecruitmentEvent(host.member.id, participant.member.id)
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: participant.cookie, page })
    await page.goto(`/parties/${eventId}`)
    await expect(page.getByRole('heading', { name: '친구 초대' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: '친구 초대하기' })).toHaveCount(0)
    await expect(invitationCount(eventId, candidate.member.id)).resolves.toBe(0)
  } finally {
    await context.close()
  }
})

async function seedRecruitmentEvent(hostMemberId: string, participantMemberId?: string): Promise<string> {
  const client = new Client({ connectionString })
  const eventId = randomUUID()
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (990190,'모집 초대 브라우저 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase) VALUES ($1,990190,$2,1,4,60,'week','2099-11-01T15:00:00.000Z','2099-11-08T15:00:00.000Z','open','uncoordinated')", [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, hostMemberId])
    if (participantMemberId) await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, participantMemberId])
  } finally {
    await client.end()
  }
  return eventId
}

async function invitationCount(eventId: string, targetMemberId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const result = await client.query<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='recruitment-invitation.v1' AND semantic_key='event:' || $1::text AND recipient_key='member:' || $2::text", [eventId, targetMemberId])
    return Number(result.rows[0]?.count ?? 0)
  } finally {
    await client.end()
  }
}

test('a single non-host portrait stays round and opens the two-person roster', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '방장', role: 'member' })
  const imageUrl = 'https://cdn.discordapp.com/embed/avatars/1.png'
  const other = await seedAdditionalReadyBrowserMember({ displayName: '친구', imageUrl, role: 'member' })
  await seedRecruitmentEvent(host.member.id!, other.member.id!)
  await page.route(imageUrl, route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64"/>' }))
  await applySessionCookie({ cookie: host.cookie, page })
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/')
    const trigger = page.getByRole('button', { name: '참가자 2명 전체 보기' }).first()
    const picture = trigger.locator('img.avatar')
    await expect(picture).toBeVisible()
    const bounds = await picture.boundingBox()
    expect(bounds).toMatchObject({ width: 30, height: 30 })
    await trigger.click()
    const roster = page.getByRole('dialog', { name: '전체 참가자' })
    await expect(roster.getByRole('listitem')).toHaveCount(2)
    await expect(roster).toContainText('친구')
    await page.keyboard.press('Escape')
  }
})

test('the whole card opens detail and the stacked three avatars open all five participants in place', async ({ page, browser }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '하루', imageUrl: 'https://cdn.discordapp.com/embed/avatars/0.png', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  const friends = ['만두', '수아', '라온', '민준']
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query("INSERT INTO steam_games (app_id, name) VALUES (413150, 'Stardew Valley') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name, image_url=NULL")
    await db.query("UPDATE events SET game_app_id=413150,capacity=6,description='농장에 모여서 겨울 축제를 함께 준비합니다.' WHERE id=$1", [eventId])
    for (const [index, displayName] of friends.entries()) {
      const friend = await seedAdditionalReadyBrowserMember({ displayName, imageUrl: `https://cdn.discordapp.com/embed/avatars/${index + 1}.png`, role: 'member' })
      await db.query('INSERT INTO event_participations (event_id, member_id) VALUES ($1, $2)', [eventId, friend.member.id])
    }
  } finally { await db.end() }
  await applySessionCookie({ cookie: host.cookie, page })
  const staticContext = await browser.newContext({ javaScriptEnabled: false })
  try {
    const initialPage = await staticContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: initialPage })
    await initialPage.goto('/')
    await expect(initialPage.getByRole('button', { name: '참가자 5명 전체 보기' }).first()).toBeDisabled()
    await expect(initialPage.getByRole('link', { name: 'Stardew Valley' }).first()).toHaveAttribute('href', `/parties/${eventId}`)
  } finally { await staticContext.close() }
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 880 })
    await page.goto('/')
    await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
    const card = page.locator('.party-card').filter({ has: page.getByRole('link', { name: 'Stardew Valley' }) }).first()
    const people = card.getByRole('button', { name: '참가자 5명 전체 보기' })
    await expect(people.locator('.avatar')).toHaveCount(3)
    await expect(people).toHaveText(/\+1/)
    await expect(card.getByRole('list', { name: '일정 조율' }).locator('[aria-current="step"]')).toHaveText('조율 전')
    if (width === 360) {
      const [date, duration, attendance] = await card.locator('.party-card-meta-item').evaluateAll(items =>
        items.map(item => ({ top: item.getBoundingClientRect().top, bottom: item.getBoundingClientRect().bottom })),
      )
      if (!date || !duration || !attendance) throw new Error('Missing recruitment metadata')
      expect(date.top).toBeCloseTo(duration.top)
      expect(attendance.top - duration.bottom).toBeGreaterThanOrEqual(12)
    }
    await card.evaluate(el => el.scrollIntoView({ block: 'start' }))
    if (process.env.CAPTURE_147) await card.screenshot({ path: info.outputPath(`party-card-${width}.png`) })
    await people.click()
    const dialog = page.getByRole('dialog', { name: '전체 참가자' })
    await expect(dialog.getByRole('listitem')).toHaveCount(5)
    await expect(dialog).toContainText('하루 · 방장')
    for (const name of friends) await expect(dialog).toContainText(name)
    await expect(page).toHaveURL('/')
    if (process.env.CAPTURE_147) await dialog.screenshot({ path: info.outputPath(`party-roster-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(people).toBeFocused()
    await card.click({ position: { x: 8, y: 8 } })
    await expect(page).toHaveURL(`/parties/${eventId}`)
    await expect(page.getByRole('list', { name: '참가자 명단' }).getByRole('listitem')).toHaveCount(5)
    await expect(page.getByText('플레이 기간', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    if (process.env.CAPTURE_147) {
      await page.getByRole('heading', { name: 'Stardew Valley', exact: true }).scrollIntoViewIfNeeded()
      await page.screenshot({ path: info.outputPath(`party-detail-${width}.png`), animations: 'disabled' })
    }
  }
  await page.goto('/')
  const card = page.locator('.party-card').filter({ has: page.getByRole('link', { name: 'Stardew Valley' }) }).first()
  await expect(card).toContainText('방장 하루')
  const reassignment = new Client({ connectionString })
  await reassignment.connect()
  try {
    await reassignment.query(`UPDATE events e SET host_member_id=m.id FROM members m
      WHERE e.id=$1 AND m.workspace_id=e.workspace_id AND m.display_name=$2`, [eventId, friends[0]])
  } finally { await reassignment.end() }
  await card.getByRole('button', { name: '참가자 5명 전체 보기' }).click()
  const roster = page.getByRole('dialog', { name: '전체 참가자' })
  await expect(roster.getByText('만두 · 방장')).toBeVisible()
  await expect(roster.getByText(/ · 방장$/)).toHaveCount(1)

})

test('detail roster fits a solo host and scrolls one participant per row on desktop and mobile', async ({ page }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '하루', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${eventId}`)
  const roster = page.getByRole('list', { name: '참가자 명단' })
  const rows = roster.getByRole('listitem')
  await expect(rows).toHaveCount(1)
  expect(await roster.evaluate(el => el.clientHeight)).toBe(await rows.first().evaluate(el => el.clientHeight))

  const friends = ['만두', '수아', '은하수를건너서가장멀리있는별을찾으러가는모험가', '라온', '산들', '봄비', '도담', '초롱', '여름']
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query('UPDATE events SET capacity=$2 WHERE id=$1', [eventId, friends.length + 1])
    for (const displayName of friends) {
      const friend = await seedAdditionalReadyBrowserMember({ displayName, role: 'member' })
      await db.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, friend.member.id])
    }
  } finally { await db.end() }
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 })
    await page.reload()
    await expect(rows).toHaveCount(10)
    await expect(roster.getByRole('img', { name: '방장', exact: true })).toHaveCount(1)
    await expect(rows.filter({ hasText: '하루' }).getByRole('img', { name: '방장', exact: true })).toBeVisible()
    const boxes = await rows.evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()))
    boxes.slice(1).forEach((box, i) => {
      expect(box.left).toBe(boxes[0]!.left)
      expect(box.top).toBeGreaterThanOrEqual(boxes[i]!.bottom)
    })
    expect(await roster.evaluate(el => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth)).toBe(true)
    await roster.evaluate(el => { el.scrollTop = 0 })
    await expect(rows.last()).not.toBeInViewport()
    if (process.env.CAPTURE_147) await roster.locator('..').screenshot({ path: info.outputPath(`detail-roster-${width}.png`) })
    await roster.focus()
    await page.keyboard.press('End')
    await expect(rows.last()).toBeInViewport()
  }
})

test('detail artwork aligns with the title and keeps its space when the cover fails', async ({ page }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '하루', role: 'member' })
  const eventId = await seedRecruitmentEvent(host.member.id!)
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query(`INSERT INTO steam_games (app_id,name) VALUES (322330,$1)
      ON CONFLICT (app_id) DO UPDATE SET name=excluded.name, image_url=NULL`, ["Don't Starve Together"])
    await db.query('UPDATE events SET game_app_id=322330 WHERE id=$1', [eventId])
    await applySessionCookie({ cookie: host.cookie, page })
    const detail = page.locator('.party-detail')
    const art = detail.locator('.party-detail-art')
    const title = detail.getByRole('heading', { level: 1 })
    const share = detail.getByRole('button', { name: '링크 복사' })
    if (!process.env.CAPTURE_PARTY_HEADER) {
      await page.route('**/322330/header.jpg', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215"/>',
      }))
    }
    const header = detail.locator('.party-detail-header')
    const headingGroup = detail.locator('.party-detail-heading')
    const scheduleLabel = detail.getByText('일정 조율', { exact: true })
    const progressBar = detail.getByRole('list', { name: '일정 조율' })
    const recruitment = header.locator('.party-status-pair')
    const price = header.locator('.steam-price')
    const steam = header.getByRole('link', { name: /Steam 상점/ })
    const widths = [816, 768, 521, 520, 360]
    const sizes = new Map<number, { width: number; height: number }>()
    for (const fallback of [false, true]) {
      if (fallback) {
        await page.route('**/322330/header.jpg', route => route.fulfill({ status: 404 }))
        await db.query('UPDATE steam_games SET name=$1 WHERE app_id=322330', ['아주긴게임이름'.repeat(10)])
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(`/parties/${eventId}`)
        await expect(share).toBeEnabled()
        if (fallback) await expect(art.getByRole('img', { name: '게임 이미지 없음' })).toBeVisible()
        else await art.locator('img').evaluate(image => (image as HTMLImageElement).decode())
        const [card, cover, heading, button, headerBox, group, caption, progress, badges, store, icon] = await Promise.all(
          [detail, art, title, share, header, headingGroup, scheduleLabel, progressBar, recruitment, price, steam].map(el => el.boundingBox()),
        )
        if (!card || !cover || !heading || !button || !headerBox || !group || !caption || !progress || !badges || !store || !icon) throw new Error('Missing header element')
        const inset = width >= 768 ? 24 : 20
        expect(cover.x - card.x - 1).toBeCloseTo(inset)
        expect(cover.y - card.y - 1).toBeCloseTo(inset)
        expect(caption.y - headerBox.y - headerBox.height).toBeCloseTo(inset)
        expect(progress.y - caption.y - caption.height).toBeCloseTo(8)
        expect(progress.x).toBeCloseTo(cover.x)
        expect(badges.y).toBeGreaterThanOrEqual(heading.y + heading.height)
        expect(store.y).toBeGreaterThanOrEqual(badges.y + badges.height)
        expect(icon.height).toBeGreaterThanOrEqual(44)
        expect(icon.x).toBeCloseTo(heading.x + heading.width)
        expect(icon.x + icon.width).toBeLessThanOrEqual(button.x + 1)
        expect(heading.x + heading.width).toBeLessThanOrEqual(button.x)
        expect(button.width).toBeGreaterThanOrEqual(44)
        expect(button.height).toBeGreaterThanOrEqual(44)
        expect(Math.abs(cover.height - cover.width * 215 / 460)).toBeLessThan(1)
        if (width <= 520) {
          expect(Math.abs(cover.x - heading.x)).toBeLessThan(1)
          expect(Math.abs(cover.x + cover.width - (button.x + button.width))).toBeLessThan(1)
          expect(group.y - cover.y - cover.height).toBeCloseTo(12)
        } else {
          expect(group.x - cover.x - cover.width).toBeCloseTo(16)
          if (group.height <= cover.height) {
            expect(Math.abs(group.y + group.height / 2 - cover.y - cover.height / 2)).toBeLessThan(1)
          }
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
        const size = { width: cover.width, height: cover.height }
        if (fallback) expect(size).toEqual(sizes.get(width))
        else sizes.set(width, size)
        if (!fallback && process.env.CAPTURE_PARTY_HEADER && (width === 360 || width === 816)) {
          await page.screenshot({ path: info.outputPath(`party-header-${width}.png`), animations: 'disabled',
            clip: { x: card.x - 8, y: card.y - 8, width: card.width + 16, height: progress.y + progress.height - card.y + 20 } })
        }
      }
    }
  } finally { await db.end() }
})
