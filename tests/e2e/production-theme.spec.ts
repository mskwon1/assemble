import { expect, test } from '@playwright/test'

test.use({ browserName: 'webkit', storageState: { cookies: [], origins: [] } })

test('the next document still hydrates after a reload and keeps the selected theme', async ({ page }) => {
  await page.goto('/login')
  const theme = page.getByRole('group', { name: '화면 테마' })
  await theme.getByRole('button', { name: '라이트' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await page.goto('/install')
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached()
  await expect(theme.getByRole('button', { name: '라이트' })).toHaveAttribute('aria-pressed', 'true')
  await theme.getByRole('button', { name: '다크' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.goBack()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})
