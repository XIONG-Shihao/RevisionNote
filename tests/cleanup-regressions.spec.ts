import { test, expect, type Page } from '@playwright/test';
import type { Editor, JSONContent } from '@tiptap/core';
import type { Drawing, Stroke } from '../src/drawing/model';
import type { RevisionSection } from '../src/revisions/model';

const body = (page: Page) => page.locator('.tiptap');
const saved = (page: Page) => expect(page.locator('.app-shell')).toHaveAttribute('data-save-state', 'saved');
const content = (page: Page) => body(page).evaluate(element => (element as HTMLElement & { editor: Editor }).editor.getJSON());
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('revision-notes-language', 'en'));
  await page.goto('/'); await expect(body(page)).toContainText('A little space for your thoughts');
  await page.getByRole('button', { name:'New note', exact:true }).click();
  await expect(body(page)).toHaveText('');
});

async function seed(page: Page, blocks: JSONContent[], sections: RevisionSection[], ink?: Drawing) {
  await body(page).evaluate((element, data) => {
    const editor = (element as HTMLElement & { editor: Editor }).editor;
    editor.commands.setContent({ type:'doc',content:[{ type:'heading',attrs:{ level:1 },content:[{ type:'text',text:'清理回归测试 Cleanup regression' }] }, ...data.blocks] });
    editor.commands.command(({ tr }) => {
      tr.setDocAttribute('revisionSections', data.sections);
      if (data.ink) tr.setDocAttribute('pageInk', data.ink);
      return true;
    });
  }, { blocks, sections, ink });
  await saved(page);
}
const section = (id: string): RevisionSection => ({ id,name:`复习章节 ${id}`,description:'保留首次完成日期。',finishedAt:Date.now() - 4 * 86400000,createdAt:Date.now() - 4 * 86400000,intervals:[1,3,7],reviewed:{} });
const paragraph = (id: string, text: string): JSONContent => ({ type:'paragraph',attrs:{ revisionIds:id ? [id] : [] },content:[{ type:'text',text }] });

test('hundreds of selected objects keep vectors, undo/redo and revision dates through language, zoom and reopen', async ({ page }) => {
  const strokes: Stroke[] = Array.from({ length:300 }, (_, i) => ({ id:`shape-${i}`,tool:'rectangle',color:'#222222',opacity:1,width:2,
    points:[{ x:220 + i % 20 * 20,y:180 + Math.floor(i / 20) * 18,pressure:1 },{ x:230 + i % 20 * 20,y:190 + Math.floor(i / 20) * 18,pressure:1 }] }));
  strokes.push({ id:'text-zh',tool:'text',text:'中文标注 Anatomy',color:'#222222',opacity:1,width:24,points:[{ x:380,y:520,pressure:1 }],textStyle:{ fontFamily:'Helvetica',bold:true,italic:false,underline:false,strike:false,align:'left' } });
  const ink: Drawing = { version:1,width:1000,height:650,paper:'plain',strokes };
  await seed(page, [paragraph('due','中文与 English 内容保持原样。')], [section('due')], ink);
  const original = await content(page);
  await page.getByRole('button', { name:'Markup', exact:true }).click();
  const stage = page.locator('.drawing-stage'), canvas = stage.locator('canvas');
  await expect(stage).toHaveAttribute('data-stroke-count','301');
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(1);
  const englishPixels = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await page.getByRole('button', { name:'Language', exact:true }).click();
  await page.keyboard.press('Meta+='); await page.keyboard.press('Meta+0');
  await expect(page.locator('.note-page')).toHaveAttribute('data-zoom','100');
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).toBe(englishPixels);
  expect(await content(page)).toEqual(original);
  // Count work in long array membership searches, not elapsed time. Selecting
  // all objects formerly scanned this growing array once for every stroke.
  await page.evaluate(() => {
    const state = window as unknown as { selectionScanWork:number }; state.selectionScanWork = 0;
    const includes = Array.prototype.includes;
    Array.prototype.includes = function(value, ...rest) {
      if (this.length >= 300 && typeof value === 'string' && value.startsWith('shape-')) state.selectionScanWork += this.length;
      return includes.call(this, value, ...rest);
    };
  });
  await stage.focus(); await page.keyboard.press('Meta+a'); await page.keyboard.press('ArrowRight'); await saved(page);
  let next = await content(page);
  expect((next.attrs!.pageInk as Drawing).strokes.map(stroke => stroke.points[0].x)).toEqual(strokes.map(stroke => stroke.points[0].x + 1));
  await page.getByRole('button', { name:'复制选中对象', exact:true }).click();
  await expect(stage).toHaveAttribute('data-stroke-count','602');
  await page.getByRole('button', { name:'删除选中对象', exact:true }).click();
  await expect(stage).toHaveAttribute('data-stroke-count','301');
  await page.keyboard.press('Meta+z'); await expect(stage).toHaveAttribute('data-stroke-count','602');
  await page.keyboard.press('Meta+y'); await expect(stage).toHaveAttribute('data-stroke-count','301');
  expect(await page.evaluate(() => (window as unknown as { selectionScanWork:number }).selectionScanWork)).toBe(0);
  await saved(page); next = await content(page);
  expect(next.attrs!.revisionSections).toEqual(original.attrs!.revisionSections);
  expect(next.content).toEqual(original.content);
  await page.getByRole('button', { name:'标记', exact:true }).click();
  await page.reload(); await expect(body(page)).toContainText('Cleanup regression');
  expect(await content(page)).toEqual(next);
});

test('many table sections retain complete/partial bounds without all-container scans, and survive language switching', async ({ page }) => {
  const sections = Array.from({ length:120 }, (_, i) => section(String(i)));
  const blocks: JSONContent[] = sections.map((item, i) => ({ type:'table',content:[{ type:'tableRow',content:[
    { type:'tableCell',content:[paragraph(item.id, `章节 ${i} 左侧`)] },
    { type:'tableCell',content:[paragraph(i % 2 ? '' : item.id, `章节 ${i} 右侧`)] },
  ] }] }));
  await seed(page, blocks, sections);
  await expect(page.locator('.revision-outline')).toHaveCount(120);
  const original = await content(page);
  await page.evaluate(() => {
    const state = window as unknown as { containerChecks:number }; state.containerChecks = 0;
    const contains = Node.prototype.contains;
    Node.prototype.contains = function(node) {
      if (this instanceof Element && this.matches('li,blockquote,table,.tableWrapper')) state.containerChecks++;
      return contains.call(this,node);
    };
  });
  await body(page).evaluate(element => {
    const editor = (element as HTMLElement & { editor: Editor }).editor;
    editor.view.dispatch(editor.state.tr.setMeta('auditOutlines',true));
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await page.evaluate(() => (window as unknown as { containerChecks:number }).containerChecks)).toBeLessThan(240);
  const first = (await body(page).locator('table').nth(0).boundingBox())!;
  const outline = (await page.locator('.revision-outline[data-revision-section="0"]').boundingBox())!;
  expect(outline.y).toBeLessThan(first.y); expect(outline.y + outline.height).toBeGreaterThan(first.y + first.height);
  const rects = await page.locator('.revision-outline').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()));
  await page.getByRole('button', { name:'Language', exact:true }).click();
  await expect.poll(() => page.locator('.revision-outline').evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()))).toEqual(rects);
  await page.getByRole('button', { name:'复习分节', exact:true }).click();
  await expect(page.locator('.revision-card')).toHaveCount(120);
  await expect(page.getByText('内容已移除', { exact:true })).toHaveCount(0);
  await page.locator('.section-disclosure').first().click();
  await page.getByRole('button', { name:'本节复习完成', exact:true }).click();
  await expect(page.locator('.revision-outline')).toHaveCount(119);
  const next = await content(page);
  expect(next.attrs!.revisionSections[0].finishedAt).toBe(original.attrs!.revisionSections[0].finishedAt);
  expect(next.attrs!.revisionSections[0].reviewed['7']).toBeUndefined();
  await saved(page); await page.reload(); await expect(page.locator('.revision-outline')).toHaveCount(119);
  expect(await content(page)).toEqual(next);
});
