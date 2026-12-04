import { setKstDateTime } from './input-form-helpers'
import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalReadyBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const connectionString = testDatabaseUrl
const startsAt = '2099-11-06T12:00:00.000Z'
const endsAt = '2099-11-06T15:00:00.000Z'

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

test('weekly common slots reserve the full play duration and preview the chosen start without sending', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '시작 후보 검증 방장', role: 'member' })
  const event = await seedSubmittedEvent(host.member.id!, [])
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  const week = page.getByRole('table', { name: '전원 공통 주간 시간표' })
  await expect(week.getByRole('button')).toHaveCount(3)
  await expect(week.getByRole('button', { name: '2099-11-06 22:30 시작' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '초안 저장' })).toHaveCount(0)
  const slot = week.getByRole('button', { name: '2099-11-06 21:30 시작' })
  await expect(slot).toBeEnabled()
  await slot.focus()
  await page.keyboard.press('Enter')
  const confirmation = page.getByRole('dialog', { name: '이 시간으로 제안하시겠습니까?' })
  await expect(confirmation).toContainText('23:30')
  await page.keyboard.press('Escape')
  await expect(slot).toBeFocused()
  await expect(proposalCount(event.eventId)).resolves.toBe(0)
})

test('common week shows multiple dates, previews Sunday across midnight, and lets guests inspect only', async ({ page, browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '주간 시간표 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '주간 시간표 참가자', role: 'member' })
  const event = await seedSubmittedEvent(host.member.id!, [guest.member.id!])
  const db = new Client({ connectionString })
  await db.connect()
  try {
    await db.query("UPDATE events SET period_kind='month', period_starts_at='2099-10-31T15:00Z', period_ends_at='2099-11-30T15:00Z' WHERE id=$1", [event.eventId])
    for (const [start, end] of [
      ['2099-11-03T18:00+09:00', '2099-11-03T21:30+09:00'],
      ['2099-11-05T19:30+09:00', '2099-11-05T23:00+09:00'],
      ['2099-11-08T23:00+09:00', '2099-11-09T02:00+09:00'],
    ]) {
      await db.query("INSERT INTO availability_ranges (response_id, kind, starts_at, ends_at) SELECT id, 'submitted', $2, $3 FROM availability_responses WHERE round_id=$1", [event.roundId, start, end])
    }
  } finally { await db.end() }
  await page.clock.setFixedTime(new Date('2099-11-01T10:00:00+09:00'))
  const path = '/parties/' + event.eventId + '/availability'
  await applySessionCookie({ cookie: host.cookie, page })
  await page.goto(path)
  const board = page.getByRole('region', { name: '전원 공통 시간' })
  const lateStart = board.getByRole('button', { name: '2099-11-08 23:30 시작' })
  await expect(lateStart).toBeEnabled()
  const capture = process.env.CAPTURE_COMMON_WEEK === 'true'
  const evidence = 'docs/notes/issue-9-proposal-consent/findings/'
  if (capture) await board.screenshot({ path: evidence + 'common-week-desktop.png' })
  await lateStart.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('11월 8일')
  await expect(dialog).toContainText('11월 9일')
  await expect(dialog).toContainText('01:30')
  if (capture) await dialog.screenshot({ path: evidence + 'common-week-confirm.png' })
  await dialog.getByRole('button', { name: '다시 선택' }).click()
  await page.getByRole('button', { name: '다음 공통 시간 주' }).click()
  await expect(board.getByRole('button', { name: '2099-11-09 00:00 시작' })).toBeEnabled()
  await page.setViewportSize({ width: 360, height: 844 })
  await page.getByRole('button', { name: '이전 공통 시간 주' }).click()
  await lateStart.scrollIntoViewIfNeeded()
  await expect(lateStart).toBeInViewport()
  const touch = await lateStart.boundingBox()
  expect(touch?.width).toBeGreaterThanOrEqual(44)
  expect(touch?.height).toBeGreaterThanOrEqual(44)
  await expect(page.locator('body').evaluate(body => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  if (capture) await board.screenshot({ path: evidence + 'common-week-mobile.png' })

  const guestPage = await browser.newPage()
  try {
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(path)
    await guestPage.getByRole('button', { name: '2099-11-08 23:30 시작' }).click()
    const preview = guestPage.getByRole('dialog', { name: '공통 시간 확인' })
    await expect(preview).toContainText('01:30')
    await expect(preview.getByRole('button', { name: '일정 제안' })).toHaveCount(0)
    await preview.getByRole('button', { name: '닫기' }).click()
    await expect(proposalCount(event.eventId)).resolves.toBe(0)
  } finally { await guestPage.close() }
})

test('UTC and Los Angeles hosts persist the same KST proposal start, end, and changed deadline', async ({ browser }) => {
  for (const timezoneId of ['UTC', 'America/Los_Angeles']) {
    const host = await seedReadyBrowserMember({ displayName: `${timezoneId} 시간대 방장`, role: 'member' })
    const guest = await seedAdditionalReadyBrowserMember({ displayName: `${timezoneId} 시간대 참가자`, role: 'member' })
    if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
    const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
    const context = await browser.newContext({ timezoneId })
    try {
      const page = await context.newPage()
      await applySessionCookie({ cookie: host.cookie, page })
      const proposalId = await createProposal(page, event, '2099-11-06T21:00')
      await page.getByRole('button', { name: '응답 기한 변경' }).click()
      const dialog = page.getByRole('dialog', { name: '응답 기한 변경' })
      await setKstDateTime(page, { date: '새 기한 (한국 시간) 날짜', time: '새 기한 (한국 시간) 시각' }, '2099-11-06T20:30')
      await dialog.getByRole('button', { name: '기한 변경' }).click()
      await expect(dialog).toBeHidden()
      await expect(proposalTimes(proposalId)).resolves.toEqual({
        deadlineAt: '2099-11-06T11:30:00.000Z',
        endsAt: '2099-11-06T14:00:00.000Z',
        startsAt: '2099-11-06T12:00:00.000Z',
      })
    } finally { await context.close() }
  }
})

test('host proposes a common KST window and all current participants agree into the final screen', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '제안 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '동의 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const hostContext = await browser.newContext({ timezoneId: 'UTC' })
  const guestContext = await browser.newContext({ timezoneId: 'America/Los_Angeles' })
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await hostPage.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    await expect(hostPage.getByRole('heading', { name: '전원 공통 시간' })).toBeVisible()
    await hostPage.getByRole('button', { name: '2099-11-06 21:00 시작' }).click()
    const dialog = hostPage.getByRole('dialog', { name: '이 시간으로 제안하시겠습니까?' })
    await expect(dialog).toContainText('방장의 동의가 함께 기록됩니다')
    await dialog.getByRole('button', { name: '일정 제안' }).click()
    await expect(hostPage).toHaveURL(new RegExp(`/parties/${event.eventId}/proposals/`))
    await expect(hostPage.getByRole('heading', { name: '이 시간에 동의했습니다' })).toBeVisible()
    const roster = hostPage.getByRole('list', { name: '참가자별 응답' })
    await expect(roster.getByRole('listitem').filter({ hasText: '제안 방장' })).toContainText('동의')
    await expect(roster.getByRole('listitem').filter({ hasText: '동의 참가자' })).toContainText('미응답')
    if (process.env.PROPOSAL_ROSTER_EVIDENCE) {
      await hostPage.setViewportSize({ width: 800, height: 1100 })
      const first = (await hostPage.locator('main > :first-child').boundingBox())!
      const last = (await roster.boundingBox())!
      await hostPage.screenshot({ path: process.env.PROPOSAL_ROSTER_EVIDENCE, clip: { x: first.x, y: first.y, width: first.width, height: last.y + last.height - first.y + 12 } })
    }
    const proposalId = proposalIdFrom(hostPage.url())
    await guestPage.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await guestPage.getByRole('button', { name: '동의' }).click()
    await expect(guestPage.getByRole('heading', { name: '시간이 정해졌습니다' })).toBeVisible()
    await expect(guestPage.getByText('현재 참가자 전원이 동의했습니다.')).toBeVisible()
    await hostPage.getByRole('button', { name: '현황 새로고침' }).click()
    await expect(hostPage.getByRole('heading', { name: '시간이 정해졌습니다' })).toBeVisible()
    await expect(roster.locator('[data-answer="agree"]')).toHaveCount(2)
  } finally { await hostContext.close(); await guestContext.close() }
})

test('an already agreed participant re-coordinates a pending three-person proposal into a usable new availability round', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '재조율 방장', role: 'member' })
  const agreedGuest = await seedAdditionalReadyBrowserMember({ displayName: '동의한 재조율 참가자', role: 'member' })
  const waitingGuest = await seedAdditionalReadyBrowserMember({ displayName: '미응답 재조율 참가자', role: 'member' })
  if (!host.member.id || !agreedGuest.member.id || !waitingGuest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [agreedGuest.member.id, waitingGuest.member.id])
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    const proposalId = await createProposal(page, event)
    await applySessionCookie({ cookie: agreedGuest.cookie, page })
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await page.getByRole('button', { name: '동의' }).click()
    await expect(page.getByRole('heading', { name: '이 시간에 동의했습니다' })).toBeVisible()
    await page.getByRole('button', { name: '가능한 시간 다시 받기' }).click()
    await page.getByRole('dialog', { name: '가능한 시간을 다시 받으시겠습니까?' }).getByRole('button', { name: '재조율하기' }).click()
    await expect(page).toHaveURL(new RegExp(`/parties/${event.eventId}/availability[?]roundId=`))
    await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
    await expect(page.getByRole('button', { name: '초안 저장' })).toBeEnabled()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expect(page.getByRole('heading', { name: '종료 당시 응답' })).toBeVisible()
    const roster = page.getByRole('list', { name: '참가자별 응답' })
    await expect(roster.getByRole('listitem').filter({ hasText: '동의한 재조율 참가자' })).toContainText('거절')
    await expect(roster.getByRole('listitem').filter({ hasText: '미응답 재조율 참가자' })).toContainText('미응답')
    await expectProposalMutationActionsAbsent(page)
  } finally { await context.close() }
})

test('blocked hydration keeps proposal mutations disabled while hydrated UI enables them and remains usable at 360px', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '모바일 제안 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '모바일 제안 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const context = await browser.newContext({ timezoneId: 'America/Los_Angeles', viewport: { width: 360, height: 844 } })
  const blockedContext = await browser.newContext({ timezoneId: 'America/Los_Angeles', viewport: { width: 360, height: 844 } })
  try {
    const blockedPage = await blockedContext.newPage()
    await blockedPage.route('**/*', async (route) => {
      if (route.request().resourceType() === 'script') await route.abort()
      else await route.continue()
    })
    await applySessionCookie({ cookie: host.cookie, page: blockedPage })
    await blockedPage.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`, { waitUntil: 'domcontentloaded' })
    await expect(blockedPage.getByRole('button', { name: '2099-11-06 21:00 시작' })).toBeDisabled()

    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    await expect(page.getByRole('button', { name: '2099-11-06 21:00 시작' })).toBeEnabled()
    await createProposal(page, event)
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    await expect(page.getByText('2099년 11월 6일 금 21:00 (한국 시간)', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '가능한 시간 다시 받기' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: '가능한 시간을 다시 받으시겠습니까?' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByRole('heading', { name: '이 시간에 동의했습니다' })).toBeVisible()
  } finally { await context.close(); await blockedContext.close() }
})

test('nonparticipant and departed participant proposal URLs are forbidden and expose no mutation actions', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '권한 제안 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '떠난 제안 참가자', role: 'member' })
  const outsider = await seedAdditionalReadyBrowserMember({ displayName: '비참가 제안 사용자', role: 'member' })
  if (!host.member.id || !guest.member.id || !outsider.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    const proposalId = await createProposal(page, event)
    await applySessionCookie({ cookie: outsider.cookie, page })
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expectForbiddenProposal(page)

    await applySessionCookie({ cookie: guest.cookie, page })
    await page.goto(`/parties/${event.eventId}`)
    await page.getByRole('button', { name: '참가 취소' }).click()
    await page.getByRole('dialog', { name: '참가 취소' }).getByRole('button', { name: '참가 취소', exact: true }).click()
    await expect(page.getByText('지금 할 수 있는 모집 작업이 없습니다. 최신 상태를 확인하십시오.')).toBeVisible()
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expectForbiddenProposal(page)
  } finally { await context.close() }
})

test('an expired proposal never enables agreement and retains explicit re-coordination recovery', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '만료 제안 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '만료 제안 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    const proposalId = await createProposal(page, event)
    await setProposalDeadline(proposalId, '2001-01-01T00:00:00.000Z')
    await applySessionCookie({ cookie: guest.cookie, page })
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expect(page.getByText('응답 기한이 지났습니다. 자동으로 동의 처리하지 않았습니다.')).toBeVisible()
    await expect(page.getByRole('button', { name: '동의' })).toBeDisabled()
    await expect(page.getByRole('button', { name: '거절하고 재조율' })).toBeEnabled()
  } finally { await context.close() }
})

test('host deadline extension finalizes after an unresponsive participant leaves an expired proposal', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '연장 확정 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '탈퇴 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const hostContext = await browser.newContext()
  const guestContext = await browser.newContext()
  try {
    const hostPage = await hostContext.newPage()
    const guestPage = await guestContext.newPage()
    await applySessionCookie({ cookie: host.cookie, page: hostPage })
    const proposalId = await createProposal(hostPage, event)
    await setProposalDeadline(proposalId, '2001-01-01T00:00:00.000Z')
    await hostPage.reload()
    await expect(hostPage.getByText('응답 기한이 지났습니다. 자동으로 동의 처리하지 않았습니다.')).toBeVisible()
    await applySessionCookie({ cookie: guest.cookie, page: guestPage })
    await guestPage.goto(`/parties/${event.eventId}`)
    await guestPage.getByRole('button', { name: '참가 취소' }).click()
    await guestPage.getByRole('dialog', { name: '참가 취소' }).getByRole('button', { name: '참가 취소' }).click()
    await expect.poll(() => proposalStatus(proposalId)).toBe('pending')
    await hostPage.reload()
    await hostPage.getByRole('button', { name: '응답 기한 변경' }).click()
    const dialog = hostPage.getByRole('dialog', { name: '응답 기한 변경' })
    await setKstDateTime(hostPage, { date: '새 기한 (한국 시간) 날짜', time: '새 기한 (한국 시간) 시각' }, '2099-11-06T20:30')
    await dialog.getByRole('button', { name: '기한 변경' }).click()
    await expect(hostPage.getByRole('heading', { name: '시간이 정해졌습니다' })).toBeVisible()
    await expect(proposalStatus(proposalId)).resolves.toBe('final')
  } finally { await hostContext.close(); await guestContext.close() }
})

test('a lost proposal response retains the dialog and retries the identical command without duplicate records', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '재시도 제안 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '재시도 제안 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    const bodies: string[] = []
    await applySessionCookie({ cookie: host.cookie, page })
    page.on('request', (request) => { if (request.method() === 'POST') bodies.push(request.postData() ?? '') })
    await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
    await page.getByRole('button', { name: '2099-11-06 21:00 시작' }).click()
    const loseResponse = async (route: import('@playwright/test').Route) => {
      if (route.request().method() !== 'POST') return route.continue()
      await route.fetch()
      await route.abort('failed')
      await page.unroute('**/*', loseResponse)
    }
    await page.route('**/*', loseResponse)
    const dialog = page.getByRole('dialog', { name: '이 시간으로 제안하시겠습니까?' })
    await dialog.getByRole('button', { name: '일정 제안' }).click()
    await expect(page.getByRole('alert')).toContainText('네트워크 연결을 확인한 뒤 같은 요청으로 다시 시도하십시오.')
    await expect(dialog).toBeVisible()
    await expect(proposalCount(event.eventId)).resolves.toBe(1)
    await dialog.getByRole('button', { name: '일정 제안' }).click()
    await expect(page).toHaveURL(new RegExp(`/parties/${event.eventId}/proposals/`))
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toBe(bodies[0])
    await expect(proposalCount(event.eventId)).resolves.toBe(1)
    await expect(proposalAgreeCount(event.eventId)).resolves.toBe(1)
    await expect(proposalOutboxCount(event.eventId)).resolves.toBe(1)
  } finally { await context.close() }
})

test('actual host cancellation makes both pending and final proposal links terminal with no response action', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '취소 링크 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '취소 링크 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    for (const final of [false, true]) {
      const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
      const proposalId = await createProposal(page, event)
      if (final) {
        await applySessionCookie({ cookie: guest.cookie, page })
        await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
        await page.getByRole('button', { name: '동의' }).click()
        await expect(page.getByRole('heading', { name: '시간이 정해졌습니다' })).toBeVisible()
        await applySessionCookie({ cookie: host.cookie, page })
      }
      await page.goto(`/parties/${event.eventId}`)
      const progress = page.getByRole('list', { name: '일정 조율' })
      await expect(progress.getByRole('listitem').first()).toHaveText('조율 전')
      await expect(progress.locator('[aria-current="step"]')).toHaveText(final ? '일정 확정' : '일정 동의 중')
      await page.getByRole('button', { name: '전체 취소', exact: true }).click()
      await page.getByRole('dialog', { name: '전체 취소' }).getByRole('button', { name: '전체 취소', exact: true }).click()
      await expect(page.getByText('이 모집은 전체 취소되었습니다. 새 참가나 시간 입력은 할 수 없습니다.')).toBeVisible()
      await expect(progress).toHaveCount(0)
      await expect(page.locator('.party-progress-cancelled')).toHaveText('전체 취소')
      await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
      await expect(page.getByRole('heading', { name: '이 약속은 취소되었습니다' })).toBeVisible()
      await expectProposalMutationActionsAbsent(page)
      await expect(page.getByRole('link', { name: '모집으로 돌아가기' })).toBeVisible()
    }
  } finally { await context.close() }
})

test('proposal route supports direct SSR access, reload, and client navigation', async ({ browser }) => {
  const host = await seedReadyBrowserMember({ displayName: '경로 확인 방장', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '경로 확인 참가자', role: 'member' })
  if (!host.member.id || !guest.member.id) throw new Error('Members are required.')
  const event = await seedSubmittedEvent(host.member.id, [guest.member.id])
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    await applySessionCookie({ cookie: host.cookie, page })
    const proposalId = await createProposal(page, event)
    await applySessionCookie({ cookie: guest.cookie, page })
    await page.goto(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expect(page.getByRole('heading', { name: '이 시간에 동의하십니까?' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: '이 시간에 동의하십니까?' })).toBeVisible()
    await page.goto(`/parties/${event.eventId}`)
    await expect(page.getByRole('link', { name: '제안된 일정 확인' })).toHaveAttribute('href', `/parties/${event.eventId}/proposals/${proposalId}`)
    await page.goto('/me/parties')
    await page.getByRole('link', { name: '제안된 일정 확인' }).click()
    await expect(page).toHaveURL(`/parties/${event.eventId}/proposals/${proposalId}`)
    await expect(page.getByRole('heading', { name: '이 시간에 동의하십니까?' })).toBeVisible()
  } finally { await context.close() }
})

test('personal tasks track the current member, deadlines and concurrent transfer in both party views', async ({ page }) => {
  const host = await seedReadyBrowserMember({ displayName: '별빛', role: 'member' })
  const guest = await seedAdditionalReadyBrowserMember({ displayName: '보리', role: 'member' })
  const outsider = await seedAdditionalReadyBrowserMember({ displayName: '달빛', role: 'member' })
  const event = await seedSubmittedEvent(host.member.id!, [guest.member.id!])
  const detail = `/parties/${event.eventId}`
  const tasks = page.getByRole('region', { name: '내가 할 일' })
  const db = new Client({ connectionString })
  await db.connect()
  const checkBoth = async (labels: string[]) => {
    for (const path of [detail, '/me/parties']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(tasks).toHaveCount(labels.length ? 1 : 0)
      if (labels.length) {
        await expect(tasks.getByRole('link')).toHaveCount(labels.length)
        for (const name of labels) await expect(tasks.getByRole('link', { name, exact: true })).toBeVisible()
      }
    }
  }
  try {
    await applySessionCookie({ cookie: host.cookie, page })
    await checkBoth(['공통 시간 확인'])
    const capture = process.env.CAPTURE_MEMBER_ACTIONS === 'true'
    const evidence = 'docs/notes/issue-147-party-presentation/findings/'
    if (capture) await page.locator('.party-card').screenshot({ path: evidence + 'member-action-list.png' })
    await tasks.getByRole('link').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('table', { name: '전원 공통 주간 시간표' })).toBeVisible()
    expect(await proposalCount(event.eventId)).toBe(0)
    await applySessionCookie({ cookie: outsider.cookie, page })
    await checkBoth([])
    await applySessionCookie({ cookie: guest.cookie, page })
    await checkBoth([])
    await db.query('UPDATE availability_responses SET submitted_at=NULL WHERE round_id=$1 AND participation_id IN (SELECT id FROM event_participations WHERE member_id=$2)', [event.roundId, guest.member.id])
    const transfer = await db.query<{ id: string }>(`INSERT INTO event_host_transfers (event_id,from_member_id,to_participation_id)
      SELECT event_id,$2,id FROM event_participations WHERE event_id=$1 AND member_id=$3 RETURNING id`, [event.eventId, host.member.id, guest.member.id])
    await page.setViewportSize({ width: 360, height: 800 })
    await checkBoth(['가능한 시간 입력', '방장 양도 요청 확인'])
    await page.goto(detail)
    await expect(page.locator('body').evaluate(body => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
    if (capture) {
      await tasks.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
      await page.screenshot({ path: evidence + 'member-action-detail-mobile.png' })
    }
    await tasks.getByRole('link', { name: '방장 양도 요청 확인' }).click()
    await expect(page).toHaveURL(detail + '/transfers/' + transfer.rows[0]!.id)
    await expect(page.getByRole('button', { name: '방장 맡기' })).toBeEnabled()
    await db.query("UPDATE availability_rounds SET deadline_at=now()-interval '1 minute' WHERE id=$1", [event.roundId])
    await checkBoth(['방장 양도 요청 확인'])
    await applySessionCookie({ cookie: host.cookie, page })
    await checkBoth(['입력 기한 변경'])
    await tasks.getByRole('link').click()
    await expect(page.getByRole('button', { name: '기한 변경' })).toBeVisible()
  } finally { await db.end() }
})

async function createProposal(page: import('@playwright/test').Page, event: { readonly eventId: string; readonly roundId: string }, startAt?: string): Promise<string> {
  await page.goto(`/parties/${event.eventId}/availability?roundId=${event.roundId}`)
  await page.getByRole('button', { name: (startAt ?? '2099-11-06T21:00').replace('T', ' ') + ' 시작' }).click()
  await page.getByRole('dialog', { name: '이 시간으로 제안하시겠습니까?' }).getByRole('button', { name: '일정 제안' }).click()
  await expect(page).toHaveURL(new RegExp(`/parties/${event.eventId}/proposals/`))
  return proposalIdFrom(page.url())
}

function proposalIdFrom(url: string): string {
  const value = /\/proposals\/([0-9a-f-]{36})/.exec(url)?.[1]
  if (!value) throw new Error(`Proposal URL is missing an id: ${url}`)
  return value
}

async function seedSubmittedEvent(hostMemberId: string, guestMemberIds: readonly string[]): Promise<{ readonly eventId: string; readonly roundId: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (990090, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', ['일정 제안 브라우저 게임'])
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 990090, $2, 1, $3, 120, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'closed', 'availability', $4)`, [eventId, hostMemberId, guestMemberIds.length + 1, roundId])
    await client.query('INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, $3)', [roundId, eventId, '2099-11-05T15:00:00.000Z'])
    for (const memberId of [hostMemberId, ...guestMemberIds]) {
      const participationId = randomUUID()
      const responseId = randomUUID()
      await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, memberId])
      await client.query('INSERT INTO availability_responses (id, round_id, participation_id, submitted_at) VALUES ($1, $2, $3, now())', [responseId, roundId, participationId])
      await client.query("INSERT INTO availability_ranges (response_id, kind, starts_at, ends_at) VALUES ($1, 'draft', $2, $3), ($1, 'submitted', $2, $3)", [responseId, startsAt, endsAt])
    }
  } finally { await client.end() }
  return { eventId, roundId }
}

async function setProposalDeadline(proposalId: string, deadlineAt: string): Promise<void> {
  const client = new Client({ connectionString })
  await client.connect()
  try { await client.query('UPDATE event_schedule_proposals SET deadline_at=$2 WHERE id=$1', [proposalId, deadlineAt]) } finally { await client.end() }
}

async function proposalStatus(proposalId: string): Promise<string | undefined> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return (await client.query<{ readonly status: string }>('SELECT status FROM event_schedule_proposals WHERE id=$1', [proposalId])).rows[0]?.status } finally { await client.end() }
}

async function proposalTimes(proposalId: string): Promise<{ readonly deadlineAt: string; readonly endsAt: string; readonly startsAt: string } | undefined> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const row = (await client.query<{ readonly deadlineAt: Date; readonly endsAt: Date; readonly startsAt: Date }>('SELECT deadline_at AS "deadlineAt", ends_at AS "endsAt", starts_at AS "startsAt" FROM event_schedule_proposals WHERE id=$1', [proposalId])).rows[0]
    return row && { deadlineAt: row.deadlineAt.toISOString(), endsAt: row.endsAt.toISOString(), startsAt: row.startsAt.toISOString() }
  } finally { await client.end() }
}

async function proposalCount(eventId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return Number((await client.query<{ readonly count: string }>('SELECT count(*) FROM event_schedule_proposals WHERE event_id=$1', [eventId])).rows[0]?.count ?? 0) } finally { await client.end() }
}

async function proposalAgreeCount(eventId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return Number((await client.query<{ readonly count: string }>("SELECT count(*) FROM proposal_responses r JOIN event_schedule_proposals p ON p.id=r.proposal_id WHERE p.event_id=$1 AND r.answer='agree'", [eventId])).rows[0]?.count ?? 0) } finally { await client.end() }
}

async function proposalOutboxCount(eventId: string): Promise<number> {
  const client = new Client({ connectionString })
  await client.connect()
  try { return Number((await client.query<{ readonly count: string }>("SELECT count(*) FROM notification_outbox WHERE kind='proposal-request.v1' AND payload LIKE $1", [`%${eventId}%`])).rows[0]?.count ?? 0) } finally { await client.end() }
}

async function expectForbiddenProposal(page: import('@playwright/test').Page): Promise<void> {
  await expect(page.getByRole('list', { name: '참가자별 응답' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '일정 동의 권한이 없습니다' })).toBeVisible()
  await expectProposalMutationActionsAbsent(page)
  await expect(page.getByRole('link', { name: '모집으로 돌아가기' })).toBeVisible()
}

async function expectProposalMutationActionsAbsent(page: import('@playwright/test').Page): Promise<void> {
  for (const name of ['동의', '거절하고 재조율', '가능한 시간 다시 받기', '응답 기한 변경'])
    await expect(page.getByRole('button', { name })).toHaveCount(0)
}
