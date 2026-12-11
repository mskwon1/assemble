import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { applySessionCookie, invitationCount, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember, seedBrowserSession } from './identity-fixtures'

test.beforeAll(prepareBrowserDatabase)

const party = '/parties/68334cd0-948c-4919-909a-62aa4a12c390'

for (const width of [360, 1280]) {
  test('positions the party server icon without delaying or shifting login at ' + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.context().addCookies([{ url: baseURL!, name: 'assemble_theme', value: width === 360 ? 'light' : 'dark' }])
    let showIcon!: () => void
    const ready = new Promise<void>(resolve => { showIcon = resolve })
    const imagePath = '/share/party-' + party.split('/')[2] + '.png'
    let requests = 0
    await page.route('**/share/party-*.png', async route => {
      requests++
      expect(new URL(route.request().url()).pathname).toBe(imagePath)
      await ready
      await route.fulfill({ path: 'src/assets/brand/fox-logo.png', contentType: 'image/png' })
    })
    await page.goto(party, { waitUntil: 'domcontentloaded' })
    const action = page.getByRole('button', { name: 'Discord로 계속하기' })
    const icon = page.locator('.login-server-icon')
    await expect(action).toBeEnabled()
    await expect(icon).toBeHidden()
    const initial = await action.boundingBox()
    showIcon()
    await expect(icon).toBeVisible()
    expect(await action.boundingBox()).toEqual(initial)
    const brand = (await page.locator('.login-brand .app-brand-mark').boundingBox())!
    const box = (await icon.boundingBox())!
    expect(box.width).toBe(48)
    expect(box.height).toBe(48)
    expect(Math.abs(box.y + box.height / 2 - brand.y - brand.height / 2)).toBeLessThan(1)
    expect(Math.abs(box.x + box.width - initial!.x - initial!.width)).toBeLessThan(1)
    await page.goto('/login')
    await expect(icon).toHaveCount(0)
    await page.goto('/login?' + new URLSearchParams({ returnTo: party, flow: 'example', enrollment: 'recruitment' }))
    await expect(icon).toHaveCount(0)
    expect(requests).toBe(1)
  })

  test('offers one explicit Discord action for party login or signup at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.route('https://discord.com/**', async route => {
      const state = new URL(route.request().url()).searchParams.get('state')!
      const target = 'http://127.0.0.1:3100/api/auth/callback/discord?error=access_denied&state=' + encodeURIComponent(state)
      await route.fulfill({ contentType: 'text/html', body: '<script>location.replace(' + JSON.stringify(target) + ')</script>' })
    })
    await page.goto(party)
    const action = page.getByRole('button', { name: 'Discord로 계속하기' })
    await expect(action).toBeEnabled()
    await expect(page.locator('.login-server-icon')).toBeHidden()
    await expect(page.getByText('처음이라면 해당 서버의 어셈블에 가입됩니다.', { exact: false })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Discord로 로그인' })).toHaveCount(0)
    await expect(page.getByText('/어셈블 가입', { exact: false })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    const request = page.waitForRequest('**/api/auth/sign-in/social')
    await action.click()
    const login = await request
    expect(login.headers()['x-assemble-party-entry']).toBe('continue')
    expect(login.postDataJSON().callbackURL).toBe(party)
    await expect(page.getByRole('alert')).toContainText('Discord에서 로그인을 취소했습니다')
    await expect(action).toBeEnabled()
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(party)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
}

test('shows specific recovery actions without trusting provider text or overriding an invitation', async ({ page }) => {
  for (const [error, message] of [
    ['state_mismatch', '같은 브라우저'],
    ['auth_signup_required', 'Discord 인증을 마쳤습니다'],
    ['auth_inactive_member', '비활성 상태'],
    ['auth_invite_account_mismatch', '초대받은 Discord 계정과'],
    ['auth_invite_unavailable', '새 초대 링크'],
    ['auth_discord_lookup_failed', '지금은 서버 멤버 여부를 확인할 수 없습니다'],
    ['auth_party_unavailable', '최신 모집 링크'],
  ]) {
    await page.goto('/login?error=oauth&error=' + error + '&error_description=DO_NOT_RENDER')
    await expect(page.getByRole('alert')).toContainText(message!)
    await expect(page.getByText('DO_NOT_RENDER')).toHaveCount(0)
    if (error === 'auth_signup_required') await expect(page.getByRole('button',{ name: '가입 명령어 복사' })).toBeVisible()
  }
  await page.goto('/login?' + new URLSearchParams({ returnTo: party, flow: 'missing', enrollment: 'recruitment' }))
  await expect(page.getByRole('button', { name: 'Discord로 계속하기' })).toHaveCount(0)
  const request = page.waitForRequest('**/api/auth/sign-in/social')
  await page.getByRole('button', { name: 'Discord로 로그인' }).click()
  expect((await request).headers()['x-assemble-party-entry']).toBeUndefined()
  await expect(page.getByRole('alert')).toContainText('이 탭의 초대를 확인할 수 없습니다')
})

test('an existing session can continue directly when the linked party is outside its visible workspace', async ({ page }) => {
  const member = await seedBrowserMember({ displayName: '다른 서버 회원', role: 'member' })
  await applySessionCookie({ page, cookie: member.cookie })
  await page.goto(party)
  await expect(page.getByRole('heading', { name: '이 모집은 없거나 볼 수 없습니다' })).toBeVisible()
  const action = page.getByRole('button', { name: 'Discord로 계속하기' })
  await expect(action).toBeEnabled()
  await page.route('**/api/auth/sign-in/social', route => route.fulfill({ status: 503, json: {} }))
  const start = page.waitForRequest('**/api/auth/sign-in/social')
  await action.click()
  expect((await start).postDataJSON().callbackURL).toBe(party)
  expect((await start).headers()['x-assemble-party-entry']).toBe('continue')
})

test('explains a missing Discord membership even when the OAuth fallback and provider append two error codes', async ({ page }) => {
  await page.goto('/login?error=oauth&error=discord_server_membership_required')
  await expect(page.getByRole('alert')).toContainText('해당 Discord 서버에 먼저 가입')
  await page.goto('/login?error=oauth&error=validation_failed&error_description=discord_server_membership_required')
  await expect(page.getByRole('alert')).toContainText('어셈블에서 계정을 확인하지 못했습니다')
})

test('Discord login becomes available when client scripts are ready to handle the first click', async ({ page }) => {
  let resumeScripts!: () => void
  const scriptsReady = new Promise<void>(resolve => { resumeScripts = resolve })
  await page.route('**/*', async route => {
    if (route.request().resourceType() === 'script') await scriptsReady
    await route.continue()
  })
  const login = page.getByRole('button', { name: 'Discord로 로그인' })
  try {
    await page.goto('/login', { waitUntil: 'commit' })
    await expect(page.getByText('Discord 서버에서 함께 게임할 친구를 모으고, 모두 가능한 시간에 약속을 잡습니다.', { exact: true })).toBeVisible()
    await expect(login).toBeDisabled()
  } finally {
    resumeScripts()
  }
  await expect(login).toBeEnabled()
})

async function expectInvitationDenial({ label, response }: { readonly label: string; readonly response: { text(): Promise<string> } }): Promise<void> {
  const body = await response.text()
  expect(body, `${label} did not receive a serialized server-function error`).toContain('"error"')
  expect(body, `${label} error did not identify the administrator requirement`).toContain('An active administrator is required.')
  expect(await invitationCount()).toBe(0)
}

test('anonymous product routes redirect to login while the data-free UI gallery remains inspectable', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/)
  await page.goto('/parties')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fparties$/)
  await page.goto('/calendar')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fcalendar$/)
  await page.goto('/me/parties')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fme%2Fparties$/)
  await page.goto('/focus-demo')
  await expect(page).toHaveURL(/\/login\?returnTo=%2Ffocus-demo$/)
  await page.goto('/ui')
  await expect(page.getByRole('heading', { name: '공통 UI 상태' })).toBeVisible()
})

test('member navigation is protected and keeps an active Discord profile with image fallback', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: 'Discord 친구', imageUrl: '/unavailable-discord-image.png', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.route('**/unavailable-discord-image.png', (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect(page.getByRole('img', { name: 'Discord 친구 프로필' })).toHaveText('Di')
  await page.getByRole('link', { name: '캘린더' }).click()
  await expect(page).toHaveURL(/\/calendar$/)
  await expect(page.getByRole('heading', { name: '캘린더' })).toBeVisible()
  await page.goto('/admin/invitations')
  await expect(page).toHaveURL(/\/$/)
})

test('logout removes the app session before returning to the login screen', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '로그아웃 확인 회원', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.goto('/')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await openAccountMenu(page)
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible()

  await page.route('**/api/auth/sign-out', route => route.fulfill({ status: 503 }))
  await page.getByRole('button', { name: '로그아웃' }).click()
  await expect(page.getByRole('alert')).toContainText('로그아웃하지 못했습니다.')
  await page.unroute('**/api/auth/sign-out')
  const signOutResponse = page.waitForResponse((response) => response.url().includes('/api/auth/sign-out') && response.request().method() === 'POST')
  await page.getByRole('button', { name: '로그아웃' }).click()
  expect((await signOutResponse).ok()).toBe(true)
  await expect(page).toHaveURL(/\/login$/)

  await page.goto('/')
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/)
})

test('logout stays effective after a cancelled new Discord login and browser back navigation', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '취소 복귀 확인 회원', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.goto('/')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await openAccountMenu(page)
  await page.getByRole('button', { name: '로그아웃' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await page.route('https://discord.com/**', async (route) => {
    const state = new URL(route.request().url()).searchParams.get('state')
    if (!state) throw new Error('Discord authorization request did not contain state.')
    const callbackUrl = `http://127.0.0.1:3100/api/auth/callback/discord?error=access_denied&state=${encodeURIComponent(state)}`
    await route.fulfill({ body: `<script>window.location.replace(${JSON.stringify(callbackUrl)})</script>`, contentType: 'text/html', status: 200 })
  })
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('button', { name: 'Discord로 로그인' }).click()
  await expect(page).toHaveURL(url => url.pathname === '/login' &&
    url.searchParams.get('returnTo') === '/' && url.searchParams.get('error') === 'access_denied')

  await page.goBack()
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/)
  await page.reload()
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/login\?returnTo=%2F$/)
})

test('admin can issue and revoke an invitation without exposing prior links', async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '관리자', role: 'admin' })
  await applySessionCookie({ cookie: seeded.cookie, page })
  await page.goto('/admin/invitations')
  await expect(page.getByRole('heading', { name: '초대 관리' })).toBeVisible()
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await page.getByRole('button', { name: '초대 발급' }).click()
  const issued = page.getByLabel('방금 발급한 초대 링크')
  await expect(issued).toHaveValue(/\/invite\//)
  await expect(page.getByRole('button', { name: '회수' })).toBeVisible()
  await page.getByRole('button', { name: '회수' }).click()
  await expect(page.getByText('초대를 회수했습니다.')).toBeVisible()
  await expect(page.getByText('회수됨')).toBeVisible()
})

test('direct invitation RPC rejects anonymous, non-admin, pending, inactive, and revoked sessions without creating invitations', async ({ browser, page }) => {
  const administrator = await seedBrowserMember({ displayName: '요청 관리자', role: 'admin' })
  await applySessionCookie({ cookie: administrator.cookie, page })
  await page.goto('/admin/invitations')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const capturedRequest = page.waitForRequest((request) => request.method() === 'POST' && !request.url().includes('/api/auth/'))
  await page.getByRole('button', { name: '초대 발급' }).click()
  const request = await capturedRequest
  await expect(page.getByLabel('방금 발급한 초대 링크')).toHaveValue(/\/invite\//)
  const requestHeaders = request.headers()
  const replayHeaders = Object.fromEntries(Object.entries(requestHeaders).filter(([name]) => name === 'accept' || name === 'content-type' || name === 'origin' || name === 'referer' || name.startsWith('x-')))
  const requestBody = request.postData() ?? ''

  await resetBrowserDatabase()
  const anonymousContext = await browser.newContext()
  try {
    const response = await anonymousContext.request.fetch(request.url(), { data: requestBody, headers: replayHeaders, method: 'POST' })
    await expectInvitationDenial({ label: 'anonymous', response })
  } finally {
    await anonymousContext.close()
  }

  const deniedSessions = [
    { label: 'ordinary member', role: 'member' as const, state: 'active' as const },
    { label: 'pending member', role: 'member' as const, state: 'pending' as const },
    { label: 'inactive member', role: 'member' as const, state: 'inactive' as const },
    { label: 'revoked session', revokedSession: true, role: 'member' as const, state: 'active' as const },
  ]

  for (const denied of deniedSessions) {
    const context = await browser.newContext()
    try {
      const seeded = await seedBrowserSession({ displayName: denied.label, revokedSession: denied.revokedSession, role: denied.role, state: denied.state })
      await applySessionCookie({ cookie: seeded.cookie, page: await context.newPage() })
      const response = await context.request.fetch(request.url(), { data: requestBody, headers: replayHeaders, method: 'POST' })
      await expectInvitationDenial({ label: denied.label, response })
    } finally {
      await context.close()
    }
  }

  for (const state of ['pending', 'inactive'] as const) {
    const seeded = await seedBrowserSession({ displayName: `${state} SSR`, role: 'member', state })
    const context = await browser.newContext()
    try {
      const protectedPage = await context.newPage()
      await applySessionCookie({ cookie: seeded.cookie, page: protectedPage })
      await protectedPage.goto('http://127.0.0.1:3100/')
      await expect(protectedPage).toHaveURL(/\/login\?returnTo=%2F$/)
    } finally {
      await context.close()
    }
  }

  const revoked = await seedBrowserSession({ displayName: 'revoked SSR', revokedSession: true, role: 'member', state: 'active' })
  const revokedContext = await browser.newContext()
  try {
    const protectedPage = await revokedContext.newPage()
    await applySessionCookie({ cookie: revoked.cookie, page: protectedPage })
    await protectedPage.goto('http://127.0.0.1:3100/')
    await expect(protectedPage).toHaveURL(/\/login\?returnTo=%2F$/)
  } finally {
    await revokedContext.close()
  }
})

test('login uses the real Better Auth POST and returns from Discord provider cancellation', async ({ page }) => {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://discord.com/**', async (route) => {
    const state = new URL(route.request().url()).searchParams.get('state')
    if (!state) throw new Error('Discord authorization request did not contain state.')
    const callbackUrl = `http://127.0.0.1:3100/api/auth/callback/discord?error=access_denied&state=${encodeURIComponent(state)}`
    await route.fulfill({ body: `<script>window.location.replace(${JSON.stringify(callbackUrl)})</script>`, contentType: 'text/html', status: 200 })
  })
  await page.goto('/login?returnTo=%2Fcalendar')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  const startRequest = page.waitForRequest((request) => request.url().includes('/api/auth/sign-in/social') && request.method() === 'POST')
  await page.getByRole('button', { name: 'Discord로 로그인' }).click()
  const request = await startRequest
  expect(request.postData()).toContain('"provider":"discord"')
  expect(request.postData()).toContain('"callbackURL":"/calendar"')
  expect(request.postData()).toContain('"errorCallbackURL":"/login?returnTo=%2Fcalendar"')
  await expect(page).toHaveURL(url => url.pathname === '/login' &&
    url.searchParams.get('returnTo') === '/calendar' && url.searchParams.get('error') === 'access_denied')
  await expect(page.getByRole('alert')).toContainText('Discord에서 로그인을 취소했습니다')
  expect(consoleErrors).toEqual([])
  expect(pageErrors).toEqual([])
})
