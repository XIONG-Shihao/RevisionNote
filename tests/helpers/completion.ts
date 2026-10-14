import type { Page } from '@playwright/test';

export async function fillCompletion(page: Page, value: string, chinese = false) {
  const [date, time] = value.split('T');
  const [hour, minute] = time.split(':').map(Number);
  await page.getByLabel(chinese ? '首次完成时间' : 'First completed', { exact: true }).fill(date);
  await page.getByLabel(chinese ? '完成时间：上午/下午' : 'Completion period', { exact: true }).selectOption(hour < 12 ? 'AM' : 'PM');
  await page.getByLabel(chinese ? '完成时间：小时' : 'Completion hour', { exact: true }).selectOption(String(hour % 12 || 12));
  await page.getByLabel(chinese ? '完成时间：分钟' : 'Completion minute', { exact: true }).selectOption(String(minute));
}
