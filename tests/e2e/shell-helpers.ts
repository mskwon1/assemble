import { expect, type Page } from '@playwright/test'

export async function openAccountMenu(page: Page) {
  const trigger = page.getByLabel(/^계정 및 서버 메뉴,/)
  await expect(page.locator('.app-shell')).toHaveAttribute('data-app-ready', 'true')
  await expect(trigger).toBeVisible()
  if (!(await page.getByRole('link', { name: '내 약속', exact: true }).isVisible())) await trigger.click()
  await expect(page.getByRole('link', { name: '내 약속', exact: true })).toBeVisible()
}
