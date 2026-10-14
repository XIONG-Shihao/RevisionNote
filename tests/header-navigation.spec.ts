import { test, expect, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import type { Note } from '../src/types';
import type { JSONContent } from '@tiptap/react';
import type { RevisionSection } from '../src/revisions/model';

const body = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });
async function records(page: Page): Promise<Note[]> {
  return page.evaluate(() => new Promise<Note[]>((resolve,reject)=>{
    const open=indexedDB.open('revision-notes');open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{const request=open.result.transaction('notes').objectStore('notes').getAll();request.onsuccess=()=>{resolve(request.result);open.result.close();};};
  }));
}
const paragraph = (text: string, ids: string[] = []): JSONContent => ({type:'paragraph',attrs:{revisionIds:ids},content:[{type:'text',text}]});
async function longNotes(page: Page) {
  const now=Date.now();
  const make = (id:string, title:string, offset:number): Note => {
    const revision:RevisionSection={id:`${id}-section`,name:`${title} target`,description:'',finishedAt:now-4*86400000,createdAt:now-4*86400000,intervals:[3,7],reviewed:{}};
    return {id,title,text:title,createdAt:now,updatedAt:now+60000-offset,deletedAt:null,content:{type:'doc',attrs:{revisionSections:[revision]},content:[
      {type:'heading',attrs:{level:1},content:[{type:'text',text:title}]},
      ...Array.from({length:45},(_,i)=>paragraph(`Introductory paragraph ${i+1} with enough content to require scrolling.`)),
      {type:'heading',attrs:{level:2,revisionIds:[revision.id]},content:[{type:'text',text:`${title} target content`}]},
      paragraph('The section starts here.',[revision.id]),
      ...Array.from({length:30},(_,i)=>paragraph(`Following paragraph ${i+1}.`)),
    ]}};
  };
  await page.evaluate(notes=>new Promise<void>((resolve,reject)=>{
    const open=indexedDB.open('revision-notes');open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{const tx=open.result.transaction('notes','readwrite');for(const note of notes)tx.objectStore('notes').put(note);tx.oncomplete=()=>{open.result.close();resolve();};tx.onerror=()=>reject(tx.error);};
  }),[make('long-a','Long A',0),make('long-b','Long B',100)]);
  await page.reload();await expect(body(page)).toContainText('Long A');
}
async function atTarget(page: Page, title: string) {
  const scroll=page.locator('.document-scroll');
  await expect.poll(()=>scroll.evaluate(e=>e.scrollTop)).toBeGreaterThan(1000);
  await expect.poll(async()=>{
    const box=(await body(page).getByRole('heading',{name:`${title} target content`,exact:true}).boundingBox())!;
    const viewport=(await scroll.boundingBox())!; return Math.abs(box.y-viewport.y-18);
  }).toBeLessThan(3);
}

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>{if(!localStorage.getItem('revision-notes-language'))localStorage.setItem('revision-notes-language','en');});
  await page.goto('/');await expect(body(page)).toBeVisible();
});

test('language button shows only the target language and switching preserves content',async({page})=>{
  const original=await records(page);
  await expect(page.getByRole('button',{name:'Language',exact:true})).toHaveText('中');
  await page.getByRole('button',{name:'Language',exact:true}).click();
  await expect(page.getByRole('button',{name:'语言',exact:true})).toHaveText('EN');
  await page.reload();await expect(page.getByRole('button',{name:'语言',exact:true})).toHaveText('EN');
  await page.getByRole('button',{name:'语言',exact:true}).click();
  await expect(page.getByRole('button',{name:'Language',exact:true})).toHaveText('中');expect(await records(page)).toEqual(original);
});

test('compact window strip above the toolbar centers the tools on the paper and keeps a transparent word count at the bottom right, including narrow and macOS layouts',async({page},testInfo)=>{
  for(const width of [1280,1000,760]) {
    await page.setViewportSize({width,height:840});
    for(const mac of [false,true]) {
      await page.locator('.app-shell').evaluate((element,mac)=>element.classList.toggle('macos',mac),mac);
      const sidebar=(await page.locator('.sidebar-header').boundingBox())!, toolbar=(await page.locator('.editor-toolbar').boundingBox())!;
      expect(sidebar.y).toBe(30);expect(toolbar.y).toBe(30);
      const strip=(await page.locator('.window-titlebar').boundingBox())!;expect(strip.y).toBe(0);expect(strip.height).toBe(30);expect(strip.width).toBe(width);expect(sidebar.height).toBeCloseTo(41 + 27 * 2 / 3,1);
      expect(await page.locator('.window-titlebar').evaluate(e=>getComputedStyle(e).borderBottomWidth)).toBe('1px');
      const fresh=(await page.getByRole('button',{name:'New note',exact:true}).boundingBox())!;
      const search=(await page.getByRole('searchbox',{name:'Search notes'}).boundingBox())!;
      const pill=(await page.locator('.toolbar-pill').boundingBox())!, paper=(await page.locator('.document-scroll').boundingBox())!;
      expect(pill.x+pill.width/2).toBeCloseTo(paper.x+paper.width/2,1);
      const hide=(await page.getByRole('button',{name:'Hide sidebar'}).boundingBox())!;
      expect(hide.y).toBeCloseTo(fresh.y,1);expect(hide.height).toBe(fresh.height);expect(hide.height).toBe(40);
      expect((fresh.y-sidebar.y)).toBeCloseTo(13.5 * 2 / 3,1);
      expect(search.x+search.width).toBeLessThanOrEqual(width);
      const count=(await page.locator('.note-word-count').boundingBox())!;
      expect(paper.x+paper.width-count.x-count.width).toBeCloseTo(18,0);expect(paper.y+paper.height-count.y-count.height).toBeCloseTo(12,0);
      expect(await page.locator('.note-word-count').evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await expect(page.locator('.editor-toolbar .note-word-count, .note-zoom-indicator')).toHaveCount(0);
      if(mac)expect((await page.getByRole('button',{name:'Hide sidebar'}).boundingBox())!.x).toBeLessThan(25);
      await expect(page.locator('.sidebar-heading')).toHaveText('Notes');await expect(page.locator('.sidebar-count')).toHaveText('1');
      await expect(page.locator('.document-footer')).toHaveCount(0);
      await page.getByRole('button',{name:'Text style',exact:true}).click();await expect(page.getByRole('menu',{name:'Formatting'})).toBeVisible();await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Hide sidebar'}).click();await expect(body(page)).toBeVisible();
      const show=(await page.getByRole('button',{name:'Show sidebar'}).boundingBox())!;const newCollapsed=(await page.getByRole('button',{name:'New note',exact:true}).boundingBox())!;
      expect(newCollapsed.x).toBeGreaterThan(show.x+show.width);expect(show.height).toBe(newCollapsed.height);expect(show.y).toBeCloseTo(newCollapsed.y,1);
      const collapsedPill=(await page.locator('.toolbar-pill').boundingBox())!, collapsedPaper=(await page.locator('.document-scroll').boundingBox())!;expect(collapsedPill.x+collapsedPill.width/2).toBeCloseTo(collapsedPaper.x+collapsedPaper.width/2,1);await page.getByRole('button',{name:'Show sidebar'}).click();
    }
  }
  await page.setViewportSize({width:1280,height:840});await page.locator('.app-shell').evaluate(e=>e.classList.remove('macos'));
  await expect.poll(async()=>{const pill=(await page.locator('.toolbar-pill').boundingBox())!,paper=(await page.locator('.document-scroll').boundingBox())!;return Math.abs(pill.x+pill.width/2-paper.x-paper.width/2);}).toBeLessThan(1);
  await expect.poll(async()=>{const pill=(await page.locator('.toolbar-pill').boundingBox())!,search=(await page.locator('.search-field').boundingBox())!;return search.x-pill.x-pill.width;}).toBeGreaterThan(5);
  await mkdir('artifacts',{recursive:true});await page.screenshot({path:`artifacts/compact-header-${testInfo.project.name}.png`,animations:'disabled'});
});

test('clicking the same section repeatedly jumps to its first content at any reading zoom without saving edits',async({page})=>{
  await longNotes(page);const before=await records(page);
  await page.getByRole('button',{name:'Revision sections',exact:true}).click();
  const target=page.getByRole('button',{name:'Long A target',exact:true});
  for(const zoom of [100,120,70]) {
    await page.keyboard.press('Meta+0');
    if(zoom===120){await page.keyboard.press('Meta+=');await page.keyboard.press('Meta+=');}
    if(zoom===70){for(let i=0;i<3;i++)await page.keyboard.press('Meta+-');}
    await page.locator('.document-scroll').evaluate(e=>e.scrollTo({top:0}));await target.click();await atTarget(page,'Long A');
    await page.locator('.document-scroll').evaluate(e=>e.scrollTo({top:0}));await target.click();await atTarget(page,'Long A');
    await expect(target).toHaveAttribute('aria-expanded','true');
  }
  await page.getByRole('button',{name:'Collapse section: Long A target',exact:true}).click();await expect(target).toHaveAttribute('aria-expanded','false');
  expect(await records(page)).toEqual(before);
});

test('reminders jump to the correct section across notes and when reopening the same note',async({page})=>{
  await longNotes(page);const before=await records(page);
  await page.locator('.reminders-collection').click();await page.locator('.reminder-open').filter({hasText:'Long B target'}).click();
  await expect(body(page)).toContainText('Long B');await atTarget(page,'Long B');
  await page.locator('.document-scroll').evaluate(e=>e.scrollTo({top:0}));
  await page.locator('.reminders-collection').click();await page.locator('.reminder-open').filter({hasText:'Long B target'}).click();await atTarget(page,'Long B');
  expect(await records(page)).toEqual(before);
});

test('toolbar stays fixed at the workspace center when the revision panel opens and closes',async({page})=>{
  await page.setViewportSize({width:1440,height:900});const original=await records(page);
  const assertCentered=async()=>{
    await expect.poll(async()=>{
      const tools=(await page.locator('.toolbar-pill').boundingBox())!,workspace=(await page.locator('.workspace').boundingBox())!;
      return Math.abs(tools.x+tools.width/2-workspace.x-workspace.width/2);
    }).toBeLessThan(1);
    const count=(await page.locator('.note-word-count').boundingBox())!,paper=(await page.locator('.document-scroll').boundingBox())!;
    expect(paper.x+paper.width-count.x-count.width).toBeCloseTo(18,0);
  };
  for(const key of ['End','Home']){
    await page.getByRole('separator',{name:'Resize notes sidebar'}).focus();await page.keyboard.press(key);await assertCentered();
    await page.getByRole('button',{name:'Revision sections',exact:true}).click();await assertCentered();
    await page.getByRole('button',{name:'Close revision panel',exact:true}).click();await assertCentered();
  }
  await page.keyboard.press('Meta+=');await assertCentered();
  await page.getByRole('button',{name:'Hide sidebar'}).click();await assertCentered();
  await page.getByRole('button',{name:'Show sidebar'}).click();await assertCentered();
  expect(await records(page)).toEqual(original);
});

test('transparent word count updates while typing and remains at the bottom right when scrolling',async({page})=>{
  await page.getByRole('button',{name:'New note',exact:true}).click();await expect(body(page)).toHaveAttribute('contenteditable','true');await body(page).fill('one two three');
  const count=page.locator('.note-word-count');await expect(count).toHaveText('3 words');
  await body(page).press('End');await body(page).press('Enter');await page.keyboard.insertText(Array(80).fill('line').join('\n'));
  await expect(count).toHaveText('83 words');
  const position=async()=>{
    const text=(await count.boundingBox())!,paper=(await page.locator('.document-scroll').boundingBox())!;
    expect(paper.x+paper.width-text.x-text.width).toBeCloseTo(18,0);expect(paper.y+paper.height-text.y-text.height).toBeCloseTo(12,0);
    expect(await count.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await count.evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e;})).toBe(false);
  };
  await page.locator('.document-scroll').evaluate(e=>e.scrollTop=0);await position();
  await page.locator('.document-scroll').evaluate(e=>e.scrollTop=100000);await expect.poll(()=>page.locator('.document-scroll').evaluate(e=>e.scrollTop)).toBeGreaterThan(1000);await position();
  await page.getByRole('button',{name:'Switch to dark mode'}).click();await position();
});

test('sidebar toggles never paint tools or share over the search field or away from center', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1080, height: 840 });
  for (let toggle = 0; toggle < 6; toggle++) {
    const frames = await page.evaluate(async () => {
      const samples: { center: number; gap: number; overlaps: boolean }[] = [];
      const button = document.querySelector<HTMLButtonElement>('.sidebar-collapsed .show-sidebar') ?? document.querySelector<HTMLButtonElement>('.sidebar-toggle')!;
      button.click();
      for (let frame = 0; frame < 8; frame++) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const workspace = document.querySelector('.workspace')!.getBoundingClientRect();
        const pill = document.querySelector('.toolbar-pill')!.getBoundingClientRect();
        const share = document.querySelector('.share-trigger')!.getBoundingClientRect();
        const search = document.querySelector('.search-field')!.getBoundingClientRect();
        samples.push({ center: Math.abs(pill.left + pill.width / 2 - workspace.left - workspace.width / 2), gap: share.left - pill.right, overlaps: search.top < share.bottom && search.bottom > share.top && search.left < share.right });
      }
      return samples;
    });
    for (const frame of frames) { expect(frame.center).toBeLessThan(1); expect(frame.gap).toBeGreaterThanOrEqual(11); expect(frame.overlaps).toBe(false); }
  }
  expect(errors).toEqual([]);
});
