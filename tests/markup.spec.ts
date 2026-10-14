import { test, expect, type Page } from '@playwright/test';
import type { Drawing } from '../src/drawing/model';
import { mkdir, readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en')); });

const stage = (page: Page) => page.getByRole('application', { name: 'Note ink', exact: true });
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');

async function openDrawing(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await expect(page.locator('.note-card.selected strong')).toHaveText('New Note');
  const body = page.getByRole('textbox', { name: 'Note body' });
  await expect(body).toHaveAttribute('contenteditable', 'true');
  await body.fill('Sketchbook'); await body.press('End'); await body.press('Enter');
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Markup palette', exact: true })).toBeVisible();
  await expect(stage(page)).toBeVisible();
}

async function draw(page: Page, points: number[][], shift = false) {
  const box = (await stage(page).boundingBox())!;
  const pageInk = await stage(page).getAttribute('data-coordinate-mode') === 'page';
  const worldWidth = Number(await stage(page).getAttribute('data-world-width'));
  const p = (point: number[]) => pageInk ? ({ x: box.x + (box.width - worldWidth) / 2 + point[0], y: box.y + point[1] }) : ({ x: box.x + point[0] / 1000 * box.width, y: box.y + point[1] / 650 * box.height });
  if (shift) await page.keyboard.down('Shift');
  const first = p(points[0]); await page.mouse.move(first.x, first.y); await page.mouse.down();
  for (const point of points.slice(1)) { const next = p(point); await page.mouse.move(next.x, next.y, { steps: 5 }); }
  await page.mouse.up(); if (shift) await page.keyboard.up('Shift');
}

async function brush(page: Page, name: string) {
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await page.getByRole('menuitemradio', { name, exact: true }).click();
}

async function color(page: Page, value: string) {
  await page.getByRole('button', { name: 'Ink color', exact: true }).click();
  await page.getByRole('button', { name: `Choose color ${value}`, exact: true }).click();
  await page.keyboard.press('Escape');
}

async function stored(page: Page): Promise<Drawing> {
  await saved(page);
  return page.evaluate(() => new Promise<Drawing>((resolve, reject) => {
    const open = indexedDB.open('revision-notes');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = open.result.transaction('notes').objectStore('notes').getAll();
      request.onerror = () => { open.result.close(); reject(request.error); };
      request.onsuccess = () => {
        const note = request.result.find(note => note.title === 'Sketchbook' && !note.deletedAt);
        open.result.close();
        if (!note) { reject(new Error('Sketchbook was renamed unexpectedly')); return; }
        resolve(note.content.attrs.pageInk);
      };
    };
  }));
}

async function pixel(page: Page, x: number, y: number) {
  const width = Number(await stage(page).getAttribute('data-world-width')), height = Number(await stage(page).getAttribute('data-world-height'));
  return stage(page).locator('canvas').evaluate((canvas: HTMLCanvasElement, p: number[]) => Array.from(canvas.getContext('2d')!.getImageData(Math.round(canvas.width * p[0] / p[2]), Math.round(canvas.height * p[1] / p[3]), 1, 1).data), [x, y, width, height]);
}

test('palette opens in place without creating content, changing note time, or blocking writing', async ({ page }, testInfo) => {
  await page.goto('/'); await page.getByRole('button', { name: 'New note', exact: true }).click();
  const body = page.getByRole('textbox', { name: 'Note body', exact: true });
  await expect(body).toHaveAttribute('contenteditable', 'true');
  await body.fill('A thought in progress'); await saved(page);
  const title = body.locator('h1'), before = await title.boundingBox();
  const date = await page.locator('.note-date').textContent();
  const preview = await page.locator('.note-card.selected').textContent();
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Markup palette' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
  await expect(page.locator('.drawing-node')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New note', exact: true })).toBeEnabled();
  await expect(page.getByRole('searchbox', { name: 'Search notes' })).toBeEnabled();
  await expect(body).toHaveAttribute('contenteditable', 'true');
  expect(await title.boundingBox()).toEqual(before);
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: `artifacts/inline-markup-${testInfo.project.name}.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await expect(page.locator('.drawing-node')).toHaveCount(0);
  expect(await page.locator('.note-date').textContent()).toBe(date);
  expect(await page.locator('.note-card.selected').textContent()).toBe(preview);
  await page.reload(); await expect(body).toContainText('A thought in progress');
  await expect(page.locator('.drawing-node')).toHaveCount(0);
});

test('ink stays inline beside editable text and switching notes commits a current gesture', async ({ page }) => {
  await openDrawing(page);
  const box = (await stage(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * .1, box.y + box.height * .2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + box.height * .4, { steps: 5 });
  await page.keyboard.press('ControlOrMeta+n'); await page.mouse.up();
  await expect(page.locator('.note-card.selected strong')).toHaveText('New Note');
  await expect(page.getByRole('region', { name: 'Markup palette' })).toHaveCount(0);
  const document = await stored(page);
  expect(document.strokes).toHaveLength(1); expect(document.strokes[0].points.length).toBeGreaterThan(2);
  await page.getByRole('button', { name: 'Open note: Sketchbook', exact: true }).click();
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  const body = page.getByRole('textbox', { name: 'Note body', exact: true });
  await page.getByRole('button', { name: 'Write in note', exact: true }).click();
  await body.locator('p').first().fill('Typed beside my sketch');
  await expect(body.locator('h1')).toHaveText('Sketchbook');
  await expect(body.locator('p').first()).toHaveText('Typed beside my sketch');
  await expect(page.getByRole('region', { name: 'Markup palette' })).toBeVisible();
  expect((await stored(page)).strokes).toEqual(document.strokes);
  await page.getByRole('button', { name: 'Open note: New Note', exact: true }).click();
  await page.getByRole('button', { name: 'Open note: Sketchbook', exact: true }).click();
  await expect(body).toContainText('Typed beside my sketch');
  await expect(page.getByRole('img', { name: 'Drawing with 1 strokes' })).toBeVisible();
});

test('ink grows down the note instead of clipping at a fixed page edge', async ({ page }) => {
  await openDrawing(page); await draw(page, [[150, 570], [420, 700]]);
  const document = await stored(page);
  expect(document.strokes).toHaveLength(1);
  const bottom = Math.max(...document.strokes[0].points.map(p => p.y));
  expect(bottom).toBeGreaterThan(690); expect(document.height).toBeGreaterThan(bottom + 30);
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page); await page.reload();
  expect((await stored(page)).height).toBe(document.height);
  await expect(page.getByRole('img', { name: 'Drawing with 1 strokes' })).toBeVisible();
});

test('ink works over the title, paragraphs, and both margins without moving text', async ({ page }, testInfo) => {
  await openDrawing(page);
  await page.getByRole('button', { name: 'Write in note', exact: true }).click();
  const body = page.getByRole('textbox', { name: 'Note body' });
  await body.locator('p').first().fill('A quiet afternoon. A place for ideas.');
  const title = await body.locator('h1').evaluate(el => { const range = window.document.createRange(); range.selectNodeContents(el); const box = range.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; });
  const paragraph = (await body.locator('p').first().boundingBox())!;
  const before = await body.locator('h1').boundingBox(), paper = (await stage(page).boundingBox())!;
  const width = Number(await stage(page).getAttribute('data-world-width'));
  const world = (x: number, y: number) => [x - paper.x + (width - paper.width) / 2, y - paper.y];
  await brush(page, 'Monoline'); await color(page, '#003dff');
  const cx = title.x + title.width / 2, cy = title.y + title.height / 2;
  const circle = Array.from({ length: 33 }, (_, i) => world(cx + (title.width / 2 + 15) * Math.cos(i / 32 * Math.PI * 2), cy + (title.height / 2 + 9) * Math.sin(i / 32 * Math.PI * 2)));
  await draw(page, circle);
  await color(page, '#ff3030');
  await draw(page, [world(paragraph.x + 4, paragraph.y + 12), world(paragraph.x + 290, paragraph.y + 12)]);
  await draw(page, [world(paper.x + 15, title.y), world(paper.x + 20, paragraph.y + 50)]);
  await draw(page, [world(paper.x + paper.width - 20, title.y), world(paper.x + paper.width - 15, paragraph.y + 50)]);
  const document = await stored(page);
  expect(document.strokes).toHaveLength(4);
  await expect(body).toContainText('A quiet afternoon. A place for ideas.');
  expect(await body.locator('h1').boundingBox()).toEqual(before);
  await expect(page.locator('.drawing-node')).toHaveCount(0);
  const p = world(paragraph.x + 120, paragraph.y + 12);
  await expect.poll(async () => (await pixel(page, p[0], p[1]))[0]).toBeGreaterThan(220);
  await expect.poll(async () => (await pixel(page, p[0], p[1]))[1]).toBeLessThan(80);
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: `artifacts/full-body-markup-${testInfo.project.name}.png`, animations: 'disabled' });
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page); await page.reload();
  expect((await stored(page)).strokes).toEqual(document.strokes);
  const beforeResize = await page.locator('.page-ink-world').boundingBox(), titleBeforeResize = await body.locator('h1').boundingBox();
  await page.setViewportSize({ width: 1440, height: 840 });
  const afterResize = await page.locator('.page-ink-world').boundingBox(), titleAfterResize = await body.locator('h1').boundingBox();
  expect(afterResize!.width).toBe(beforeResize!.width);
  expect(afterResize!.x - beforeResize!.x).toBeCloseTo(titleAfterResize!.x - titleBeforeResize!.x, 1);
});

async function fixture(page: Page, content: unknown) {
  await page.goto('/'); await saved(page);
  await page.evaluate(content => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('revision-notes'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const db = open.result, transaction = db.transaction('notes', 'readwrite');
      transaction.objectStore('notes').put({ id: 'ink-fixture', title: 'Sketchbook', text: 'Sketchbook', content, createdAt: Date.now(), updatedAt: Date.now() + 1000, deletedAt: null });
      transaction.oncomplete = () => { db.close(); resolve(); }; transaction.onerror = () => reject(transaction.error);
    };
  }), content);
  await page.reload(); await expect(page.locator('.note-card.selected strong')).toHaveText('Sketchbook');
}

test('scrolled notes use document coordinates and insert shapes in the visible body', async ({ page }) => {
  await fixture(page, { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Sketchbook' }] }, ...Array.from({ length: 45 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `Paragraph ${i + 1}: a place for another thought.` }] }))] });
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  const viewport = (await page.locator('.document-scroll').boundingBox())!;
  await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2); await page.mouse.wheel(0, 700);
  await expect.poll(async () => page.locator('.document-scroll').evaluate(el => el.scrollTop)).toBeGreaterThan(600);
  const frame = (await stage(page).boundingBox())!, width = Number(await stage(page).getAttribute('data-world-width'));
  const x = (width - frame.width) / 2 + 130, y = viewport.y + 160 - frame.y;
  await draw(page, [[x, y], [x + 220, y]]);
  const document = await stored(page);
  expect(document.strokes[0].points[0].y).toBeGreaterThan(700);
  await page.getByRole('button', { name: 'Shapes', exact: true }).click(); await page.getByRole('menuitem', { name: 'Add rectangle', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resize top left', exact: true })).toBeInViewport();
  const shape = (await stored(page)).strokes[1]; expect(shape.points[0].y).toBeGreaterThan(600);
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page); await page.reload();
  const savedInk = await stored(page); expect(savedInk.strokes[0].points).toEqual(document.strokes[0].points);
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  const scroll = page.locator('.document-scroll');
  await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2); await page.mouse.wheel(0, 700);
  await expect.poll(async () => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(600);
  const canvas = stage(page).locator('canvas');
  const inkRect = (await canvas.boundingBox())!;
  expect(inkRect.y + savedInk.strokes[0].points[0].y).toBeGreaterThan(viewport.y);
  expect(inkRect.y + savedInk.strokes[0].points[0].y).toBeLessThan(viewport.y + viewport.height);
});

test('older inline drawings retain their place when edited on the whole body', async ({ page }) => {
  await fixture(page, { type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Sketchbook' }] },
    { type: 'drawing', attrs: { id: 'older-ink', document: { version: 1, width: 1000, height: 650, paper: 'plain', strokes: [{ id: 'older-stroke', tool: 'monoline', color: '#003dff', width: 5, opacity: 1, points: [{ x: 150, y: 200, pressure: 1 }, { x: 650, y: 200, pressure: 1 }] }] } } },
    { type: 'paragraph', content: [{ type: 'text', text: 'Writing after the older drawing.' }] },
  ] });
  const old = (await page.locator('.drawing-preview canvas').boundingBox())!;
  const date = await page.locator('.note-date').textContent();
  const paragraphBefore = await page.getByText('Writing after the older drawing.', { exact: true }).boundingBox();
  await page.getByRole('button', { name: 'Edit drawing', exact: true }).click();
  expect(await page.locator('.note-date').textContent()).toBe(date);
  await expect(stage(page)).toHaveAttribute('data-coordinate-mode', 'page');
  const paper = (await stage(page).boundingBox())!, width = Number(await stage(page).getAttribute('data-world-width'));
  const x = old.x + old.width * .4 - paper.x + (width - paper.width) / 2, y = old.y + old.height * 200 / 650 - paper.y;
  await expect.poll(async () => (await pixel(page, x, y))[2]).toBeGreaterThan(180);
  await color(page, '#ff3030'); await draw(page, [[200, 60], [500, 60]]);
  const ink = await stored(page); expect(ink.legacyIds).toEqual(['older-ink']); expect(ink.strokes).toHaveLength(2);
  expect(await page.getByText('Writing after the older drawing.', { exact: true }).boundingBox()).toEqual(paragraphBefore);
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page); await page.reload();
  await expect(page.locator('.drawing-node')).toHaveClass(/page-ink-spacer/);
  expect((await stored(page)).strokes).toEqual(ink.strokes);
});

test('all eight brush styles draw and retain vectors, widths, and color through reopen', async ({ page }, testInfo) => {
  await openDrawing(page);
  const names = ['Pen', 'Monoline', 'Marker', 'Pencil', 'Crayon', 'Fountain Pen', 'Reed', 'Watercolor'];
  for (let i = 0; i < names.length; i++) {
    await brush(page, names[i]);
    await color(page, i % 2 ? '#003dff' : '#ff3030');
    await draw(page, [[150, 55 + i * 65], [260, 75 + i * 65], [360, 45 + i * 65], [490, 75 + i * 65]]);
    await expect(stage(page)).toHaveAttribute('data-stroke-count', String(i + 1));
  }
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await page.getByRole('button', { name: 'Stroke width 5', exact: true }).click();
  await page.keyboard.press('Escape');
  await draw(page, [[650, 200], [820, 310]]);
  const document = await stored(page);
  expect(document.strokes.map(s => s.tool)).toEqual(['pen', 'monoline', 'marker', 'pencil', 'crayon', 'fountain', 'reed', 'watercolor', 'watercolor']);
  expect(document.strokes[8].width).toBe(42);
  expect(document.strokes[0].color).toBe('#ff3030');
  await page.getByRole('button', { name: 'Undo drawing', exact: true }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '8');
  await page.getByRole('button', { name: 'Redo drawing', exact: true }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '9');
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await saved(page); await page.reload();
  await expect(page.getByRole('img', { name: 'Drawing with 9 strokes' })).toBeVisible();
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '9');
  await expect(page.getByRole('textbox', { name: 'Note body' })).toHaveAttribute('contenteditable', 'true');
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await mkdir('artifacts', { recursive: true });
  await page.screenshot({ path: `artifacts/markup-palette-${testInfo.project.name}.png`, animations: 'disabled' });
});

test('object and pixel erasers remove the intended ink and support undo', async ({ page }) => {
  await openDrawing(page); await brush(page, 'Monoline'); await color(page, '#003dff');
  await draw(page, [[150, 200], [650, 200]]);
  await color(page, '#ff3030'); await draw(page, [[150, 350], [650, 350]]);
  await expect.poll(async () => (await pixel(page, 400, 200))[2]).toBeGreaterThan(180);
  await brush(page, 'Eraser'); await draw(page, [[400, 190], [400, 210]]);
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '1');
  await expect.poll(async () => await pixel(page, 400, 200)).toEqual([0, 0, 0, 0]);
  await page.getByRole('button', { name: 'Undo drawing', exact: true }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '2');
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await page.getByRole('button', { name: 'Pixel eraser', exact: true }).click(); await page.keyboard.press('Escape');
  await draw(page, [[400, 330], [400, 370]]);
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '3');
  await expect.poll(async () => await pixel(page, 400, 350)).toEqual([0, 0, 0, 0]);
  await expect.poll(async () => (await pixel(page, 200, 350))[0]).toBeGreaterThan(220);
  await page.getByRole('button', { name: 'Undo drawing', exact: true }).click();
  await expect.poll(async () => (await pixel(page, 400, 350))[1]).toBeLessThan(100);
});

test('rectangle and lasso selections can move, recolor, duplicate, and delete strokes', async ({ page }) => {
  await openDrawing(page); await draw(page, [[180, 180], [320, 180]]);
  await draw(page, [[650, 400], [800, 400]]);
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
  await draw(page, [[140, 140], [360, 225]]);
  await expect(page.getByRole('toolbar', { name: 'Drawing selection' })).toContainText('1 selected');
  const beforeMove = await stored(page);
  await draw(page, [[250, 180], [350, 280]]);
  await color(page, '#003dff');
  let document = await stored(page);
  // A 100-pixel gesture includes rounding at both ends in WebKit's mouse input.
  expect(Math.abs(document.strokes[0].points[0].x - beforeMove.strokes[0].points[0].x - 100)).toBeLessThan(4);
  expect(Math.abs(document.strokes[0].points[0].y - beforeMove.strokes[0].points[0].y - 100)).toBeLessThan(4);
  expect(document.strokes[0].color).toBe('#003dff');
  await page.keyboard.press('ArrowRight');
  const nudged = await stored(page);
  for (let i = 0; i < document.strokes[0].points.length; i++) {
    expect(nudged.strokes[0].points[i].x).toBeCloseTo(document.strokes[0].points[i].x + 1, 2);
    expect(nudged.strokes[0].points[i].y).toBe(document.strokes[0].points[i].y);
  }
  await page.getByRole('button', { name: 'Duplicate selection' }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '3');
  await page.getByRole('button', { name: 'Delete selection' }).click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '2');
  await page.getByRole('button', { name: 'Selection', exact: true }).click();
  await page.getByRole('button', { name: 'Lasso selection', exact: true }).click();
  await draw(page, [[620, 350], [850, 350], [850, 450], [620, 450], [620, 350]]);
  await expect(page.getByRole('toolbar', { name: 'Drawing selection' })).toContainText('1 selected');
  await page.getByRole('button', { name: 'Delete selection' }).click();
  document = await stored(page);
  expect(document.strokes).toHaveLength(1);
  expect(document.strokes[0].color).toBe('#003dff');
});

test('all eight pictured shapes insert immediately, move, and resize with handles', async ({ page }) => {
  await openDrawing(page);
  const shapes = ['line', 'arrow', 'rectangle', 'rounded rectangle', 'ellipse', 'speech bubble', 'star', 'hexagon'];
  for (let i = 0; i < shapes.length; i++) {
    await page.getByRole('button', { name: 'Shapes', exact: true }).click();
    await page.getByRole('menuitem', { name: `Add ${shapes[i]}`, exact: true }).click();
    await expect(stage(page)).toHaveAttribute('data-stroke-count', String(i + 1));
    await expect(page.getByRole('toolbar', { name: 'Drawing selection' })).toContainText('1 selected');
    const offset = i % 5 * 12, x = 140 + i % 4 * 225, y = 150 + Math.floor(i / 4) * 300;
    await draw(page, [[500 + offset, 325 + offset], [x, y]]);
    if (i === 2) {
      const handle = (await page.getByRole('button', { name: 'Resize bottom right', exact: true }).boundingBox())!;
      const canvas = (await stage(page).boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
      await page.keyboard.down('Shift');
      await page.mouse.move(handle.x + handle.width / 2 + canvas.width * .055, handle.y + handle.height / 2 + canvas.height / 650 * 25, { steps: 5 });
      await page.mouse.up(); await page.keyboard.up('Shift');
    }
    if (i === 1) {
      const handle = (await page.getByRole('button', { name: 'Resize end of line', exact: true }).boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
      await page.mouse.move(handle.x + handle.width / 2 + 30, handle.y + handle.height / 2 - 20, { steps: 5 }); await page.mouse.up();
    }
  }
  const document = await stored(page);
  expect(document.strokes.map(s => s.tool)).toEqual(['line', 'arrow', 'rectangle', 'roundedRectangle', 'ellipse', 'speechBubble', 'star', 'hexagon']);
  const square = document.strokes[2];
  expect(Math.abs(square.points[1].x - square.points[0].x)).toBeCloseTo(Math.abs(square.points[1].y - square.points[0].y), 1);
  expect(square.points[1].x - square.points[0].x).toBeGreaterThan(220);
  expect(document.strokes[1].points[1].x - document.strokes[1].points[0].x).toBeGreaterThan(240);
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page); await page.reload();
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  expect((await stored(page)).strokes).toEqual(document.strokes);
});

test('text has the reference font, size, marks, alignment, and color controls', async ({ page }) => {
  await openDrawing(page); await page.getByRole('button', { name: 'Add text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Text content' }).fill('A small thought');
  await page.getByRole('button', { name: 'Text formatting', exact: true }).click();
  for (const name of ['bold', 'italic', 'underline', 'strikethrough']) await page.getByRole('button', { name: `Drawing text ${name}`, exact: true }).click();
  await page.getByRole('combobox', { name: 'Font size' }).selectOption('32');
  await page.getByRole('combobox', { name: 'Font family' }).selectOption('Georgia');
  await page.getByRole('button', { name: 'Align text right' }).click();
  await page.getByRole('button', { name: 'Drawing text color picker' }).click();
  await page.getByRole('button', { name: 'Text color #285cf2', exact: true }).click();
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  const document = await stored(page);
  expect(document.strokes[0]).toMatchObject({ tool: 'text', text: 'A small thought', width: 32, color: '#285cf2', textStyle: { bold: true, italic: true, underline: true, strike: true, fontFamily: 'Georgia', align: 'right' } });
  await page.reload(); await page.getByRole('button', { name: 'Markup', exact: true }).click();
  expect((await stored(page)).strokes[0].text).toBe('A small thought');
});

test('color grid, RGB, hex, opacity, saved swatches, and color picking work', async ({ page }) => {
  await openDrawing(page);
  await page.getByRole('button', { name: 'Ink color' }).click();
  await expect(page.getByRole('button', { name: 'Color swatch 120', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show Colors…' }).click();
  await page.getByRole('textbox', { name: 'Hex color' }).fill('#c84a72');
  await page.getByRole('slider', { name: 'Ink opacity', exact: true }).press('End');
  await page.getByRole('slider', { name: 'Ink opacity', exact: true }).press('ArrowLeft');
  await page.getByRole('button', { name: 'Save color in slot 1', exact: true }).click();
  await page.getByRole('button', { name: 'RGB sliders', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'Red channel' })).toHaveValue('200');
  await page.getByRole('button', { name: 'Close Colors' }).click();
  await draw(page, [[160, 200], [700, 200]]);
  const document = await stored(page);
  expect(document.strokes[0]).toMatchObject({ color: '#c84a72', opacity: .99 });
  await page.getByRole('button', { name: 'Ink color' }).click(); await page.getByRole('button', { name: 'Show Colors…' }).click();
  await expect(page.getByRole('button', { name: 'Saved color 1', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pick color from drawing' }).click();
  await draw(page, [[430, 200]]);
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '1');
});

test('ruler snaps a straight stroke; PNG export contains real rendered pixels', async ({ page }) => {
  await openDrawing(page); await color(page, '#ff3030');
  await page.getByRole('button', { name: 'Ruler', exact: true }).click();
  await page.getByRole('button', { name: '0°', exact: true }).click();
  await draw(page, [[150, 80], [350, 180], [650, 130]]);
  const document = await stored(page);
  expect(document.strokes[0].points).toHaveLength(2);
  expect(document.strokes[0].points[0].y).toBe(document.strokes[0].points[1].y);
  await page.getByRole('button', { name: 'Ruler', exact: true }).click();
  await expect.poll(async () => (await pixel(page, 400, 287))[0]).toBeGreaterThan(220);
  await expect.poll(async () => (await pixel(page, 400, 287))[1]).toBeLessThan(100);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export drawing as PNG' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Drawing.png');
  const data = await readFile((await file.path())!);
  expect(data.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(data.readUInt32BE(16)).toBe(2000); expect(data.readUInt32BE(20)).toBe(1300);
});

test('photo markup preserves the attached original and survives trash/restore', async ({ page }) => {
  await openDrawing(page); await draw(page, [[120, 120], [300, 180]]); await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await page.getByRole('textbox', { name: 'Note body' }).press('ControlOrMeta+End');
  await page.getByLabel('Choose attachments').setInputFiles({ name: 'reference.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA1sAAAAASUVORK5CYII=', 'base64') });
  await page.getByRole('button', { name: 'Mark up image reference.png' }).click();
  await expect(page.locator('.drawing-node.ink-active')).toBeVisible();
  await expect(page.getByText('Loading image…')).toBeHidden();
  await brush(page, 'Pen'); await draw(page, [[150, 150], [400, 300]]);
  await page.getByRole('button', { name: 'Markup', exact: true }).click(); await saved(page);
  await page.reload();
  await expect(page.getByRole('img', { name: /Drawing with/ })).toHaveCount(2);
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Delete note', exact: true }).click();
  await page.getByRole('button', { name: 'Recently Deleted' }).click();
  await page.getByRole('button', { name: 'View drawing' }).last().click();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '1');
  await expect(page.getByRole('toolbar', { name: 'Markup tools' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await page.locator('.note-card.selected').click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Restore note', exact: true }).click();
  await page.getByRole('button', { name: 'Back to Notes' }).click();
  await page.getByRole('button', { name: 'Open note: Sketchbook' }).click();
  await expect(page.getByRole('img', { name: /Drawing with/ })).toHaveCount(2);
});

test('palette fits a narrow window and omits signature', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 600 }); await openDrawing(page);
  await page.getByRole('button', { name: 'Drawing tools', exact: true }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Watercolor', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /signature/i })).toHaveCount(0);
  const fits = await page.locator('.mac-markup-palette').evaluate(el => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight; });
  expect(fits).toBe(true);
});

test('newly inserted shapes delete with Backspace or Delete, with undo and saved removal', async ({ page }) => {
  await openDrawing(page);
  for (const [i, shape] of ['line', 'arrow', 'rectangle', 'rounded rectangle', 'ellipse', 'speech bubble', 'star', 'hexagon'].entries()) {
    await page.getByRole('button', { name: 'Shapes', exact: true }).click();
    await page.getByRole('menuitem', { name: `Add ${shape}`, exact: true }).click();
    await expect(stage(page)).toHaveAttribute('data-stroke-count', '1');
    await page.keyboard.press(i % 2 ? 'Delete' : 'Backspace');
    await expect(stage(page)).toHaveAttribute('data-stroke-count', '0');
    await page.getByRole('button', { name: 'Undo drawing', exact: true }).click();
    await expect(stage(page)).toHaveAttribute('data-stroke-count', '1');
    await page.getByRole('button', { name: 'Redo drawing', exact: true }).click();
    await expect(stage(page)).toHaveAttribute('data-stroke-count', '0');
  }
  expect((await stored(page)).strokes).toHaveLength(0);
  await page.getByRole('button', { name: 'Markup', exact: true }).click();
  await page.reload();
  expect((await stored(page)).strokes).toHaveLength(0);
  await expect(page.getByRole('textbox', { name: 'Note body' })).toContainText('Sketchbook');
});

test('reopened shapes can be clicked inside, selected, and deleted without deleting typed text', async ({ page }) => {
  await openDrawing(page);
  for (const [i, name] of ['line', 'arrow', 'rectangle', 'rounded rectangle', 'ellipse', 'speech bubble', 'star', 'hexagon'].entries()) {
    await page.getByRole('button', { name: 'Shapes', exact: true }).click();
    await page.getByRole('menuitem', { name: `Add ${name}`, exact: true }).click();
    const document = await stored(page), shape = document.strokes[0];
    await page.getByRole('button', { name: 'Markup', exact: true }).click();
    if (i === 0) await page.reload();
    await page.getByRole('button', { name: 'Markup', exact: true }).click();
    await page.getByRole('button', { name: 'Selection', exact: true }).click();
    const box = (await stage(page).boundingBox())!;
    const x = box.x + (box.width - document.width) / 2 + (shape.points[0].x + shape.points[1].x) / 2;
    const y = box.y + (shape.points[0].y + shape.points[1].y) / 2;
    await page.mouse.click(x, y);
    await expect(page.getByRole('toolbar', { name: 'Drawing selection' })).toContainText('1 selected');
    if (i % 2) await page.getByRole('button', { name: 'Delete selection', exact: true }).click();
    else await page.keyboard.press('Backspace');
    await expect(stage(page)).toHaveAttribute('data-stroke-count', '0');
    expect((await stored(page)).strokes).toHaveLength(0);
    await expect(page.getByRole('textbox', { name: 'Note body' })).toContainText('Sketchbook');
  }
});

test('deleting a shape during a move cancels the gesture and does not bring it back', async ({ page }) => {
  await openDrawing(page);
  await page.getByRole('button', { name: 'Shapes', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Add rectangle', exact: true }).click();
  const document = await stored(page), shape = document.strokes[0], box = (await stage(page).boundingBox())!;
  const x = box.x + (box.width - document.width) / 2 + (shape.points[0].x + shape.points[1].x) / 2;
  const y = box.y + (shape.points[0].y + shape.points[1].y) / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 30, y + 20);
  await page.keyboard.press('Delete');
  await page.mouse.move(x + 60, y + 40); await page.mouse.up();
  await expect(stage(page)).toHaveAttribute('data-stroke-count', '0');
  expect((await stored(page)).strokes).toHaveLength(0);
});
