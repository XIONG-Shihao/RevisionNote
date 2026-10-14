import { test, expect } from '@playwright/test';
import type { Editor } from '@tiptap/core';

test.describe('daylight-saving calendar dates', () => {
  test.use({ timezoneId: 'America/New_York' });
  for (const [name, finished, expected] of [
    ['spring forward', '2026-03-07T23:30:00-05:00', '2026-03-08 23:30'],
    ['fall back', '2026-11-01T00:30:00-04:00', '2026-11-02 00:30'],
  ]) {
    test(`one-day reminders stay on the next local date through ${name}`, async ({ page }) => {
      await page.goto('/');
      const result = await page.evaluate(async ({ finished, expected, module }) => {
        const { dueAt, displayDate, reminderUrgency } = await import(module);
        const due = dueAt({ finishedAt: new Date(finished).getTime() }, 1);
        const today = new Date(expected.slice(0, 10) + 'T12:00:00');
        const before = new Date(today), after = new Date(today);
        before.setDate(before.getDate() - 1); after.setDate(after.getDate() + 1);
        return { date: displayDate(due), states:[before,today,after].map(date => reminderUrgency(due,date.getTime())) };
      }, { finished, expected, module: '/src/revisions/model.ts' });
      expect(result.date).toBe(expected);
      expect(result.states).toEqual(['upcoming','today','overdue']);
    });
  }
});

test('cached global schedules refresh after a timezone change without changing completion metadata', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Live timezone emulation uses Chromium DevTools.');
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setTimezoneOverride',{ timezoneId:'America/New_York' });
  await page.clock.install({ time:new Date('2026-03-08T12:00:00Z') });
  await page.goto('/'); await expect(page.locator('.tiptap')).toBeVisible();
  await page.locator('.tiptap').evaluate(element => {
    const editor = (element as HTMLElement & { editor:Editor }).editor;
    editor.commands.setContent('<h1>Calendar test</h1><p>Study content</p>');
    editor.commands.command(({ tr }) => {
      tr.setDocAttribute('revisionSections',[{ id:'calendar',name:'Calendar section',description:'',finishedAt:new Date('2026-03-07T23:30:00Z').getTime(),createdAt:new Date('2026-03-07T23:30:00Z').getTime(),intervals:[1],reviewed:{} }]);
      return true;
    });
  });
  await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state','saved');
  const original = await page.locator('.tiptap').evaluate(element => (element as HTMLElement & { editor:Editor }).editor.getJSON());
  await page.locator('.reminders-collection').click(); await page.locator('.reminder-filter button').nth(1).click();
  await expect(page.locator('.reminder-when time')).toHaveText('2026-03-08 18:30');
  await session.send('Emulation.setTimezoneOverride',{ timezoneId:'UTC' });
  await page.clock.runFor(1); await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.reminder-when time')).toHaveText('2026-03-08 23:30');
  expect(await page.locator('.tiptap').evaluate(element => (element as HTMLElement & { editor:Editor }).editor.getJSON())).toEqual(original);
});
