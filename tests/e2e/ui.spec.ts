import { expect, test } from '@playwright/test'
import { applySessionCookie, prepareBrowserDatabase, seedBrowserMember } from './identity-fixtures'

const viewports = [360, 390, 430, 1280] as const

test.beforeAll(prepareBrowserDatabase)
test.beforeEach(async ({ page }) => {
  const seeded = await seedBrowserMember({ displayName: '테스트 친구', role: 'member' })
  await applySessionCookie({ cookie: seeded.cookie, page })
})

for (const width of viewports) {
  test(`모집 홈은 ${width}px에서 가로 넘침 없이 탐색을 표시한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: '게임 약속', exact: true })).toBeVisible()
    await expect(page.getByRole('navigation', { name: '주요 탐색' })).toBeVisible()
    await expect(page.locator('body').evaluate((body) => body.scrollWidth <= window.innerWidth)).resolves.toBe(true)
  })
}

test('검토 화면에서 Dialog는 Escape로 닫히고 trigger에 포커스가 돌아온다', async ({ page }) => {
  await page.goto('/ui')
  const trigger = page.getByRole('button', { name: '확인 대화상자 열기' })
  await expect(page.locator('[data-ui-ready="true"]')).toBeAttached()
  await trigger.focus()
  await trigger.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('일정을 확인할까요?')
  await expect(page.getByRole('dialog')).toHaveAccessibleDescription('확인 전에는 일정이 변경되지 않습니다.')
  const close = page.getByRole('button', { name: '닫기' })
  const confirm = page.getByRole('button', { name: '확인', exact: true })
  await expect(close).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('포커스 가능한 요소가 없는 Dialog는 자신에게 포커스를 유지한다', async ({ page }) => {
  await page.goto('/ui')
  await expect(page.locator('[data-ui-ready="true"]')).toBeAttached()
  await page.getByRole('button', { name: '정보 대화상자 열기' }).click()
  const dialog = page.getByRole('dialog', { name: '알림' })
  await expect(dialog).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog).toBeFocused()
})

test('검토 입력은 키보드 입력과 오류 설명을 연결한다', async ({ page }) => {
  await page.route('**/missing-profile-image.png', (route) => route.fulfill({ status: 404 }))
  await page.route('**/missing-profile-image-retry.png', (route) => route.fulfill({
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLzPgAAAABJRU5ErkJggg==', 'base64'),
    contentType: 'image/png',
  }))
  await page.goto('/ui')
  await expect(page.locator('[data-ui-ready="true"]')).toBeAttached()
  const name = page.getByLabel('표시 이름')
  await name.fill('게임 친구')
  await expect(name).toHaveValue('게임 친구')
  const invalid = page.getByLabel('오류 상태')
  await expect(invalid).toHaveAttribute('aria-invalid', 'true')
  await expect(invalid).toHaveAttribute('aria-describedby', 'review-extra-description review-error-error')
  await expect(invalid).toHaveClass(/field-input/)
  await expect(invalid).toHaveClass(/review-input/)
  await expect(page.getByRole('img', { name: '이미지 실패 프로필' })).toHaveText('이미')
  await expect(page.getByAltText('이미지 실패 프로필')).toHaveCount(0)
  await page.getByRole('button', { name: '다른 이미지 주소로 다시 시도' }).click()
  const retryImage = page.getByAltText('이미지 실패 프로필')
  await expect(retryImage).toHaveAttribute('src', '/missing-profile-image-retry.png')
  await expect(retryImage).toBeVisible()
})

test('홈은 준비 중인 모집 만들기와 사용할 게임 찾기 진입점을 구분한다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '모집 만들기' })).toBeDisabled()
  await expect(page.getByText('모집 만들기는 준비 중입니다.')).toBeVisible()
  const games = page.getByRole('link', { name: '모집에 사용할 게임 찾기' })
  await expect(games).toBeVisible()
  await expect(games).toHaveAttribute('href', '/games')
  await games.click()
  await expect(page).toHaveURL('/games')
  await expect(page.getByRole('heading', { name: '게임 찾기' })).toBeVisible()
})

test('집중 입력 화면은 하단 행동 영역만 보이며 주요 탐색을 표시하지 않는다', async ({ page }) => {
  await page.goto('/focus-demo')
  await expect(page.getByRole('navigation', { name: '주요 탐색' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '초안 저장' })).toBeVisible()
  await expect(page.getByLabel('가능한 시간')).toBeVisible()
  await expect(page.getByRole('link', { name: '검토 화면으로 돌아가기' })).toBeVisible()
  await expect(page.getByRole('link', { name: '검토 화면으로 돌아가기' }).evaluate((link) => link.getBoundingClientRect().height >= 44)).resolves.toBe(true)
})
