import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';

const body = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
async function newNote(page: Page, title: string) {
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(page.locator('.note-card.selected strong')).toHaveText('New Note');
  await expect(body(page)).toHaveAttribute('contenteditable', 'true');
  await body(page).fill(title); await saved(page);
}
async function allNotes(page: Page): Promise<Note[]> {
  return page.evaluate(() => new Promise<Note[]>((resolve, reject) => {
    const open = indexedDB.open('revision-notes'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const request = open.result.transaction('notes').objectStore('notes').getAll(); request.onsuccess = () => { resolve(request.result); open.result.close(); }; };
  }));
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('revision-notes-language')) localStorage.setItem('revision-notes-language', 'en'); });
  await page.goto('/'); await expect(body(page)).toContainText('A little space for your thoughts');
});

test('right-click deletes the clicked note, keeps the open note, and restores all original content', async ({ page }) => {
  await newNote(page, 'Keep my content'); await body(page).press('End'); await body(page).press('Enter'); await page.keyboard.insertText('Original paragraph'); await saved(page);
  const original = (await allNotes(page)).find(note => note.title === 'Keep my content')!;
  await newNote(page, 'Still open');
  await page.getByRole('button', { name: 'Open note: Keep my content', exact: true }).click({ button: 'right' });
  await expect(body(page)).toHaveText('Still open');
  await page.getByRole('menuitem', { name: 'Delete note', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Open note: Keep my content' })).toHaveCount(0);
  await expect(body(page)).toHaveText('Still open');
  await expect(page.locator('.delete-button')).toHaveCount(0);
  await expect(page.getByText('All changes saved', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recently Deleted', exact: true }).click();
  await expect(body(page)).toHaveAttribute('contenteditable', 'false');
  await page.locator('.note-card.selected').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Restore note', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Notes', exact: true }).click();
  await page.getByRole('button', { name: 'Open note: Keep my content', exact: true }).click();
  expect((await allNotes(page)).find(note => note.id === original.id)).toEqual(original);
  await page.reload(); await page.getByRole('button', { name: 'Open note: Keep my content', exact: true }).click();
  await expect(body(page)).toContainText('Original paragraph');
});

test('context menu supports keyboard and dismissal and stays inside a small window', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 520 });
  // Wait for the resize event to reach the app before opening a menu that
  // deliberately dismisses itself on resize.
  await expect(page.getByRole('separator', { name: 'Resize notes sidebar' })).toHaveAttribute('aria-valuemax', '290');
  const card = page.locator('.note-card.selected'); await card.focus(); await card.press('Shift+F10');
  const action = page.getByRole('menuitem', { name: 'Delete note', exact: true }); await expect(action).toBeFocused();
  const rect = (await page.getByRole('menu', { name: 'Note actions' }).boundingBox())!;
  expect(rect.x).toBeGreaterThanOrEqual(0); expect(rect.y + rect.height).toBeLessThanOrEqual(520);
  await page.keyboard.press('Escape'); await expect(card).toBeFocused(); await expect(action).toHaveCount(0);
  await card.click({ button: 'right' }); await page.getByRole('button', { name: 'Paper theme' }).click();
  await expect(page.getByRole('menu', { name: 'Note actions' })).toHaveCount(0); await page.keyboard.press('Escape');
  const controls = page.getByRole('group', { name: 'Sidebar controls' }); await expect(controls.locator('button')).toHaveCount(4);
  const positions = await controls.locator('button').evaluateAll(items => items.map(item => item.getBoundingClientRect().y));
  expect(new Set(positions).size).toBe(1);
  expect((await controls.boundingBox())!.y).toBeLessThan((await page.getByRole('button', { name: 'Revision reminders', exact: true }).boundingBox())!.y);
});

test('all papers remember their choice, share dark mode, and never rewrite notes', async ({ page }, testInfo) => {
  const original = await allNotes(page);
  const themes = [['white','White paper'],['warm','Warm paper'],['green','Green'],['blue','Blue'],['gray','Gray'],['lavender','Lavender'],['default','Default']];
  for (const [id,name] of themes) {
    await page.getByRole('button', { name: 'Paper theme' }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(page.locator('.workspace')).toHaveCSS('background-color', 'rgb(37, 37, 37)');
    await expect(body(page)).toHaveCSS('color', 'rgb(237, 237, 235)');
    await expect(page.locator('.sidebar')).toHaveCSS('background-color', 'rgb(30, 30, 30)');
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
  }
  expect(await allNotes(page)).toEqual(original);
  await page.getByRole('button', { name: 'Paper theme' }).click(); await page.getByRole('menuitemradio', { name: 'Green', exact: true }).click();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await expect(page.getByRole('button', { name: '语言', exact: true })).toHaveText('EN');
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'green'); await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.getByRole('button', { name: '切换为浅色模式' })).toBeVisible();
  await page.getByRole('button', { name: '复习分节', exact: true }).click();
  await expect(page.locator('.revision-panel')).toHaveCSS('background-color', 'rgb(34, 34, 34)');
  await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/dark-theme-${testInfo.project.name}.png` });
  await page.getByRole('button', { name: '切换为浅色模式' }).click();
  await expect(page.locator('.workspace')).toHaveCSS('background-color', 'rgb(240, 246, 238)');
  expect(await allNotes(page)).toEqual(original);
});

test('edits write immediately and command Z/Y undo and redo text while autosaving', async ({ page }) => {
  await newNote(page, 'History');
  // Stop JS timers: immediate saves must still complete, unlike the old 350 ms debounce.
  await page.clock.install(); await page.clock.pauseAt(Date.now());
  await body(page).press('End'); await page.keyboard.insertText(' additional text'); await saved(page);
  expect((await allNotes(page)).find(note => note.title === 'History additional text')?.text).toContain('additional text');
  await page.keyboard.press('Meta+z'); await expect(body(page)).not.toContainText('additional text'); await saved(page);
  await page.keyboard.press('Meta+y'); await expect(body(page)).toContainText('additional text'); await saved(page);
  await page.clock.resume(); await page.reload(); await expect(body(page)).toContainText('additional text');
});

test('command Y redoes ink and dark preview preserves stored color and palette readability', async ({ page }, testInfo) => {
  await newNote(page, 'Ink history'); await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await page.getByRole('button', { name: 'Shapes', exact: true }).click(); await page.getByRole('menuitem', { name: 'Add rectangle', exact: true }).click(); await saved(page);
  const original = (await allNotes(page)).find(note => note.title === 'Ink history')!;
  await page.keyboard.press('Meta+z'); await saved(page);
  expect((await allNotes(page)).find(note => note.id === original.id)?.content.attrs?.pageInk.strokes).toHaveLength(0);
  await page.keyboard.press('Meta+y'); await saved(page);
  expect((await allNotes(page)).find(note => note.id === original.id)?.content).toEqual(original.content);
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await expect(page.locator('.mac-brush-popover')).toHaveCSS('background-color','rgb(46, 46, 46)');
  await expect(page.getByRole('menuitemradio', { name: 'Pen', exact: true })).toBeVisible(); await page.keyboard.press('Escape');
  const lightPixels = await page.getByRole('application', { name: 'Note ink', exact: true }).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
    let count = 0; for(let i=0;i<data.length;i+=4) if(data[i]>200 && data[i+1]>200 && data[i+2]>200 && data[i+3]>100) count++; return count;
  }); expect(lightPixels).toBeGreaterThan(30);
  expect((await allNotes(page)).find(note => note.id === original.id)?.content).toEqual(original.content);
  await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/dark-ink-${testInfo.project.name}.png` });
});
