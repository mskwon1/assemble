import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('host reopens a pre-final vacancy, then re-closes without sending requests at reopen', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '재모집 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '떠난 참가자', role: 'member' })
  const newcomer = await seedAdditionalReadyBrowserMember({ displayName: '새 시간 입력 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id || !newcomer.member.id) throw new Error('Members are required.')
  const event = await seedAvailabilityEvent(host.member.id, guest.member.id)
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${event.eventId}`)
    await guestPage.getByRole('button', { name: '참가 취소' }).click()
    await guestPage.getByRole('dialog', { name: '참가 취소' }).getByRole('button', { name: '참가 취소', exact: true }).click()
    await expect.poll(() => activeParticipantCount(event.eventId)).toBe(1)
    await hostPage.goto(`/parties/${event.eventId}`)
    await expect(hostPage.getByRole('button', { name: '빈자리 모집 열기' })).toBeVisible()
    await hostPage.getByRole('button', { name: '빈자리 모집 열기' }).click()
    const reopen = hostPage.getByRole('dialog', { name: '빈자리 모집 열기' })
    await expect(reopen).toContainText('기존 입력은 초안으로 남습니다.')
    await reopen.getByRole('button', { name: '빈자리 모집 열기', exact: true }).click()
    await expect(hostPage.getByText('모집 중')).toBeVisible()
    await expect(availabilityRequests(event.eventId)).resolves.toBe(2)
    await applySessionCookie({ cookie: newcomer.cookie, page: guestPage })
    await guestPage.goto(`/parties/${event.eventId}`)
    await guestPage.getByRole('button', { name: '참가하기' }).click()
    await expect(guestPage.getByText('2/2명 · 최소 1명')).toBeVisible()
    await hostPage.getByRole('button', { name: '모집 마감' }).click()
    await hostPage.getByRole('dialog', { name: '모집 마감' }).getByRole('button', { name: '모집 마감', exact: true }).click()
    await expect(hostPage.getByText('시간 입력 중')).toBeVisible()
    await expect(availabilityRequests(event.eventId)).resolves.toBe(4)
  } finally { await hostContext.close(); await guestContext.close() }
})

test('only one of two stale final vacancy pages can accept the last place', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '마지막 자리 방장', role: 'member' })
  const first = await seedAdditionalReadyBrowserMember({ displayName: '첫 번째 동시 참가자', role: 'member' })
  const second = await seedAdditionalReadyBrowserMember({ displayName: '두 번째 동시 참가자', role: 'member' })
  if (!host.member.id || !first.member.id || !second.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id)
  const firstContext = await browser.newContext()
  const secondContext = await browser.newContext()
  try {
    const firstPage = await firstContext.newPage()
    const secondPage = await secondContext.newPage()
    await applySessionCookie({ cookie: first.cookie, page: firstPage })
    await applySessionCookie({ cookie: second.cookie, page: secondPage })
    await Promise.all([
      firstPage.goto(`/parties/${event.eventId}`),
      secondPage.goto(`/parties/${event.eventId}`),
    ])
    await Promise.all([
      firstPage.getByRole('button', { name: '이 시간에 동의하고 참가' }).click(),
      secondPage.getByRole('button', { name: '이 시간에 동의하고 참가' }).click(),
    ])
    const firstDialog = firstPage.getByRole('dialog', { name: '이 시간에 동의하고 참가' })
    const secondDialog = secondPage.getByRole('dialog', { name: '이 시간에 동의하고 참가' })
    await Promise.all([
      firstDialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click(),
      secondDialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click(),
    ])
    await expect.poll(() => activeParticipantCount(event.eventId)).toBe(2)
    await expect.poll(() => finalSnapshot(event.eventId, event.proposalId)).toEqual({ agrees: 2, final: true, reminders: 2 })
    const winnerMemberId = await addedParticipantMemberId(event.eventId, host.member.id)
    const winnerPage = winnerMemberId === first.member.id ? firstPage : secondPage
    const loserDialog = winnerMemberId === first.member.id ? secondDialog : firstDialog
    await expect(winnerPage.getByText('2/2명 · 최소 1명')).toBeVisible()
    await expect(loserDialog.getByRole('alert')).toContainText('최신 상태를 확인한 뒤 다시 시도하십시오.')
  } finally {
    await firstContext.close()
    await secondContext.close()
  }
})

test('a lost final acceptance response retains the displayed proposal and retries once without duplicate participation', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '수락 재시도 방장', role: 'member' })
  const invited = await seedAdditionalReadyBrowserMember({ displayName: '수락 재시도 참가자', role: 'member' })
  if (!host.member.id || !invited.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id)
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    const bodies: string[] = []
    await applySessionCookie({ cookie: invited.cookie, page })
    page.on('request', (request) => {
      if (request.method() === 'POST') bodies.push(request.postData() ?? '')
    })
    await page.goto(`/parties/${event.eventId}`)
    await page.getByRole('button', { name: '이 시간에 동의하고 참가' }).click()
    const dialog = page.getByRole('dialog', { name: '이 시간에 동의하고 참가' })
    let releaseLostResponse: (() => void) | undefined
    const responseHeld = new Promise<void>((resolve) => { releaseLostResponse = resolve })
    const loseResponse = async (route: import('@playwright/test').Route) => {
      if (route.request().method() !== 'POST') return route.continue()
      await route.fetch()
      await responseHeld
      await route.abort('failed')
      await page.unroute('**/*', loseResponse)
    }
    await page.route('**/*', loseResponse)
    await dialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click()
    await expect(dialog.getByRole('button', { name: '처리 중' })).toBeDisabled()
    expect(bodies).toHaveLength(1)
    releaseLostResponse?.()
    await expect(dialog.getByRole('alert')).toContainText('네트워크 연결을 확인한 뒤 다시 시도하십시오.')
    await expect(dialog).toBeVisible()
    await expect(activeParticipantCount(event.eventId)).resolves.toBe(2)
    await dialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click()
    await expect(page.getByText('2/2명 · 최소 1명')).toBeVisible()
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toBe(bodies[0])
    await expect.poll(() => finalSnapshot(event.eventId, event.proposalId)).toEqual({ agrees: 2, final: true, reminders: 2 })
  } finally {
    await context.close()
  }
})

test('UTC and Los Angeles browsers show the same overnight Korean start and end dates', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '밤샘 일정 방장', role: 'member' })
  const invited = await seedAdditionalReadyBrowserMember({ displayName: '밤샘 일정 참가자', role: 'member' })
  if (!host.member.id || !invited.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id, {
    endsAt: '2099-11-07T16:30:00.000Z',
    startsAt: '2099-11-07T14:30:00.000Z',
  })
  for (const timezoneId of ['UTC', 'America/Los_Angeles']) {
    const context = await browser.newContext({ timezoneId })
    try {
      const page = await context.newPage()
      await applySessionCookie({ cookie: invited.cookie, page })
      await page.goto(`/parties/${event.eventId}`)
      await expect(page.getByText('2099년 11월 7일 토 23:30 (한국 시간)', { exact: true })).toBeVisible()
      await expect(page.getByText('2099년 11월 8일 일 01:30 (한국 시간)', { exact: true })).toBeVisible()
    } finally {
      await context.close()
    }
  }
})

test('a stale displayed final proposal is rejected in its dialog, keeps focus, and requires a refresh', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '최신 제안 방장', role: 'member' })
  const invited = await seedAdditionalReadyBrowserMember({ displayName: '오래된 제안 참가자', role: 'member' })
  if (!host.member.id || !invited.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id)
  const context = await browser.newContext({ viewport: { width: 360, height: 844 }, timezoneId: 'UTC' })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: invited.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    const accept = page.getByRole('button', { name: '이 시간에 동의하고 참가' })
    await expect(accept).toBeEnabled()
    await accept.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: '이 시간에 동의하고 참가' })
    await expect(dialog).toContainText('시작 2099년 11월 7일 토 21:00 (한국 시간)')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(accept).toBeFocused()
    await replaceCurrentFinalProposal(event.eventId)
    await page.getByRole('button', { name: '이 시간에 동의하고 참가' }).click()
    await dialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click()
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('alert')).toContainText('최신 상태')
    await expect(activeParticipantCount(event.eventId)).resolves.toBe(1)
  } finally {
    await context.close()
  }
})

test('final vacancy detail survives direct SSR access and reload, then returns through client navigation', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '경로 방장', role: 'member' })
  const invited = await seedAdditionalReadyBrowserMember({ displayName: '경로 미참가자', role: 'member' })
  if (!host.member.id || !invited.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id)
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: invited.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    await expect(page.getByRole('heading', { name: '확정 충원 브라우저 게임', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '이 시간에 동의하고 참가' })).toBeVisible()
    await page.reload()
    await expect(page.getByText('시간이 정해졌습니다.')).toBeVisible()
    await page.getByRole('link', { name: '모집 목록으로' }).click()
    await expect(page).toHaveURL('/parties')
    await page.getByRole('link', { name: '확정 충원 브라우저 게임', exact: true }).click()
    await expect(page).toHaveURL(`/parties/${event.eventId}`)
    await expect(page.getByRole('button', { name: '이 시간에 동의하고 참가' })).toBeVisible()
  } finally {
    await context.close()
  }
})

test('invited nonparticipant sees the exact final time, accepts it once, and full recruitment closes without changing time', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '확정 방장', role: 'member' })
  const invited = await seedAdditionalReadyBrowserMember({ displayName: '새 참가자', role: 'member' })
  if (!host.member.id || !invited.member.id) throw new Error('Members are required.')
  const event = await seedFinalEvent(host.member.id)
  const context = await browser.newContext({ timezoneId: 'America/Los_Angeles', viewport: { width: 360, height: 844 } })
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: invited.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    await expect(page.getByText('2099년 11월 7일 토 21:00 (한국 시간)', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '이 시간에 동의하고 참가' })).toBeEnabled()
    if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ fullPage: true, path: '/private/tmp/t11-visual/final-refill-detail-360.png' })
    await expect(page.getByRole('link', { name: '확정 일정 보기' })).toHaveCount(0)
    await page.getByRole('button', { name: '이 시간에 동의하고 참가' }).click()
    const dialog = page.getByRole('dialog', { name: '이 시간에 동의하고 참가' })
    await expect(dialog).toContainText('2099년 11월 7일 토 21:00 (한국 시간)')
    if (process.env.CAPTURE_UI_EVIDENCE === 'true') await page.screenshot({ fullPage: true, path: '/private/tmp/t11-visual/final-refill-accept-dialog-360.png' })
    await dialog.getByRole('button', { name: '이 시간에 동의하고 참가', exact: true }).click()
    await expect(page.getByText('2/2명 · 최소 1명')).toBeVisible()
    await expect(page.getByText('추가 모집')).toHaveCount(0)
    await expect(finalSnapshot(event.eventId, event.proposalId)).resolves.toEqual({ agrees: 2, final: true, reminders: 2 })
  } finally { await context.close() }
})

async function seedAvailabilityEvent(hostMemberId: string, guestMemberId: string): Promise<{ readonly eventId: string }> {
  const eventId = randomUUID(); const roundId = randomUUID()
  const client = new Client({ connectionString }); await client.connect()
  try {
    await seedGame(client, 990111, '재모집 브라우저 게임')
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id) VALUES ($1,990111,$2,1,2,60,'week','2099-11-01T15:00:00.000Z','2099-11-08T15:00:00.000Z','closed','availability',$3)`, [eventId, hostMemberId, roundId])
    await client.query('INSERT INTO availability_rounds (id,event_id,deadline_at) VALUES ($1,$2,$3)', [roundId, eventId, '2099-11-05T15:00:00.000Z'])
    for (const memberId of [hostMemberId, guestMemberId]) await client.query('INSERT INTO event_participations (event_id,member_id) VALUES ($1,$2)', [eventId, memberId])
    await client.query(`INSERT INTO notification_outbox (kind,payload_version,payload,semantic_key,recipient_key,scheduled_at,next_attempt_at,expires_at,state) SELECT 'availability-request.v1',1,jsonb_build_object('roundId',$1::uuid,'participationId',id),'round:' || $1::uuid::text || ':participation:' || id,'member:' || member_id,now(),now(),now()+interval '1 day','scheduled' FROM event_participations WHERE event_id=$2`, [roundId, eventId])
  } finally { await client.end() }
  return { eventId }
}

async function seedFinalEvent(hostMemberId: string, times = { startsAt: '2099-11-07T12:00:00.000Z', endsAt: '2099-11-07T14:00:00.000Z' }): Promise<{ readonly eventId: string; readonly proposalId: string }> {
  const eventId = randomUUID(); const proposalId = randomUUID(); const participationId = randomUUID(); const roundId = randomUUID()
  const client = new Client({ connectionString }); await client.connect()
  try {
    await seedGame(client, 990112, '확정 충원 브라우저 게임')
    await client.query(`INSERT INTO events (id,game_app_id,host_member_id,minimum,capacity,duration_minutes,period_kind,period_starts_at,period_ends_at,recruitment_status,phase,current_proposal_id) VALUES ($1,990112,$2,1,2,120,'week','2099-11-01T15:00:00.000Z','2099-11-08T15:00:00.000Z','open','final',$3)`, [eventId, hostMemberId, proposalId])
    await client.query('INSERT INTO event_participations (id,event_id,member_id) VALUES ($1,$2,$3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO availability_rounds (id,event_id,deadline_at,closed_at) VALUES ($1,$2,'2099-11-06T12:00:00.000Z',now())", [roundId, eventId])
    await client.query("INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status,resolved_at) VALUES ($1,$2,$3,$4,$5,$6,'2099-11-06T12:00:00.000Z','final',now())", [proposalId, eventId, roundId, participationId, times.startsAt, times.endsAt])
    await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [proposalId, participationId])
  } finally { await client.end() }
  return { eventId, proposalId }
}

async function seedGame(client: Client, appId: number, name: string): Promise<void> {
  await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
  await client.query('INSERT INTO steam_games (app_id,name,image_url) VALUES ($1,$2,NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', [appId, name])
}

async function availabilityRequests(eventId: string): Promise<number> {
  const client = new Client({ connectionString }); await client.connect()
  try { return Number((await client.query<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='availability-request.v1' AND (payload::jsonb->>'roundId') IN (SELECT id::text FROM availability_rounds WHERE event_id=$1)", [eventId])).rows[0]?.count ?? 0) } finally { await client.end() }
}

async function finalSnapshot(eventId: string, proposalId: string): Promise<{ readonly agrees: number; readonly final: boolean; readonly reminders: number }> {
  const client = new Client({ connectionString }); await client.connect()
  try {
    const row = (await client.query<{ readonly agrees: string; readonly final: boolean; readonly reminders: string }>(`SELECT (SELECT count(*) FROM proposal_responses WHERE proposal_id=$2 AND answer='agree') AS agrees,(SELECT phase='final' FROM events WHERE id=$1) AS final,(SELECT count(*) FROM notification_outbox WHERE kind='schedule-reminder.v1' AND (payload::jsonb->>'eventId')=$1::text) AS reminders`, [eventId, proposalId])).rows[0]
    return { agrees: Number(row?.agrees ?? 0), final: Boolean(row?.final), reminders: Number(row?.reminders ?? 0) }
  } finally { await client.end() }
}

async function activeParticipantCount(eventId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    return Number((await client.query<{ readonly count: string }>('SELECT count(*) FROM event_participations WHERE event_id=$1 AND left_at IS NULL', [eventId])).rows[0]?.count ?? 0)
  } finally { await client.end() }
}

async function addedParticipantMemberId(eventId: string, hostMemberId: string): Promise<string> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const row = (await client.query<{ readonly memberId: string }>('SELECT member_id AS "memberId" FROM event_participations WHERE event_id=$1 AND left_at IS NULL AND member_id <> $2', [eventId, hostMemberId])).rows[0]
    if (!row) throw new Error('The last-place winner is missing.')
    return row.memberId
  } finally { await client.end() }
}

async function replaceCurrentFinalProposal(eventId: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const current = (await client.query<{ readonly id: string; readonly sourceRoundId: string | null; readonly hostParticipationId: string }>(`SELECT p.id,p.source_round_id AS "sourceRoundId",host.id AS "hostParticipationId"
      FROM events e
      JOIN event_schedule_proposals p ON p.id=e.current_proposal_id
      JOIN event_participations host ON host.event_id=e.id AND host.member_id=e.host_member_id AND host.left_at IS NULL
      WHERE e.id=$1`, [eventId])).rows[0]
    if (!current) throw new Error('Current final proposal is required.')
    const proposalId = randomUUID()
    await client.query("UPDATE event_schedule_proposals SET status='cancelled',resolved_at=now() WHERE id=$1", [current.id])
    await client.query(`INSERT INTO event_schedule_proposals (id,event_id,source_round_id,proposer_participation_id,starts_at,ends_at,deadline_at,status,resolved_at)
      VALUES ($1,$2,$3,$4,'2099-11-07T13:00:00.000Z','2099-11-07T15:00:00.000Z','2099-11-06T13:00:00.000Z','final',now())`, [proposalId, eventId, current.sourceRoundId, current.hostParticipationId])
    await client.query("INSERT INTO proposal_responses (proposal_id,participation_id,answer) VALUES ($1,$2,'agree')", [proposalId, current.hostParticipationId])
    await client.query('UPDATE events SET current_proposal_id=$2 WHERE id=$1', [eventId, proposalId])
  } finally { await client.end() }
}
