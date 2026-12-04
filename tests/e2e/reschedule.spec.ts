import { setKstDateTime } from './input-form-helpers'
import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl
const day = 24 * 60 * 60 * 1_000
const kstOffset = 9 * 60 * 60 * 1_000
const periodStartsAt = nextMondayKst()
const periodEndsAt = new Date(periodStartsAt.getTime() + 7 * day)
const oldStart = new Date(periodStartsAt.getTime() + day + 19 * 60 * 60 * 1_000)
const newStart = new Date(oldStart.getTime() + day)
const oldStartsAt = oldStart.toISOString()
const newStartKst = kstInput(newStart)
const newStartsAt = newStart.toISOString()
const newEndsAt = new Date(newStart.getTime() + 120 * 60 * 1_000).toISOString()
const staleStart = new Date(oldStart.getTime() + 60 * 60 * 1_000)

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('host closes open recruitment, removes the old calendar entry, and returns the new schedule only after every current participant agrees', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '시간 변경 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '가능 시간을 제출하지 않은 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Both members are required.')
  const event = await seedFinalEvent(host.member.id, [guest.member.id], 'open')
  const hostContext = await browser.newContext({ timezoneId: 'UTC' })
  const guestContext = await browser.newContext({ timezoneId: 'America/Los_Angeles' })
  try {
    const hostPage = await hostContext.newPage(); const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage }); await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await hostPage.goto(`/parties/${event.eventId}`)
    const proposalId = await rescheduleFromDetail(hostPage, event.eventId, newStartKst)
    await expect(rescheduleSnapshot(event.eventId, event.oldProposalId)).resolves.toEqual({ agrees: 1, oldStartsAt, oldStatus: 'final', phase: 'proposed', proposalRequests: 1, recruitmentStatus: 'closed', startsAt: newStartsAt })
    await guestPage.goto(`/parties/${event.eventId}/proposals/${event.oldProposalId}`)
    await expect(guestPage.getByRole('heading', { name: '새 일정 제안이 있습니다' })).toBeVisible()
    await guestPage.getByRole('link', { name: '현재 일정 보기' }).click()
    await expect(guestPage).toHaveURL(`/parties/${event.eventId}/proposals/${proposalId}`)
    await guestPage.goto('/calendar')
    await expect(guestPage.getByTestId('calendar-empty')).toBeVisible()
    await expect(guestPage.getByText('시간 변경 E2E 게임')).toHaveCount(0)
    await guestPage.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expect(guestPage.getByRole('heading', { name: '이 시간에 동의하십니까?' })).toBeVisible()
    await guestPage.getByRole('button', { name: '동의' }).click()
    await expect(guestPage.getByRole('heading', { name: '시간이 정해졌습니다' })).toBeVisible()
    await guestPage.getByRole('link', { name: '모집으로' }).click()
    await expect(guestPage).toHaveURL(`/parties/${event.eventId}`)
    await guestPage.reload()
    await expect(guestPage.getByText('시간이 정해졌습니다.')).toBeVisible()
    const priorCalendarDate = previousKstMonth(newStartsAt)
    await guestPage.clock.setFixedTime(priorCalendarDate)
    await guestPage.getByRole('link', { name: '캘린더' }).click()
    await expect(guestPage.getByTestId('calendar-loading')).toBeHidden()
    await expect.poll(async () => calendarMonthKeyFromTitle(await guestPage.getByTestId('confirmed-calendar').getByRole('heading').textContent())).toBe(calendarMonthKey(priorCalendarDate.toISOString()))
    await moveCalendarToKstMonth(guestPage, newStartsAt)
    await guestPage.getByRole('button', { name: /^시간 변경 E2E 게임/ }).first().click()
    await expect(guestPage.getByRole('dialog').getByText(calendarRange(newStartsAt, newEndsAt))).toBeVisible()
    await expect(guestPage.getByTestId('calendar-empty')).toHaveCount(0)
  } finally { await hostContext.close(); await guestContext.close() }
})

test('UTC and Los Angeles browsers persist the same Korean reschedule instant and duration', async ({ browser }) => {
  for (const timezoneId of ['UTC', 'America/Los_Angeles']) {
    const host = await seedReadyBrowserMember({ displayName: `${timezoneId} 시간 변경 방장`, role: 'member' })
    if (!host.member.id) throw new Error('Host is required.')
    const event = await seedFinalEvent(host.member.id)
    const context = await browser.newContext({ timezoneId })
    try {
      const page = await context.newPage(); await applySessionCookie({ cookie: host.cookie, page })
      const proposalId = await rescheduleFromDetail(page, event.eventId, newStartKst)
      await expect(proposalTimes(proposalId)).resolves.toEqual({ endsAt: newEndsAt, startsAt: newStartsAt })
      await expect(page.getByText(scheduleLabel(newStartsAt), { exact: true })).toBeVisible()
      await expect(page.getByText(scheduleLabel(newEndsAt), { exact: true })).toBeVisible()
    } finally { await context.close() }
  }
})

test('stale reschedule input keeps its dialog open and directs the host to refresh the latest schedule', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '오래된 변경 방장', role: 'member' })
  if (!host.member.id) throw new Error('Host is required.')
  const event = await seedFinalEvent(host.member.id)
  await applySessionCookie({ cookie: host.cookie, page }); await page.goto(`/parties/${event.eventId}`)
  await page.getByRole('button', { name: '확정 시간 변경' }).click()
  const dialog = page.getByRole('dialog', { name: '확정 시간 변경' })
  await setNewStart(page, newStartKst); await replaceCurrentFinalProposal(event.eventId)
  await dialog.getByRole('button', { name: '변경하고 다시 동의받기' }).click()
  await expect(dialog).toBeVisible(); await expectNewStart(dialog, newStartKst)
  await expect(dialog.getByText('현재 확정 일정이 변경되었습니다. 최신 상태를 확인한 뒤 다시 시도하십시오.')).toBeVisible()
  await expect(dialog.getByRole('link', { name: '최신 상태 새로고침' })).toBeVisible()
  await dialog.getByRole('link', { name: '최신 상태 새로고침' }).click()
  await expect(page.getByRole('definition').filter({ hasText: scheduleLabel(staleStart.toISOString()) }).first()).toBeVisible()
})

test('a lost reschedule response retains the command and retry creates no duplicate proposal, receipt, or request', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '변경 재시도 방장', role: 'member' }); const guest = await seedAdditionalReadyBrowserMember({ displayName: '변경 재시도 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Both members are required.')
  const event = await seedFinalEvent(host.member.id, [guest.member.id]); const context = await browser.newContext()
  try {
    const page = await context.newPage(); await applySessionCookie({ cookie: host.cookie, page }); await page.goto(`/parties/${event.eventId}`)
    await page.getByRole('button', { name: '확정 시간 변경' }).click(); const dialog = page.getByRole('dialog', { name: '확정 시간 변경' })
    await setNewStart(page, newStartKst)
    const bodies: string[] = []; page.on('request', (request) => { if (request.method() === 'POST') bodies.push(request.postData() ?? '') }); let release!: () => void; const held = new Promise<void>((resolve) => { release = resolve })
    const loseResponse = async (route: Route) => { if (route.request().method() !== 'POST') return route.continue(); await route.fetch(); await held; await route.abort('failed'); await page.unroute('**/*', loseResponse) }
    await page.route('**/*', loseResponse); await dialog.getByRole('button', { name: '변경하고 다시 동의받기' }).click()
    await expect(dialog.getByRole('button', { name: '변경 중' })).toBeDisabled(); release()
    await expect(dialog.getByText('네트워크 연결을 확인한 뒤 다시 시도하십시오. 같은 요청으로 다시 시도합니다.')).toBeVisible()
    await expect(retrySnapshot(event.eventId, host.member.id)).resolves.toEqual({ commands: 1, proposals: 1, requests: 1 })
    await dialog.getByRole('button', { name: '변경하고 다시 동의받기' }).click(); await expect(page).toHaveURL(new RegExp(`/parties/${event.eventId}/proposals/`))
    expect(bodies).toHaveLength(2); expect(bodies[1]).toBe(bodies[0])
    await expect(retrySnapshot(event.eventId, host.member.id)).resolves.toEqual({ commands: 1, proposals: 1, requests: 1 })
  } finally { await context.close() }
})

test('reschedule controls stay disabled before hydration, and the 360px dialog traps keys without horizontal overflow', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '모바일 변경 방장', role: 'member' }); if (!host.member.id) throw new Error('Host is required.')
  const event = await seedFinalEvent(host.member.id); const blockedContext = await browser.newContext({ viewport: { width: 360, height: 844 } }); const context = await browser.newContext({ viewport: { width: 360, height: 844 } })
  try {
    const blocked = await blockedContext.newPage(); await blocked.route('**/*', async (route) => { if (route.request().resourceType() === 'script') await route.abort(); else await route.continue() })
    await applySessionCookie({ cookie: host.cookie, page: blocked }); await blocked.goto(`/parties/${event.eventId}`, { waitUntil: 'domcontentloaded' }); await expect(blocked.getByRole('button', { name: '확정 시간 변경' })).toBeDisabled()
    const page = await context.newPage(); await applySessionCookie({ cookie: host.cookie, page }); await page.goto(`/parties/${event.eventId}`)
    const trigger = page.getByRole('button', { name: '확정 시간 변경' }); await expect(trigger).toBeEnabled(); await trigger.focus(); await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: '확정 시간 변경' }); await expect(dialog).toBeVisible(); await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    await setNewStart(page, newStartKst)
    await expect(dialog.evaluate((element) => { const rect = element.getBoundingClientRect(); return rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight })).resolves.toBe(true)
    if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ fullPage: false, path: '/private/tmp/t12-visual/reschedule-dialog-360.png' })
    await expect(dialog.evaluate((element) => element.scrollHeight > element.clientHeight)).resolves.toBe(true)
    await dialog.evaluate((element) => { element.scrollTop = element.scrollHeight })
    await expect(dialog.getByRole('button', { name: '변경하고 다시 동의받기' })).toBeVisible()
    if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ fullPage: false, path: '/private/tmp/t12-visual/reschedule-dialog-actions-360.png' })
    await dialog.getByRole('spinbutton').first().focus(); await page.keyboard.press('Shift+Tab'); await expect(dialog.getByRole('button', { name: '변경하고 다시 동의받기' })).toBeFocused(); await page.keyboard.press('Escape'); await expect(dialog).toBeHidden(); await expect(trigger).toBeFocused()
    const invalidStart = kstInput(new Date(periodStartsAt.getTime() - day)); await trigger.click(); await setNewStart(page, invalidStart); await dialog.getByRole('button', { name: '변경하고 다시 동의받기' }).click(); await expect(dialog.locator('.field-error')).toBeVisible(); await expectNewStart(dialog, invalidStart)
    if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ fullPage: false, path: '/private/tmp/t12-visual/reschedule-dialog-error-360.png' })
  } finally { await blockedContext.close(); await context.close() }
})

function proposalIdFrom(url: string): string { const proposalId = /\/proposals\/([^/?#]+)/.exec(url)?.[1]; if (!proposalId) throw new Error('Proposal id is required.'); return proposalId }
function nextMondayKst(): Date { const kst = new Date(Date.now() + kstOffset); const daysAhead = (8 - kst.getUTCDay()) % 7 || 7; return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + daysAhead, -9, 0, 0)) }
function kstInput(value: Date): string { const kst = new Date(value.getTime() + kstOffset); return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, '0')}-${String(kst.getUTCDate()).padStart(2, '0')}T${String(kst.getUTCHours()).padStart(2, '0')}:${String(kst.getUTCMinutes()).padStart(2, '0')}` }
function previousKstMonth(value: string): Date {
  const kst = new Date(new Date(value).getTime() + kstOffset)
  return new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() - 1, 15, 3))
}
const koreanSchedule = new Intl.DateTimeFormat('ko-KR', { day: 'numeric', hour: '2-digit', hourCycle: 'h23', minute: '2-digit', month: 'long', timeZone: 'Asia/Seoul', weekday: 'short', year: 'numeric' })
const koreanCalendar = new Intl.DateTimeFormat('ko-KR', { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'long', timeZone: 'Asia/Seoul' })
const koreanCalendarMonth = new Intl.DateTimeFormat('en-CA', { month: '2-digit', timeZone: 'Asia/Seoul', year: 'numeric' })
function scheduleLabel(value: string): string { return `${koreanSchedule.format(new Date(value))} (한국 시간)` }
function calendarRange(startsAt: string, endsAt: string): string {
  const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' })
  const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' })
  const start = new Date(startsAt), end = new Date(endsAt)
  return date.format(start) === date.format(end)
    ? date.format(start) + ' ' + time.format(start) + '–' + time.format(end)
    : koreanCalendar.format(start) + '–' + koreanCalendar.format(end)
}
function calendarMonthKey(value: string): string {
  const parts = koreanCalendarMonth.formatToParts(new Date(value))
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  if (!year || !month) throw new Error('Korean calendar month is required.')
  return `${year}-${month}`
}
function calendarMonthKeyFromTitle(title: string | null): string | undefined {
  const match = title?.match(/(\d{4})년\s*(\d{1,2})월/)
  return match ? `${match[1]}-${match[2]!.padStart(2, '0')}` : undefined
}
async function moveCalendarToKstMonth(page: Page, startsAt: string): Promise<void> {
  const calendar = page.getByTestId('confirmed-calendar')
  const title = calendar.getByRole('heading')
  const target = calendarMonthKey(startsAt)
  await expect.poll(async () => calendarMonthKeyFromTitle(await title.textContent())).toBeTruthy()
  for (let moves = 0; moves < 24; moves += 1) {
    const current = calendarMonthKeyFromTitle(await title.textContent())
    if (!current) throw new Error('Calendar displayed no usable period title.')
    if (current === target) return
    await page.getByRole('button', { name: current < target ? '다음' : '이전' }).click()
    await expect.poll(async () => calendarMonthKeyFromTitle(await title.textContent())).not.toBe(current)
  }
  throw new Error(`Calendar did not reach target period ${target}.`)
}
async function rescheduleFromDetail(page: Page, eventId: string, startKst: string): Promise<string> { await page.goto(`/parties/${eventId}`); await page.getByRole('button', { name: '확정 시간 변경' }).click(); const dialog = page.getByRole('dialog', { name: '확정 시간 변경' }); await expect(dialog.getByText(/응답 기한/)).toBeVisible(); await setNewStart(page, startKst); await dialog.getByRole('button', { name: '변경하고 다시 동의받기' }).click(); await expect(page).toHaveURL(new RegExp(`/parties/${eventId}/proposals/`)); return proposalIdFrom(page.url()) }

test('the host continues a final game and a guest can opt out of only the next session', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '캠페인 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '캠페인 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Expected both participants')
  const { eventId } = await seedFinalEvent(host.member.id, [guest.member.id])
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${eventId}`)
    const label = '같은 멤버로 다음 약속 만들기'
    await expect(guestPage.getByRole('button', { name: label })).toHaveCount(0)
    await hostPage.goto(`/parties/${eventId}`)
    await hostPage.getByRole('button', { name: label }).click()
    const dialog = hostPage.getByRole('dialog', { name: label })
    await dialog.getByRole('button', { name: label }).click()
    const previous = hostPage.getByRole('link', { name: '이전 약속 보기' })
    await expect(previous).toHaveAttribute('href', '/parties/' + eventId)
    const next = hostPage.url()
    const roster = (page: Page) => page.getByRole('list', { name: '참가자 명단' })
    await expect(roster(hostPage).getByRole('listitem')).toHaveCount(2)
    await expect(hostPage.getByRole('button', { name: '기간 정하기' })).toBeVisible()
    await previous.click()
    await hostPage.getByRole('link',{ name:'다음 약속 보기' }).click()
    await expect(hostPage).toHaveURL(next)
    await guestPage.goto(next)
    await guestPage.getByRole('button',{name:'참가 취소'}).click()
    await guestPage.getByRole('dialog',{name:'참가 취소'}).getByRole('button',{name:'참가 취소'}).click()
    await expect(roster(guestPage).getByRole('listitem')).toHaveCount(1)
    await guestPage.getByRole('link',{name:'이전 약속 보기'}).click()
    await expect(roster(guestPage)).toContainText('캠페인 참가자')
    await expect(roster(guestPage).getByRole('listitem')).toHaveCount(2)
  } finally {
    await hostContext.close()
    await guestContext.close()
  }
})

async function seedFinalEvent(hostMemberId: string, guestMemberIds: readonly string[] = [], recruitmentStatus: 'closed' | 'open' = 'closed'): Promise<{ eventId: string; oldProposalId: string }> {
  const eventId = randomUUID(), roundId = randomUUID(), oldProposalId = randomUUID(), client = new Client({ connectionString }); await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING'); await client.query("INSERT INTO steam_games (app_id,name,image_url) VALUES (992012,'시간 변경 E2E 게임',NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    const deadlineAt = new Date(Date.now() + day).toISOString()
    await client.query(`INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase,current_round_id) VALUES ($1,992012,$2,1,$3,120,'week',$4,$5,$6,'final',$7)`, [eventId, hostMemberId, guestMemberIds.length + 2, periodStartsAt.toISOString(), periodEndsAt.toISOString(), recruitmentStatus, roundId]); await client.query('INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,$3)', [roundId, eventId, deadlineAt])
    const participationIds: string[] = []; for (const memberId of [hostMemberId, ...guestMemberIds]) { const row = await client.query<{ id: string }>('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2) RETURNING id', [eventId, memberId]); participationIds.push(row.rows[0]!.id) }
    await client.query(`INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status,resolved_at) VALUES ($1,$2,$3,(SELECT id FROM event_participations WHERE event_id=$2 AND member_id=$4),$5,$6,$7,'final',now())`, [oldProposalId, eventId, roundId, hostMemberId, oldStartsAt, new Date(oldStart.getTime() + 120 * 60 * 1_000).toISOString(), deadlineAt]); for (const participationId of participationIds) await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [oldProposalId, participationId]); await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [eventId, oldProposalId])
  } finally { await client.end() }
  return { eventId, oldProposalId }
}

async function rescheduleSnapshot(eventId: string, oldProposalId: string): Promise<{ agrees: number; oldStartsAt: string; oldStatus: string; phase: string; proposalRequests: number; recruitmentStatus: string; startsAt: string }> { const client = new Client({ connectionString }); await client.connect(); try { const row = (await client.query<any>(`SELECT (SELECT count(*) FROM proposal_responses WHERE proposal_id=e.current_proposal_id AND answer='agree') agrees,old.starts_at "oldStartsAt",old.status "oldStatus",e.phase,e.recruitment_status "recruitmentStatus",current.starts_at "startsAt",(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND payload::jsonb->>'proposalId'=e.current_proposal_id::text) "proposalRequests" FROM events e JOIN event_schedule_proposals current ON current.id=e.current_proposal_id JOIN event_schedule_proposals old ON old.id=$2 WHERE e.id=$1`, [eventId, oldProposalId])).rows[0]; if (!row) throw new Error('Snapshot is missing.'); return { ...row, agrees: Number(row.agrees), oldStartsAt: new Date(row.oldStartsAt).toISOString(), proposalRequests: Number(row.proposalRequests), startsAt: new Date(row.startsAt).toISOString() } } finally { await client.end() } }
async function proposalTimes(proposalId: string): Promise<{ endsAt: string; startsAt: string }> { const client = new Client({ connectionString }); await client.connect(); try { const row = (await client.query<any>('SELECT ends_at "endsAt",starts_at "startsAt" FROM event_schedule_proposals WHERE id=$1', [proposalId])).rows[0]; if (!row) throw new Error('Proposal is missing.'); return { endsAt: new Date(row.endsAt).toISOString(), startsAt: new Date(row.startsAt).toISOString() } } finally { await client.end() } }
async function retrySnapshot(eventId: string, hostMemberId: string): Promise<{ commands: number; proposals: number; requests: number }> { const client = new Client({ connectionString }); await client.connect(); try { const row = (await client.query<any>(`SELECT (SELECT count(*) FROM event_commands WHERE actor_member_id=$2 AND kind='event-reschedule') commands,(SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1)-1 proposals,(SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND payload::jsonb->>'eventId'=$1::text) requests`, [eventId, hostMemberId])).rows[0]; return { commands: Number(row.commands), proposals: Number(row.proposals), requests: Number(row.requests) } } finally { await client.end() } }
async function replaceCurrentFinalProposal(eventId: string): Promise<void> { const client = new Client({ connectionString }); await client.connect(); try { const current = (await client.query<any>(`SELECT host.id "hostParticipationId",p.source_round_id "sourceRoundId" FROM events e JOIN event_schedule_proposals p ON p.id=e.current_proposal_id JOIN event_participations host ON host.event_id=e.id AND host.member_id=e.host_member_id AND host.left_at IS NULL WHERE e.id=$1`, [eventId])).rows[0]; if (!current) throw new Error('Current proposal is missing.'); const proposalId = randomUUID(), startsAt = staleStart.toISOString(); await client.query(`INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status,resolved_at) VALUES ($1,$2,$3,$4,$5,$6,$7,'final',now())`, [proposalId, eventId, current.sourceRoundId, current.hostParticipationId, startsAt, new Date(staleStart.getTime() + 120 * 60 * 1_000).toISOString(), new Date(Date.now() + day).toISOString()]); await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [proposalId, current.hostParticipationId]); await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [eventId, proposalId]) } finally { await client.end() } }

async function setNewStart(page: Page, value: string): Promise<void> {
  await setKstDateTime(page, { date: '새 시작 시간 (한국 시간) 날짜', time: '새 시작 시간 (한국 시간) 시각' }, value)
}

async function expectNewStart(dialog: Locator, value: string): Promise<void> {
  const [date, time] = value.split('T')
  const [year, month, dayOfMonth] = date!.split('-')
  const picker = dialog.getByRole('group', { name: '새 시작 시간 (한국 시간) 날짜', exact: true })
  await expect(picker.getByRole('spinbutton', { name: /^년,/ })).toHaveAttribute('aria-valuenow', String(Number(year)))
  await expect(picker.getByRole('spinbutton', { name: /^월,/ })).toHaveAttribute('aria-valuenow', String(Number(month)))
  await expect(picker.getByRole('spinbutton', { name: /^일,/ })).toHaveAttribute('aria-valuenow', String(Number(dayOfMonth)))
  await expect(dialog.getByRole('combobox', { name: '새 시작 시간 (한국 시간) 시각', exact: true })).toHaveValue(time!)
}
