import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';
import type { JSONContent } from '@tiptap/react';
import type { RevisionSection } from '../src/revisions/model';

test.use({ timezoneId: 'Asia/Singapore' });
const body = (page: Page) => page.getByRole('textbox', { name: '笔记正文', exact: true });
const outline = (page: Page, id: string) => page.locator(`.revision-outline[data-revision-section="${id}"]`);
const timestamp = (value: string) => new Date(value).getTime();
const section = (id: string, name: string, finished: string, intervals = [3,7]): RevisionSection => ({ id, name, description: '', finishedAt: timestamp(finished), createdAt: timestamp(finished), intervals, reviewed: {} });
const paragraph = (text: string, ids: string[] = []): JSONContent => ({ type:'paragraph', attrs:{ revisionIds:ids }, content:[{ type:'text', text }] });
const heading = (text: string, ids: string[] = []): JSONContent => ({ ...paragraph(text,ids), type:'heading', attrs:{ level:2, revisionIds:ids } });
function fixtures(now: number): Note[] {
  const today = section('today','今日章节','2026-10-10T23:30:00+08:00');
  const other = section('other','另一今日章节','2026-10-10T12:00:00+08:00');
  const overdue = section('overdue','逾期章节','2026-10-05T12:00:00+08:00',[3,7,10]);
  const tomorrow = section('tomorrow','明日章节','2026-10-11T12:00:00+08:00');
  const make = (id: string, title: string, sections: RevisionSection[], content: JSONContent[], deletedAt: number | null = null): Note => ({ id, title, text: title, createdAt:now, updatedAt:now + (id === 'main' ? 60000 : 0), deletedAt, content:{ type:'doc', attrs:{ revisionSections:sections }, content:[{ type:'heading',attrs:{level:1},content:[{type:'text',text:title}] },...content] } });
  return [
    make('main','复习状态练习',[today,other,overdue,tomorrow],[
      heading('01 今日章节',['today']), paragraph('提醒时间是今晚 23:30，但整个今天都应显示黄色。',['today']),
      { type:'bulletList',content:[{type:'listItem',content:[paragraph('列表要点一',['today'])]},{type:'listItem',content:[paragraph('列表要点二',['today'])]}] },
      { type:'blockquote',content:[paragraph('引用也属于同一个分节。',['today'])] },
      { type:'table',content:[{type:'tableRow',content:[{type:'tableCell',content:[paragraph('表格内容',['today'])]},{type:'tableCell',content:[paragraph('同属今日章节',['today'])]}]}] },
      heading('02 逾期章节',['overdue']),paragraph('两个间隔均已逾期，这个分节仍只计一次。',['overdue']),
      heading('03 另一今日章节',['other']),paragraph('完成后，黄色虚线框应消失。',['other']),
      heading('04 明日章节',['tomorrow']),paragraph('明天之前不应显示虚线框。',['tomorrow']),
    ]),
    make('yellow','仅今日到期',[today],[paragraph('仅含黄色分节。',['today'])]),
    make('removed','内容已移除的分节',[overdue],[paragraph('没有关联文字')]),
    make('trash','已删除的逾期笔记',[overdue],[paragraph('暂停提醒。',['overdue'])],now),
  ];
}
async function seed(page: Page, now = timestamp('2026-10-13T17:00:00+08:00'), freeze = false) {
  await page.clock.install({ time: new Date(freeze ? now - 10000 : now) });
  if (freeze) await page.clock.pauseAt(new Date(now));
  await page.goto('/'); await expect(body(page)).toBeVisible();
  await page.evaluate(notes => new Promise<void>((resolve,reject) => {
    const open = indexedDB.open('revision-notes'); open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx=open.result.transaction('notes','readwrite'); for(const note of notes) tx.objectStore('notes').put(note); tx.oncomplete=()=>{ open.result.close();resolve(); }; tx.onerror=()=>reject(tx.error); };
  }),fixtures(now));
  await page.reload(); await expect(body(page)).toContainText('复习状态练习');
}
async function stored(page: Page, id = 'main'): Promise<Note> {
  await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state','saved');
  return page.evaluate(id=>new Promise<Note>((resolve,reject)=>{
    const open=indexedDB.open('revision-notes');open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{const request=open.result.transaction('notes').objectStore('notes').get(id);request.onsuccess=()=>{resolve(request.result);open.result.close();};};
  }),id);
}
const counters = async (page: Page, today: number, overdue: number, total: number) => {
  await expect(page.locator('.revision-bell-counts')).toHaveText(`${today}|${overdue}`);
  await expect(page.locator('.revision-section-total')).toHaveText(String(total));
};

test('calendar-day boxes, section counts and card dots agree; removed-content reminders remain and trash is paused',async({page})=>{
  await seed(page);await counters(page,2,1,5);
  await expect(outline(page,'today')).toHaveCount(1);await expect(outline(page,'today')).toHaveAttribute('data-revision-urgency','today');
  await expect(outline(page,'overdue')).toHaveCount(1);await expect(outline(page,'overdue')).toHaveAttribute('data-revision-urgency','overdue');
  await expect(outline(page,'tomorrow')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'打开笔记：复习状态练习',exact:true}).locator('.note-revision-dot')).toHaveClass(/revision-overdue/);
  await expect(page.getByRole('button',{name:'打开笔记：仅今日到期',exact:true}).locator('.note-revision-dot')).toHaveClass(/revision-today/);
  await expect(page.locator('.window-titlebar')).toBeEmpty();await expect(page.locator('.device-label')).toHaveCount(0);
  await expect(page.getByText('保存在此设备上',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'最近删除',exact:true}).click();
  await expect(page.locator('.note-revision-dot')).toHaveCount(0);await expect(page.locator('.revision-outline')).toHaveCount(0);
  await counters(page,0,0,5);
});

test('one box surrounds headings, paragraphs, lists, quotes and tables; zoom, reflow and themes preserve data',async({page},testInfo)=>{
  await seed(page);const original=await stored(page);
  const checkBounds = async () => {
    await expect.poll(async () => {
      const box=(await outline(page,'today').boundingBox())!;
      const first=(await body(page).locator('h2').first().boundingBox())!;
      const last=(await body(page).locator('table').first().boundingBox())!;
      return box.y < first.y && box.y+box.height >= last.y+last.height-2 && box.x < first.x && box.x+box.width > first.x+first.width;
    }).toBe(true);
    await expect(outline(page,'today')).toHaveCSS('border-top-style','dashed');
  };
  await expect(outline(page,'today')).toBeVisible();await checkBounds();
  await page.keyboard.press('Meta+=');await page.keyboard.press('Meta+=');await expect(page.locator('.note-page')).toHaveAttribute('data-zoom','120');await checkBounds();
  await page.getByRole('button',{name:'复习分节',exact:true}).click();await page.setViewportSize({width:1000,height:840});await checkBounds();
  await page.getByRole('button',{name:'切换为暗色模式'}).click();await checkBounds();
  expect(await stored(page)).toEqual(original);
  await mkdir('artifacts',{recursive:true});await page.screenshot({animations:'disabled',path:`artifacts/revision-status-dark-${testInfo.project.name}.png`});
  await page.getByRole('button',{name:'关闭复习面板'}).click();await page.keyboard.press('Meta+0');await page.setViewportSize({width:1280,height:840});
  await page.getByRole('button',{name:'切换为浅色模式'}).click();
  await mkdir('artifacts',{recursive:true});await page.screenshot({animations:'disabled',path:`artifacts/revision-status-${testInfo.project.name}.png`});
  await page.reload();await expect(outline(page,'today')).toBeVisible();expect(await stored(page)).toEqual(original);
});

test('section completion clears all current reminders, updates red-to-yellow card priority, and keeps future dates',async({page})=>{
  await seed(page);const before=await stored(page);
  await page.getByRole('button',{name:'复习分节',exact:true}).click();await page.getByRole('button',{name:'逾期章节',exact:true}).click();
  await page.getByRole('button',{name:'本节复习完成',exact:true}).click();await counters(page,2,0,4);await expect(outline(page,'overdue')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'打开笔记：复习状态练习',exact:true}).locator('.note-revision-dot')).toHaveClass(/revision-today/);
  let after=await stored(page);const red=after.content.attrs!.revisionSections.find((s:RevisionSection)=>s.id==='overdue');
  expect(Object.keys(red.reviewed).sort()).toEqual(['3','7']);expect(red.reviewed['10']).toBeUndefined();expect(red.finishedAt).toBe(before.content.attrs!.revisionSections[2].finishedAt);expect(after.updatedAt).toBe(before.updatedAt);
  await page.getByRole('button',{name:'今日章节',exact:true}).click();await page.getByRole('button',{name:'本节复习完成',exact:true}).click();await counters(page,1,0,3);
  await page.getByRole('button',{name:'另一今日章节',exact:true}).click();await page.getByRole('button',{name:'本节复习完成',exact:true}).click();await counters(page,0,0,2);
  await expect(page.getByRole('button',{name:'打开笔记：复习状态练习',exact:true}).locator('.note-revision-dot')).toHaveCount(0);
  await expect(page.locator('.revision-outline')).toHaveCount(0);after=await stored(page);
  await page.reload();await counters(page,0,0,2);expect(await stored(page)).toEqual(after);
});

test('midnight changes today to overdue and activates tomorrow without editing the note',async({page})=>{
  await seed(page,timestamp('2026-10-13T23:59:59+08:00'),true);const original=await stored(page);await counters(page,2,1,5);
  await page.clock.runFor(2000);await counters(page,1,3,6);
  await expect(outline(page,'today')).toHaveAttribute('data-revision-urgency','overdue');
  await expect(outline(page,'tomorrow')).toHaveAttribute('data-revision-urgency','today');expect(await stored(page)).toEqual(original);
});

test('noncontiguous section content forms separate boxes around its own blocks and completion removes both',async({page})=>{
  await seed(page);
  await body(page).evaluate(element=>{
    const editor=(element as HTMLElement & {editor:import('@tiptap/core').Editor}).editor;
    editor.commands.setContent({type:'doc',attrs:editor.state.doc.attrs,content:[
      {type:'heading',attrs:{level:1},content:[{type:'text',text:'复习状态练习'}]},
      {type:'paragraph',attrs:{revisionIds:['today']},content:[{type:'text',text:'第一段属于分节'}]},
      {type:'paragraph',content:[{type:'text',text:'无关联内容'}]},
      {type:'paragraph',attrs:{revisionIds:['today']},content:[{type:'text',text:'第三段属于分节'}]},
    ]});
  });
  await expect(outline(page,'today')).toHaveCount(2);
  const boxes=await outline(page,'today').evaluateAll(elements=>elements.map(e=>e.getBoundingClientRect().toJSON()));
  const unrelated=(await body(page).locator('p').nth(1).boundingBox())!;
  expect(boxes[0].y+boxes[0].height).toBeLessThan(unrelated.y+unrelated.height/2);expect(boxes[1].y).toBeGreaterThan(unrelated.y+unrelated.height/2);
  await page.getByRole('button',{name:'复习分节',exact:true}).click();await page.getByRole('button',{name:'今日章节',exact:true}).click();
  await page.getByRole('button',{name:'本节复习完成',exact:true}).click();await expect(outline(page,'today')).toHaveCount(0);
});
