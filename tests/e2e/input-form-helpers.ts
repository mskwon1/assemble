import { expect, type Locator, type Page } from '@playwright/test'

function escaped(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

export async function setDate(page: Page, label: string, value: string): Promise<void> {
  const [year, month, day] = value.split('-')
  const picker = page.getByRole('group', { name: label })
  await picker.getByRole('spinbutton', { name: new RegExp(`년, ${escaped(label)}`) }).fill(year!)
  await picker.getByRole('spinbutton', { name: new RegExp(`월, ${escaped(label)}`) }).fill(month!)
  await picker.getByRole('spinbutton', { name: new RegExp(`일, ${escaped(label)}`) }).fill(day!)
}

export async function setKstDateTime(page: Page, labels: { readonly date: string; readonly time: string }, value: string): Promise<void> {
  const [date, time] = value.split('T')
  await setDate(page, labels.date, date!)
  await page.getByRole('combobox', { name: labels.time }).fill(time!)
  await page.getByRole('combobox', { name: labels.time }).press('Tab')
}

export async function setAvailabilityRange(page: Page, start: string, end: string): Promise<void> {
  await openAvailabilityInput(page)
  const [startDate, startTime] = start.split('T')
  const [endDate, endTime] = end.split('T')
  await setDate(page, '가능한 날짜', startDate!)
  await page.getByRole('combobox', { name: '시작 시각' }).fill(startTime!)
  await page.keyboard.press('Tab')
  if (endDate === startDate) {
    await page.getByRole('radio', { name: '당일' }).focus()
    await page.keyboard.press('Space')
  }
  else {
    await page.getByRole('radio', { name: '다른 날짜' }).focus()
    await page.keyboard.press('Space')
    await setDate(page, '종료 날짜 선택', endDate!)
  }
  await page.getByRole('combobox', { name: '종료 시각' }).fill(endTime!)
  await page.keyboard.press('Tab')
}

export async function openAvailabilityInput(page: Page): Promise<void> {
  if (await page.getByRole('combobox', { name: '시작 시각' }).isVisible()) return
  await showAvailabilityCalendar(page)
  await page.getByRole('button', { name: '시간 추가', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '가능한 시간 추가' })).toBeVisible()
}

export async function showAvailabilityCalendar(page: Page) {
  await expect(page.getByTestId('availability-calendar')).toHaveAttribute('aria-busy', 'false')
  const toggle = page.getByRole('button', { name: '달력 보기', exact: true })
  if (await toggle.isVisible()) await toggle.click()
}

export async function openRangeDetails(page: Page, date?: string) {
  await showAvailabilityCalendar(page)
  if (date) await setDate(page, '달력 날짜로 이동', date.slice(0, 10))
  await page.locator('.availability-calendar__mine').first().press('Enter')
  const details = page.getByRole('dialog', { name: '선택한 시간' })
  await expect(details).toBeVisible()
  return details
}

export async function expectDatePickerVisible(page: Page, label: string): Promise<Locator> {
  const picker = page.getByRole('group', { name: label })
  await expect(picker).toBeVisible()
  return picker
}
