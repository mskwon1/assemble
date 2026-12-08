import { openAccountMenu } from './shell-helpers'
import { expect, test } from '@playwright/test'
import { applySessionCookie, invitationCount, prepareBrowserDatabase, resetBrowserDatabase, seedBrowserMember, seedBrowserSession } from './identity-fixtures'

test.beforeAll(prepareBrowserDatabase)

test('explains a missing Discord membership even when the OAuth fallback and provider append two error codes', async ({ page }) => {
  await page.goto('/login?error=oauth&error=discord_server_membership_required')
  await expect(page.getByRole('alert')).toContainText('해당 Discord 서버에 먼저 가입')
  await page.goto('/login?error=oauth&error=validation_failed&error_description=discord_server_membership_required')
  await expect(page.getByRole('alert')).toContainText('Discord 로그인이 취소되었거나 완료되지 않았습니다.')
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
  await expect(page.getByRole('alert')).toHaveText('Discord 로그인이 취소되었거나 완료되지 않았습니다. 다시 시도하십시오.')
  expect(consoleErrors).toEqual([])
  expect(pageErrors).toEqual([])
})
