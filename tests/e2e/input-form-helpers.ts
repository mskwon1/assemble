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
  const toggle = page.getByRole('button', { name: '직접 입력', exact: true })
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
  await expect(page.getByRole('region', { name: '직접 입력', exact: true })).toBeVisible()
}

export async function expectDatePickerVisible(page: Page, label: string): Promise<Locator> {
  const picker = page.getByRole('group', { name: label })
  await expect(picker).toBeVisible()
  return picker
}
