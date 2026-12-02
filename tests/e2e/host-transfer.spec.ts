import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client, type QueryResultRow } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalBrowserMember, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('host requests from detail, target finds the home request, accepts, then former host leaves', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '기존 방장', role: 'member' })
  // Deliberately not DM-ready: an existing target can respond on the web.
  const target = await seedAdditionalBrowserMember({ displayName: '새 방장', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, target.member.id)
  const hostContext = await browser.newContext({ viewport: { width: 360, height: 844 } })
  const targetContext = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const hostPage = await hostContext.newPage()
    const targetPage = await targetContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: target.cookie, page: targetPage })
    await hostPage.goto(`/parties/${event.eventId}`)
    await hostPage.getByRole('button', { name: '방장 넘기기' }).click()
    const requestDialog = hostPage.getByRole('dialog', { name: '방장을 넘기시겠습니까?' })
    await expect(requestDialog.getByLabel('다음 방장')).toHaveValue(event.targetParticipationId)
    await capture(hostPage, 'request-360.png')
    await requestDialog.getByRole('button', { name: '양도 요청 보내기' }).click()
    await expect.poll(() => transfer(event.eventId)).toMatchObject({ status: 'pending' })

    await targetPage.goto('/')
    await expect(targetPage.getByRole('heading', { name: '내 방장 요청' })).toBeVisible()
    await targetPage.getByRole('link', { name: '방장 요청 보기' }).click()
    await expect(targetPage).toHaveURL(`/parties/${event.eventId}/transfers/${await transferId(event.eventId)}`)
    await expect(targetPage.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    await expect(targetPage.getByText('수락은 방장 관리 권한만 바꿉니다.')).toBeVisible()
    const accept = targetPage.getByRole('button', { name: '방장 맡기' })
    await expect(accept).toBeEnabled()
    await expect(targetPage.getByText('모집 중', { exact: true })).toBeVisible()
    await expect(targetPage.getByText('조율 전', { exact: true })).toBeVisible()
    await capture(targetPage, 'response-360.png')
    await accept.focus()
    await targetPage.keyboard.press('Enter')
    await expect(targetPage).toHaveURL(`/parties/${event.eventId}`)
    await expect(targetPage.getByRole('button', { name: '전체 취소' })).toBeVisible()
    await expect(hostId(event.eventId)).resolves.toBe(target.member.id)

    // The stale former-host page still renders its old control, but the server remains authoritative.
    await hostPage.getByRole('button', { name: '모집 마감' }).click()
    const staleManagement = hostPage.getByRole('dialog', { name: '모집 마감' })
    await staleManagement.getByRole('button', { name: '모집 마감', exact: true }).click()
    await expect(staleManagement.getByRole('alert')).toContainText('방장만')
    await hostPage.reload()
    await expect(hostPage.getByRole('button', { name: '방장 넘기기' })).toHaveCount(0)
    await hostPage.getByRole('button', { name: '참가 취소' }).click()
    await hostPage.getByRole('dialog', { name: '참가 취소' }).getByRole('button', { name: '참가 취소', exact: true }).click()
    await expect(hostPage.getByRole('button', { name: '참가하기' })).toBeVisible()
    await expect(activeParticipation(event.eventId, host.member.id)).resolves.toBe(false)
  } finally { await hostContext.close(); await targetContext.close() }
})

test('a replaced request stays stale and cannot silently accept the newer target', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '교체 방장', role: 'member' })
  const first = await seedAdditionalBrowserMember({ displayName: '첫 대상', role: 'member' })
  const second = await seedAdditionalBrowserMember({ displayName: '둘째 대상', role: 'member' })
  if (!host.member.id || !first.member.id || !second.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, first.member.id, second.member.id)
  const hostContext = await browser.newContext()
  const firstContext = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const hostPage = await hostContext.newPage()
    const firstPage = await firstContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: first.cookie, page: firstPage })
    await hostPage.goto(`/parties/${event.eventId}`)
    await request(hostPage, first.member.displayName)
    const staleId = await transferId(event.eventId)
    await firstPage.goto(`/parties/${event.eventId}/transfers/${staleId}`)
    await request(hostPage, second.member.displayName)
    await firstPage.getByRole('button', { name: '방장 맡기' }).click()
    await expect(firstPage.getByRole('alert')).toContainText('최신 상태')
    await capture(firstPage, 'stale-error-360.png')
    await expect(hostId(event.eventId)).resolves.toBe(host.member.id)
  } finally { await hostContext.close(); await firstContext.close() }
})

test('a target that leaves and rejoins still sees the old request as stale', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '재참가 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '재참가 대상', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, target.member.id)
  const hostContext = await browser.newContext()
  const targetContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const targetPage = await targetContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: target.cookie, page: targetPage })
    await hostPage.goto(`/parties/${event.eventId}`)
    await request(hostPage, target.member.displayName)
    const staleId = await transferId(event.eventId)
    await targetPage.goto(`/parties/${event.eventId}`)
    await targetPage.getByRole('button', { name: '참가 취소' }).click()
    await targetPage.getByRole('dialog', { name: '참가 취소' }).getByRole('button', { name: '참가 취소', exact: true }).click()
    await expect(targetPage.getByRole('button', { name: '참가하기' })).toBeVisible()
    await targetPage.getByRole('button', { name: '참가하기' }).click()
    await expect(targetPage.getByRole('button', { name: '참가 취소' })).toBeVisible()
    await targetPage.goto(`/parties/${event.eventId}/transfers/${staleId}`)
    await expect(targetPage.getByRole('heading', { name: '이 방장 요청은 더 이상 응답할 수 없습니다' })).toBeVisible()
    await expect(targetPage.getByRole('button', { name: '방장 맡기' })).toHaveCount(0)
    await expect(hostId(event.eventId)).resolves.toBe(host.member.id)
  } finally { await hostContext.close(); await targetContext.close() }
})

test('host cancellation makes a pending transfer link stale without changing the host', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '취소 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '취소 대상', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, target.member.id)
  const hostContext = await browser.newContext()
  const targetContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage(); const targetPage = await targetContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage }); await applySessionCookie({ cookie: target.cookie, page: targetPage })
    await hostPage.goto(`/parties/${event.eventId}`); await request(hostPage, target.member.displayName)
    const id = await transferId(event.eventId)
    await targetPage.goto(`/parties/${event.eventId}/transfers/${id}`)
    await hostPage.getByRole('button', { name: '전체 취소' }).click()
    await hostPage.getByRole('dialog', { name: '전체 취소' }).getByRole('button', { name: '전체 취소', exact: true }).click()
    await expect(hostPage.getByText('이 모집은 전체 취소되었습니다. 새 참가나 시간 입력은 할 수 없습니다.')).toBeVisible()
    await targetPage.reload()
    await expect(targetPage.getByRole('heading', { name: '이 방장 요청은 더 이상 응답할 수 없습니다' })).toBeVisible()
    await expect(targetPage.getByRole('button', { name: '방장 맡기' })).toHaveCount(0)
    await expect(targetPage.getByRole('button', { name: '거절' })).toHaveCount(0)
    await expect(hostId(event.eventId)).resolves.toBe(host.member.id)
    await expect(eventPhase(event.eventId)).resolves.toBe('cancelled')
  } finally { await hostContext.close(); await targetContext.close() }
})

test('rejecting leaves the host unchanged, makes the old link stale, and hides request details from an outsider', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '거절 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '거절 대상', role: 'member' })
  const outsider = await seedAdditionalBrowserMember({ displayName: '권한 없는 사람', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, target.member.id)
  const hostContext = await browser.newContext()
  const targetContext = await browser.newContext()
  const outsiderContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage(); const targetPage = await targetContext.newPage(); const outsiderPage = await outsiderContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage }); await applySessionCookie({ cookie: target.cookie, page: targetPage }); await applySessionCookie({ cookie: outsider.cookie, page: outsiderPage })
    await hostPage.goto(`/parties/${event.eventId}`); await request(hostPage, target.member.displayName)
    const id = await transferId(event.eventId)
    await outsiderPage.goto(`/parties/${event.eventId}/transfers/${id}`)
    await expect(outsiderPage.getByRole('heading', { name: '방장 요청 응답 권한이 없습니다' })).toBeVisible()
    await expect(outsiderPage.getByText(host.member.displayName)).toHaveCount(0)
    await expect(outsiderPage.getByText(target.member.displayName)).toHaveCount(0)
    await targetPage.goto(`/parties/${event.eventId}/transfers/${id}`)
    await targetPage.getByRole('button', { name: '거절' }).click()
    await targetPage.getByRole('dialog', { name: '방장 요청을 거절하시겠습니까?' }).getByRole('button', { name: '거절하기' }).click()
    await expect(targetPage).toHaveURL(`/parties/${event.eventId}`)
    await expect(hostId(event.eventId)).resolves.toBe(host.member.id)
    await targetPage.goto(`/parties/${event.eventId}/transfers/${id}`)
    await expect(targetPage.getByRole('heading', { name: '이 방장 요청은 더 이상 응답할 수 없습니다' })).toBeVisible()
    await expect(targetPage.getByRole('button', { name: '방장 맡기' })).toHaveCount(0)
  } finally { await hostContext.close(); await targetContext.close(); await outsiderContext.close() }
})

test('a sole host is guided to cancellation instead of a hostless transfer', async ({ browser }, info) => {
  const host = await seedReadyBrowserMember({ displayName: '혼자 있는 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host is required.')
  const event = await seedTransferEvent(host.member.id, host.member.id)
  const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage(); await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    const cancel = page.getByRole('button', { name: '전체 취소', exact: true })
    await expect(cancel).toHaveAttribute('title', '방장을 넘길 참가자가 없습니다.')
    await cancel.click()
    const dialog = page.getByRole('dialog', { name: '전체 취소' })
    await expect(dialog).toContainText('방장을 넘길 참가자가 없습니다.')
    if (process.env.CAPTURE_147) await dialog.screenshot({ path: info.outputPath('solo-cancel-360.png') })
    await expect(dialog.getByRole('button', { name: '전체 취소', exact: true })).toBeEnabled()
    await dialog.getByRole('button', { name: '돌아가기' }).click()
    await expect(dialog).not.toBeVisible()
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  } finally { await context.close() }
})

test('a lost transfer request keeps the selected target and retries its command, while a new target uses a new command', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '요청 재시도 방장', role: 'member' })
  const first = await seedAdditionalReadyBrowserMember({ displayName: '첫 요청 대상', role: 'member' })
  const second = await seedAdditionalReadyBrowserMember({ displayName: '둘째 요청 대상', role: 'member' })
  if (!host.member.id || !first.member.id || !second.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, first.member.id, second.member.id)
  const context = await browser.newContext()
  try {
    const page = await context.newPage(); await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    const bodies: string[] = []
    page.on('request', (request) => { if (request.method() === 'POST') bodies.push(request.postData() ?? '') })
    let lost = false
    const loseResponse = async (route: import('@playwright/test').Route) => {
      if (lost || route.request().method() !== 'POST') return route.continue()
      lost = true
      await route.fetch()
      await route.abort('failed')
      await page.unroute('**/*', loseResponse)
    }
    await page.getByRole('button', { name: '방장 넘기기' }).click()
    const dialog = page.getByRole('dialog', { name: '방장을 넘기시겠습니까?' })
    await dialog.getByLabel('다음 방장').selectOption({ label: second.member.displayName })
    await page.route('**/*', loseResponse)
    await dialog.getByRole('button', { name: '양도 요청 보내기' }).click()
    await expect(dialog.getByRole('alert')).toContainText('네트워크 연결')
    await expect(dialog.getByLabel('다음 방장')).toHaveValue(await participationId(event.eventId, second.member.id))
    await dialog.getByRole('button', { name: '양도 요청 보내기' }).click()
    await expect(page.getByRole('dialog', { name: '방장을 넘기시겠습니까?' })).toBeHidden()
    await expect.poll(() => transferTarget(event.eventId)).toBe(second.member.id)
    await page.getByRole('button', { name: '방장 넘기기' }).click()
    const replacement = page.getByRole('dialog', { name: '방장을 넘기시겠습니까?' })
    await replacement.getByLabel('다음 방장').selectOption({ label: first.member.displayName })
    await replacement.getByRole('button', { name: '양도 요청 보내기' }).click()
    await expect.poll(() => transferTarget(event.eventId)).toBe(first.member.id)
    expect(bodies).toHaveLength(3)
    expect(bodies[1]).toBe(bodies[0])
    expect(bodies[2]).not.toBe(bodies[0])
  } finally { await context.close() }
})

test('a lost acceptance response retries its exact command without duplicate transfer or notices', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '재시도 방장', role: 'member' })
  const target = await seedAdditionalReadyBrowserMember({ displayName: '재시도 대상', role: 'member' })
  if (!host.member.id || !target.member.id) throw new Error('Members are required.')
  const event = await seedTransferEvent(host.member.id, target.member.id)
  const hostContext = await browser.newContext()
  const targetContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const targetPage = await targetContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: target.cookie, page: targetPage })
    await hostPage.goto(`/parties/${event.eventId}`)
    await request(hostPage, target.member.displayName)
    const id = await transferId(event.eventId)
    await targetPage.goto(`/parties/${event.eventId}/transfers/${id}`)
    const commandBodies: string[] = []
    targetPage.on('request', (request) => {
      if (request.method() === 'POST') commandBodies.push(request.postData() ?? '')
    })
    let intercepted = false
    const loseFirstResponse = async (route: import('@playwright/test').Route) => {
      if (intercepted || route.request().method() !== 'POST') return route.continue()
      intercepted = true
      await route.fetch()
      await route.abort('failed')
      await targetPage.unroute('**/*', loseFirstResponse)
    }
    await targetPage.route('**/*', loseFirstResponse)
    await targetPage.getByRole('button', { name: '방장 맡기' }).click()
    await expect(targetPage.getByRole('alert')).toContainText('네트워크 연결')
    await expect(hostId(event.eventId)).resolves.toBe(target.member.id)
    await targetPage.getByRole('button', { name: '방장 맡기' }).click()
    await expect(targetPage).toHaveURL(`/parties/${event.eventId}`)
    expect(commandBodies).toHaveLength(2)
    expect(commandBodies[1]).toBe(commandBodies[0])
    await expect(transferCommandCount(target.member.id)).resolves.toBe(1)
    await expect(hostChangedNoticeCount(event.eventId, id)).resolves.toBe(2)
  } finally { await hostContext.close(); await targetContext.close() }
})

async function request(page: import('@playwright/test').Page, name: string): Promise<void> {
  await page.getByRole('button', { name: '방장 넘기기' }).click()
  const dialog = page.getByRole('dialog', { name: '방장을 넘기시겠습니까?' })
  await dialog.getByLabel('다음 방장').selectOption({ label: name })
  await dialog.getByRole('button', { name: '양도 요청 보내기' }).click()
  await expect(dialog).toBeHidden()
}

async function capture(page: import('@playwright/test').Page, name: string): Promise<void> {
  if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ path: `docs/notes/issue-13-host-transfer/findings/screenshots/${name}` })
}

async function seedTransferEvent(hostMemberId: string, targetMemberId: string, anotherMemberId?: string): Promise<{ readonly eventId: string; readonly targetParticipationId: string }> {
  const client = new Client({ connectionString }); await client.connect()
  const eventId = randomUUID(); let targetParticipationId: string = randomUUID()
  const period = nextKoreanWeek()
  try {
    await client.query("INSERT INTO steam_games (app_id,name) VALUES (991300,'방장 양도 브라우저 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase) VALUES ($1,991300,$2,1,4,60,'week',$3,$4,'open','uncoordinated')", [eventId, hostMemberId, period.startsAt, period.endsAt])
    const hostParticipation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [eventId, hostMemberId])
    if (targetMemberId === hostMemberId) targetParticipationId = hostParticipation.rows[0]!.id
    else await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [targetParticipationId, eventId, targetMemberId])
    if (anotherMemberId) await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, anotherMemberId])
  } finally { await client.end() }
  return { eventId, targetParticipationId }
}

function nextKoreanWeek(): { readonly startsAt: string; readonly endsAt: string } {
  const inKorea = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' }))
  const daysUntilMonday = (8 - inKorea.getDay()) % 7 || 7
  inKorea.setDate(inKorea.getDate() + daysUntilMonday)
  const date = `${inKorea.getFullYear()}-${String(inKorea.getMonth() + 1).padStart(2, '0')}-${String(inKorea.getDate()).padStart(2, '0')}`
  const next = new Date(inKorea)
  next.setDate(next.getDate() + 7)
  const nextDate = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
  return { startsAt: `${date}T00:00:00.000+09:00`, endsAt: `${nextDate}T00:00:00.000+09:00` }
}

async function row<T extends QueryResultRow>(query: string, values: unknown[]): Promise<T> { const client = new Client({ connectionString }); await client.connect(); try { return (await client.query<T>(query, values)).rows[0]! } finally { await client.end() } }
async function transfer(eventId: string): Promise<{ readonly status: string }> { return row('SELECT status FROM event_host_transfers WHERE event_id=$1 ORDER BY created_at DESC', [eventId]) }
async function transferId(eventId: string): Promise<string> { return (await row<{ readonly id: string }>('SELECT id FROM event_host_transfers WHERE event_id=$1 ORDER BY created_at DESC', [eventId])).id }
async function hostId(eventId: string): Promise<string> { return (await row<{ readonly host_member_id: string }>('SELECT host_member_id FROM events WHERE id=$1', [eventId])).host_member_id }
async function activeParticipation(eventId: string, memberId: string): Promise<boolean> { return (await row<{ readonly active: boolean }>('SELECT EXISTS(SELECT 1 FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL) AS active', [eventId, memberId])).active }
async function transferCommandCount(memberId: string): Promise<number> { return Number((await row<{ readonly count: string }>("SELECT count(*) FROM event_commands WHERE actor_member_id=$1 AND kind='host-transfer-response'", [memberId])).count) }
async function hostChangedNoticeCount(eventId: string, transferId: string): Promise<number> { return Number((await row<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='host-changed.v1' AND payload::jsonb->>'eventId'=$1::text AND payload::jsonb->>'transferId'=$2::text", [eventId, transferId])).count) }
async function participationId(eventId: string, memberId: string): Promise<string> { return (await row<{ readonly id: string }>('SELECT id FROM event_participations WHERE event_id=$1 AND member_id=$2 AND left_at IS NULL', [eventId, memberId])).id }
async function transferTarget(eventId: string): Promise<string> { return (await row<{ readonly member_id: string }>('SELECT p.member_id FROM event_host_transfers t JOIN event_participations p ON p.id=t.to_participation_id WHERE t.event_id=$1 ORDER BY t.created_at DESC', [eventId])).member_id }
async function eventPhase(eventId: string): Promise<string> { return (await row<{ readonly phase: string }>('SELECT phase FROM events WHERE id=$1', [eventId])).phase }
