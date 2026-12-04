import { openAccountMenu } from './shell-helpers'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { applySessionCookie, prepareBrowserDatabase, resetBrowserDatabase, seedAdditionalBrowserMember, seedAdditionalReadyBrowserMember, seedBrowserMember, seedReadyBrowserMember } from './identity-fixtures'
import { testDatabaseUrl } from './test-database'

const viewports = [360, 390, 430, 1280] as const
const connectionString = testDatabaseUrl

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(resetBrowserDatabase)

for (const width of viewports) {
  test(`core member entry points expose usable actions at ${width}px`, async ({ page }) => {
    const viewer = await seedBrowserMember({ displayName: '길이가 아주 긴 웹 완성도 검증용 친구 이름', imageUrl: '/missing-web-acceptance-avatar.png', role: 'member' })
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.route('**/missing-web-acceptance-avatar.png', (route) => route.fulfill({ status: 404 }))
    await page.setViewportSize({ width, height: 900 })

    await page.goto('/')
    await expect(page.getByRole('heading', { name: '어셈블', exact: true })).toBeVisible()
    await expect(page.locator('span.avatar[role="img"]', { hasText: '길이' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('link', { name: '모집 만들기' }).first()])
    await openAccountMenu(page)
    await assertTouchTargets(page, [page.getByRole('link', { name: '내 약속' })])

    await page.goto('/me/parties')
    await expect(page.getByRole('heading', { name: '내 약속' })).toBeVisible()
    const emptyParties = page.locator('.card').filter({ has: page.getByRole('heading', { name: '아직 참가한 약속이 없습니다' }) })
    await expect(emptyParties).toBeVisible()
    await expect(emptyParties).toHaveCSS('padding-inline-start', width >= 768 ? '24px' : '20px')
    await assertPageFitsViewport(page)

    await page.goto('/games')
    await expect(page.getByRole('heading', { name: '게임 찾기' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '검색' }), page.getByLabel('게임 이름')])

    await page.goto('/parties/new')
    await expect(page.getByRole('heading', { name: '모집 만들기' })).toBeVisible()
    await expect(page.getByRole('button', { name: '모집 만들기', exact: true })).toBeEnabled()
    await expect(page.getByRole('radio', { name: '일정 미정', exact: true })).toBeChecked()
    await page.getByRole('radio', { name: '주 단위', exact: true }).check()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByLabel('게임 이름'), page.getByRole('group', { name: '플레이 주', exact: true }), page.getByRole('link', { name: '취소' })])
    await capturePreview(page, `creation-${width}.png`)

    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: '내 설정' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: 'DM 수신에 동의' })])
    await capturePreview(page, `settings-${width}.png`)
  })

  test(`administrator invitation controls remain usable at ${width}px`, async ({ page }) => {
    const administrator = await seedBrowserMember({ displayName: '웹 검증 관리자', role: 'admin' })
    await applySessionCookie({ cookie: administrator.cookie, page })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/admin/invitations')
    await expect(page.getByRole('heading', { name: '초대 관리' })).toBeVisible()
    await expect(page.getByRole('button', { name: '초대 발급' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '초대 발급' })])
    await capturePreview(page, `invitations-${width}.png`)
  })

  test(`availability and host-transfer actions remain usable at ${width}px`, async ({ page }) => {
    const host = await seedReadyBrowserMember({ displayName: '반응형 상태 방장', role: 'member' })
    const target = await seedAdditionalBrowserMember({ displayName: '반응형 양도 대상', role: 'member' })
    if (!host.member.id || !target.member.id) throw new Error('Responsive fixture members are required.')
    const availability = await seedAvailabilityEvent(host.member.id)
    const transfer = await seedTransferEvent(host.member.id, target.member.id)
    await applySessionCookie({ cookie: host.cookie, page })
    await page.setViewportSize({ width, height: 900 })

    await page.goto(`/parties/${availability.eventId}/availability?roundId=${availability.roundId}`)
    await expect(page.getByRole('heading', { name: '가능한 시간 선택' })).toBeVisible()
    const availabilityCalendar = page.getByTestId('availability-calendar')
    await expect(availabilityCalendar).toHaveAttribute('aria-busy', 'false')
    await assertPageFitsViewport(page)
    if (width >= 1024) await page.getByRole('button', { name: '달력 보기' }).click()
    await assertTouchTargets(page, [availabilityCalendar.getByRole('button', { name: '이전' }), availabilityCalendar.getByRole('button', { name: '다음' }), availabilityCalendar.getByRole('button', { name: '오늘' })], { enabled: 'optional' })
    await assertTouchTargets(page, [availabilityCalendar.getByRole('tab', { name: '일' }), availabilityCalendar.getByRole('tab', { name: '주' })])
    await page.getByRole('button', { name: '시간 추가', exact: true }).click()
    await assertTouchTargets(page, [page.getByRole('combobox', { name: '시작 시각' }), page.getByRole('combobox', { name: '종료 시각' }), page.getByRole('button', { name: '추가', exact: true })])
    await page.getByRole('button', { name: '취소', exact: true }).click()
    await page.getByText('방장 관리', { exact: true }).click()
    await assertTouchTargets(page, [page.getByRole('button', { name: '기한 변경' }), page.getByRole('button', { name: '기간 변경' }), page.getByRole('button', { name: '모집 취소' }), page.getByRole('button', { name: '초안 저장' })])
    await capturePreview(page, `availability-${width}.png`)

    await page.goto(`/parties/${transfer.eventId}`)
    await expect(page.getByRole('button', { name: '방장 넘기기' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '방장 넘기기' }), page.getByRole('button', { name: '모집 마감' })])
  })

  test(`long-name detail, proposal, calendar, and publication administration remain usable at ${width}px`, async ({ page }) => {
    const administrator = await seedReadyBrowserMember({ displayName: '전체 화면 검증 관리자', role: 'admin' })
    const transferTarget = await seedAdditionalReadyBrowserMember({ displayName: '전체 화면 양도 대상', role: 'member' })
    const openJoiner = await seedAdditionalReadyBrowserMember({ displayName: '전체 화면 신규 참가자', role: 'member' })
    const finalJoiner = await seedAdditionalReadyBrowserMember({ displayName: '전체 화면 확정 참가자', role: 'member' })
    if (!administrator.member.id || !transferTarget.member.id) throw new Error('Responsive fixture members are required.')
    const openEventId = await seedOpenEvent(administrator.member.id, transferTarget.member.id, '길이가 아주 긴 게임 이름으로도 모집 상세의 제목과 방장 행동이 화면 밖으로 밀려나지 않는지 확인하는 웹 완성도 검증 게임')
    const proposal = await seedProposedEvent(administrator.member.id)
    const finalEventId = await seedFinalEvent(administrator.member.id)
    const openFinalEventId = await seedFinalEvent(administrator.member.id, 'open')
    const transfer = await seedPendingTransfer(administrator.member.id, transferTarget.member.id)
    await applySessionCookie({ cookie: administrator.cookie, page })
    await page.setViewportSize({ width, height: 900 })

    await page.goto(`/parties/${openEventId}`)
    await expect(page.getByRole('heading', { name: /길이가 아주 긴 게임 이름/ })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '모집 마감' }), page.getByRole('button', { name: '전체 취소' }), page.getByRole('button', { name: '방장 넘기기' })])
    await capturePreview(page, `detail-long-name-${width}.png`)

    await applySessionCookie({ cookie: transferTarget.cookie, page })
    await page.goto(`/parties/${openEventId}`)
    await assertTouchTargets(page, [page.getByRole('button', { name: '참가 취소' })])

    await applySessionCookie({ cookie: openJoiner.cookie, page })
    await page.goto(`/parties/${openEventId}`)
    await assertTouchTargets(page, [page.getByRole('button', { name: '참가하기' })])

    await applySessionCookie({ cookie: administrator.cookie, page })
    await page.goto(`/parties/${proposal.eventId}/proposals/${proposal.proposalId}`)
    await expect(page.getByRole('heading', { name: '이 시간에 동의하십니까?' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '동의' }), page.getByRole('button', { name: '거절하고 재조율' }), page.getByRole('button', { name: '응답 기한 변경' })])
    await capturePreview(page, `proposal-${width}.png`)

    await page.goto('/calendar')
    await expect(page.getByRole('heading', { name: '캘린더' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '이전' }), page.getByRole('button', { name: '다음' }), page.getByRole('group', { name: '캘린더 보기' }).getByRole('button', { name: '월', exact: true })])
    await capturePreview(page, `calendar-${width}.png`)

    await page.goto(`/parties/${finalEventId}`)
    const schedulePanel = page.locator('.state-panel').filter({ hasText: '시간이 정해졌습니다.' })
    await expect(schedulePanel).toBeVisible()
    await expect(schedulePanel).toHaveCSS('padding-inline-start', '16px')
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '빈자리 모집 열기' }), page.getByRole('button', { name: '확정 시간 변경' })])

    await applySessionCookie({ cookie: finalJoiner.cookie, page })
    await page.goto(`/parties/${openFinalEventId}`)
    await assertTouchTargets(page, [page.getByRole('button', { name: '이 시간에 동의하고 참가' })])

    await applySessionCookie({ cookie: transferTarget.cookie, page })
    await page.goto(`/parties/${transfer.eventId}/transfers/${transfer.transferId}`)
    await expect(page.getByRole('heading', { name: '방장을 맡아 주십시오' })).toBeVisible()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '방장 맡기' }), page.getByRole('button', { name: '거절' })])
    await capturePreview(page, `transfer-${width}.png`)

    await applySessionCookie({ cookie: administrator.cookie, page })
    await page.goto('/admin/discord-events')
    await expect(page.getByRole('heading', { name: 'Discord 예약 이벤트' })).toBeVisible()
    const exposureAcknowledgement = page.getByLabel('서버 전체 공개 범위를 확인했습니다.')
    await expect(exposureAcknowledgement).toBeEnabled()
    await exposureAcknowledgement.check()
    await expect(page.getByRole('button', { name: '게시 켜기' })).toBeEnabled()
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.locator('label.discord-exposure-check'), page.getByRole('button', { name: '게시 켜기' }), page.getByRole('button', { name: '최신 상태 확인' })])
    await capturePreview(page, `discord-events-${width}.png`)
  })

  test(`anonymous login, invitation, and notification confirmation states fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })

    await page.goto('/login?error=oauth')
    await expect(page.getByRole('heading', { name: 'Discord로 로그인' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('Discord 로그인이 취소되었거나 완료되지 않았습니다.')
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: 'Discord로 로그인' })])

    await page.goto('/invite/not-a-real-invitation')
    await expect(page).toHaveURL(/\/login\?enrollment=invalid$/)
    await expect(page.getByRole('alert')).toContainText('초대 링크가 만료되었거나 이미 사용할 수 없습니다.')
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: 'Discord로 로그인' })])

    const viewer = await seedBrowserMember({ displayName: '알림 확인 화면 사용자', role: 'member' })
    await applySessionCookie({ cookie: viewer.cookie, page })
    await page.goto('/notifications/confirm')
    await expect(page.getByRole('heading', { name: '테스트 DM을 받으셨습니까?' })).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('이 확인 링크를 사용할 수 없습니다.')
    await assertPageFitsViewport(page)
    await assertTouchTargets(page, [page.getByRole('button', { name: '수신 확인 완료' })], { enabled: false })
  })
}

test('creation form accepts keyboard focus without hiding a required action', async ({ page }) => {
  const viewer = await seedBrowserMember({ displayName: '키보드 검증 친구', role: 'member' })
  await applySessionCookie({ cookie: viewer.cookie, page })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/parties/new')
  const gameName = page.getByLabel('게임 이름')
  const search = page.getByRole('button', { name: '검색' })
  await expect(search).toBeEnabled()
  await gameName.focus()
  await expect(gameName).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await expect(page.getByRole('link', { name: '취소' })).toBeVisible()
})

async function assertPageFitsViewport(page: Page): Promise<void> {
  await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
}

async function assertTouchTargets(_page: Page, controls: readonly Locator[], { enabled = true }: { readonly enabled?: boolean | 'optional' } = {}): Promise<void> {
  for (const control of controls) {
    await expect(control).toBeVisible()
    const name = await control.getAttribute('aria-label') ?? await control.textContent() ?? 'unnamed control'
    if (enabled !== 'optional') {
      await expect.poll(
        () => control.evaluate((element) => !(element instanceof HTMLButtonElement || element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) || !element.disabled),
        { message: enabled ? `${name} was still disabled after the route became ready.` : `${name} unexpectedly became enabled.` },
      ).toBe(enabled)
    }
    const box = await control.boundingBox()
    expect(box, 'A required action did not have a clickable box.').not.toBeNull()
    expect(box!.width, `${name} was narrower than 44px.`).toBeGreaterThanOrEqual(44)
    expect(box!.height, `${name} was shorter than 44px.`).toBeGreaterThanOrEqual(44)
    if (enabled === true || (enabled === 'optional' && await control.isEnabled())) await control.click({ trial: true })
    else await expect(control).toBeInViewport()
  }
}

async function capturePreview(page: Page, name: string): Promise<void> {
  if (process.env.CAPTURE_UI_EVIDENCE === 'true' && (name.endsWith('-360.png') || name.endsWith('-1280.png'))) {
    await page.screenshot({ caret: 'initial', fullPage: true, path: `docs/notes/issue-24-complete-web-acceptance/render-preview/${name}` })
  }
}

async function seedAvailabilityEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly roundId: string }> {
  const eventId = randomUUID()
  const roundId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id, name) VALUES (994241, '반응형 시간 입력 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query(`INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id)
      VALUES ($1, 994241, $2, 1, 2, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'closed', 'availability', $3)`, [eventId, hostMemberId, roundId])
    const participation = await client.query<{ readonly id: string }>('INSERT INTO event_participations (event_id, member_id) VALUES ($1, $2) RETURNING id', [eventId, hostMemberId])
    await client.query("INSERT INTO availability_rounds (id, event_id, deadline_at) VALUES ($1, $2, now() + interval '1 day')", [roundId, eventId])
    await client.query('INSERT INTO availability_responses (round_id, participation_id, submitted_at) VALUES ($1, $2, now())', [roundId, participation.rows[0]!.id])
  } finally {
    await client.end()
  }
  return { eventId, roundId }
}

async function seedTransferEvent(hostMemberId: string, targetMemberId: string): Promise<{ readonly eventId: string }> {
  const eventId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query("INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING")
    await client.query("INSERT INTO steam_games (app_id, name) VALUES (994242, '반응형 양도 게임') ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase) VALUES ($1, 994242, $2, 1, 3, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'open', 'uncoordinated')", [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (event_id, member_id) VALUES ($1, $2), ($1, $3)', [eventId, hostMemberId, targetMemberId])
  } finally {
    await client.end()
  }
  return { eventId }
}

async function seedOpenEvent(hostMemberId: string, participantMemberId: string, name: string): Promise<string> {
  const eventId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query('INSERT INTO steam_games (app_id, name, image_url) VALUES (994243, $1, NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name', [name])
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase) VALUES ($1, 994243, $2, 1, 3, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'open', 'uncoordinated')", [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (event_id, member_id) VALUES ($1, $2), ($1, $3)', [eventId, hostMemberId, participantMemberId])
  } finally {
    await client.end()
  }
  return eventId
}

async function seedPendingTransfer(hostMemberId: string, targetMemberId: string): Promise<{ readonly eventId: string; readonly transferId: string }> {
  const eventId = randomUUID()
  const transferId = randomUUID()
  const targetParticipationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id, name, image_url) VALUES (994246, '반응형 방장 양도 게임', NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase) VALUES ($1, 994246, $2, 1, 3, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'open', 'uncoordinated')", [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (event_id, member_id) VALUES ($1, $2)', [eventId, hostMemberId])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [targetParticipationId, eventId, targetMemberId])
    await client.query("INSERT INTO event_host_transfers (id, event_id, from_member_id, to_participation_id, status) VALUES ($1, $2, $3, $4, 'pending')", [transferId, eventId, hostMemberId, targetParticipationId])
  } finally {
    await client.end()
  }
  return { eventId, transferId }
}

async function seedProposedEvent(hostMemberId: string): Promise<{ readonly eventId: string; readonly proposalId: string }> {
  const eventId = randomUUID()
  const proposalId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id, name, image_url) VALUES (994244, '반응형 일정 제안 게임', NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id, current_proposal_id) VALUES ($1, 994244, $2, 1, 2, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', 'closed', 'proposed', $3, $4)", [eventId, hostMemberId, roundId, proposalId])
    await client.query("INSERT INTO availability_rounds (id, event_id, deadline_at, closed_at) VALUES ($1, $2, '2099-11-05T15:00:00.000Z', now())", [roundId, eventId])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO event_schedule_proposals (id, event_id, source_round_id, proposer_participation_id, starts_at, ends_at, deadline_at, status) VALUES ($1, $2, $3, $4, '2099-11-06T12:00:00.000Z', '2099-11-06T13:00:00.000Z', '2099-11-05T15:00:00.000Z', 'pending')", [proposalId, eventId, roundId, participationId])
  } finally {
    await client.end()
  }
  return { eventId, proposalId }
}

async function seedFinalEvent(hostMemberId: string, recruitmentStatus: 'closed' | 'open' = 'closed'): Promise<string> {
  const eventId = randomUUID()
  const proposalId = randomUUID()
  const roundId = randomUUID()
  const participationId = randomUUID()
  const client = new Client({ connectionString })
  await client.connect()
  try {
    await client.query('INSERT INTO steam_catalog_sync (id) VALUES (1) ON CONFLICT DO NOTHING')
    await client.query("INSERT INTO steam_games (app_id, name, image_url) VALUES (994245, '반응형 확정 일정 게임', NULL) ON CONFLICT (app_id) DO UPDATE SET name=EXCLUDED.name")
    await client.query("INSERT INTO events (id, game_app_id, host_member_id, minimum, capacity, duration_minutes, period_kind, period_starts_at, period_ends_at, recruitment_status, phase, current_round_id, current_proposal_id) VALUES ($1, 994245, $2, 1, 2, 60, 'week', '2099-11-01T15:00:00.000Z', '2099-11-08T15:00:00.000Z', $5, 'final', $3, $4)", [eventId, hostMemberId, roundId, proposalId, recruitmentStatus])
    await client.query("INSERT INTO availability_rounds (id, event_id, deadline_at, closed_at) VALUES ($1, $2, '2099-11-05T15:00:00.000Z', now())", [roundId, eventId])
    await client.query('INSERT INTO event_participations (id, event_id, member_id) VALUES ($1, $2, $3)', [participationId, eventId, hostMemberId])
    await client.query("INSERT INTO event_schedule_proposals (id, event_id, source_round_id, proposer_participation_id, starts_at, ends_at, deadline_at, status, resolved_at) VALUES ($1, $2, $3, $4, '2099-11-06T12:00:00.000Z', '2099-11-06T13:00:00.000Z', '2099-11-05T15:00:00.000Z', 'final', now())", [proposalId, eventId, roundId, participationId])
  } finally {
    await client.end()
  }
  return eventId
}
