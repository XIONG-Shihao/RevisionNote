import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';
import type { Drawing } from '../src/drawing/model';

const body = (page: Page) => page.getByRole('textbox', { name: '笔记正文', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
const stage = (page: Page) => page.getByRole('application', { name: '笔记绘图层', exact: true });
async function stored(page: Page): Promise<Note> {
  await saved(page);
  return page.evaluate(() => new Promise<Note>((resolve, reject) => {
    const open = indexedDB.open('revision-notes'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const request = open.result.transaction('notes').objectStore('notes').getAll(); request.onsuccess = () => { resolve(request.result.find((note: Note) => note.title === '缩放练习')); open.result.close(); }; };
  }));
}
async function draw(page: Page, dx1: number, dx2: number, y: number) {
  const box = (await stage(page).boundingBox())!;
  const scale = await stage(page).evaluate(element => element.getBoundingClientRect().width / element.clientWidth);
  await page.mouse.move(box.x + box.width / 2 + dx1 * scale, box.y + y * scale); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx2 * scale, box.y + y * scale, { steps: 5 }); await page.mouse.up();
}
test.beforeEach(async ({ page }) => {
  await page.goto('/'); await expect(body(page)).toContainText('留一处空间，安放你的想法');
  await page.getByRole('button', { name: '新建笔记', exact: true }).click();
  await expect(body(page)).toHaveAttribute('contenteditable', 'true'); await body(page).fill('缩放练习');
  await body(page).press('End'); await body(page).press('Enter'); await page.keyboard.insertText('阅读缩放不会改变正文格式或复习日期。');
  await saved(page);
});

test('keyboard zoom shows percentages, scales typography throughout the app, resets and persists without editing content', async ({ page }, testInfo) => {
  const original = await stored(page);
  const title = body(page).locator('h1'), baseline = (await title.boundingBox())!;
  const toolbar = await page.locator('.editor-toolbar').boundingBox();
  const ui = ['.sidebar-header h1','.note-card strong','.note-preview','.language-button','.note-word-count','.search-field input'];
  const sizes = await Promise.all(ui.map(selector => page.locator(selector).first().evaluate(e => parseFloat(getComputedStyle(e).fontSize))));
  await body(page).click(); await page.keyboard.press('ControlOrMeta+=');
  await expect(page.locator('.note-zoom-indicator')).toHaveCount(0);
  await expect(page.locator('.toast')).toHaveText('缩放 110%');
  await expect.poll(async () => (await title.boundingBox())!.height / baseline.height).toBeCloseTo(1.1, 1);
  expect(await page.locator('.editor-toolbar').boundingBox()).toEqual(toolbar);
  for (const [index, selector] of ui.entries()) expect(await page.locator(selector).first().evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(sizes[index] * 1.1, 2);
  await page.getByRole('button', { name: '文字样式', exact: true }).click();
  expect(await page.locator('.style-option').last().evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(12 * 1.1, 2);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '复习分节', exact: true }).click();
  expect(await page.locator('.revision-heading h2').evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeCloseTo(15 * 1.1, 2);
  await page.getByRole('button', { name: '关闭复习面板', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+Shift+='); await page.keyboard.press('ControlOrMeta+=');
  await expect(page.locator('.note-page')).toHaveAttribute('data-zoom', '130');
  await page.keyboard.press('ControlOrMeta+-');
  await expect(page.locator('.toast')).toHaveText('缩放 120%');
  expect(await stored(page)).toEqual(original);
  await page.reload(); await expect(page.locator('.note-page')).toHaveAttribute('data-zoom', '120');
  await page.keyboard.press('ControlOrMeta+0'); await expect(page.locator('.toast')).toHaveText('缩放 100%');
  await expect(page.locator('.note-page')).toHaveAttribute('data-zoom', '100');
  expect(await stored(page)).toEqual(original);
  await page.keyboard.press('ControlOrMeta+=');
  await mkdir('artifacts', { recursive: true }); await page.screenshot({ path: `artifacts/note-zoom-${testInfo.project.name}.png`, animations: 'disabled' });
});

test('drawing coordinates and shape deletion stay correct while zooming in and out', async ({ page }) => {
  await page.getByRole('button', { name: '标记', exact: true }).click();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ControlOrMeta+=');
  await expect(page.locator('.note-page')).toHaveAttribute('data-zoom', '200');
  await draw(page, -50, 50, 140);
  let drawing = (await stored(page)).content.attrs!.pageInk as Drawing;
  expect(drawing.strokes).toHaveLength(1);
  expect(drawing.strokes[0].points[0].x - drawing.width / 2).toBeCloseTo(-50, 0);
  expect(drawing.strokes[0].points[0].y).toBeCloseTo(140, 0);
  await page.keyboard.press('ControlOrMeta+0');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(page.locator('.note-page')).toHaveAttribute('data-zoom', '50');
  await draw(page, -50, 50, 260);
  drawing = (await stored(page)).content.attrs!.pageInk as Drawing;
  expect(drawing.strokes).toHaveLength(2);
  // WebKit rounds pointer positions to screen pixels; at 50% one pixel is two document pixels.
  expect(Math.abs(drawing.strokes[1].points[0].x - drawing.width / 2 + 50)).toBeLessThan(2);
  expect(Math.abs(drawing.strokes[1].points[0].y - 260)).toBeLessThan(2);
  const vectors = structuredClone(drawing);
  await page.keyboard.press('ControlOrMeta+0');
  expect((await stored(page)).content.attrs!.pageInk).toEqual(vectors);
  await page.getByRole('button', { name: '形状', exact: true }).click(); await page.getByRole('menuitem', { name: '添加矩形', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+='); await page.keyboard.press('Backspace');
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '2');
  await page.getByRole('button', { name: '标记', exact: true }).click(); await page.reload();
  expect((await stored(page)).content.attrs!.pageInk.strokes).toHaveLength(2);
  await expect(body(page)).toContainText('阅读缩放不会改变正文格式或复习日期。');
});

test('100% respects the system font and uses logical pixels rather than double-scaling Retina density', async ({ page, browser }) => {
  const base = await page.locator('.note-page').getAttribute('data-system-font-size');
  const cssSize = await body(page).evaluate(element => getComputedStyle(element).fontSize);
  expect(cssSize).toBe(base);
  const context = await browser.newContext({ viewport: { width: 1280, height: 840 }, deviceScaleFactor: 2 });
  const retina = await context.newPage(); await retina.goto('http://localhost:1420');
  await expect(retina.getByRole('textbox', { name: '笔记正文' })).toBeVisible();
  expect(await retina.evaluate(() => window.devicePixelRatio)).toBe(2);
  const retinaBase = await retina.locator('.note-page').getAttribute('data-system-font-size');
  expect(retinaBase).toBe(base);
  await expect(retina.locator('.app-shell')).toHaveAttribute('data-app-zoom', '100');
  await expect(retina.locator('.note-zoom-indicator, .toast')).toHaveCount(0);
  await context.close();
});

// No permanent percentage is shown, including on reset/limit keys that do not change zoom.
test('zoom percentage appears only for actual changes and disappears after a brief delay', async ({ page }) => {
  await page.clock.install(); await expect(page.locator('.toast')).toHaveCount(0);
  await page.keyboard.press('Meta+0'); await expect(page.locator('.toast')).toHaveCount(0);
  await page.keyboard.press('Meta+='); await expect(page.locator('.toast')).toHaveText('缩放 110%');
  await page.clock.fastForward(3600); await expect(page.locator('.toast')).toHaveCount(0);
  await page.reload(); await expect(page.locator('.app-shell')).toHaveAttribute('data-app-zoom','110');
  await expect(page.locator('.toast, .note-zoom-indicator')).toHaveCount(0);
  await page.keyboard.press('Meta+0'); await expect(page.locator('.toast')).toHaveText('缩放 100%');
  await page.clock.fastForward(3600); await expect(page.locator('.toast')).toHaveCount(0);
  await page.keyboard.press('Meta+0'); await expect(page.locator('.toast')).toHaveCount(0);
});
