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

test('compact window strip above the toolbar places count and zoom between New note and Text style, including narrow and macOS layouts',async({page},testInfo)=>{
  for(const width of [1280,1000,760]) {
    await page.setViewportSize({width,height:840});
    for(const mac of [false,true]) {
      await page.locator('.app-shell').evaluate((element,mac)=>element.classList.toggle('macos',mac),mac);
      const sidebar=(await page.locator('.sidebar-header').boundingBox())!, toolbar=(await page.locator('.editor-toolbar').boundingBox())!;
      expect(sidebar.y).toBe(30);expect(toolbar.y).toBe(30);
      const strip=(await page.locator('.window-titlebar').boundingBox())!;expect(strip.y).toBe(0);expect(strip.height).toBe(30);expect(strip.width).toBe(width);expect(toolbar.height).toBe(sidebar.height);
      const fresh=(await page.getByRole('button',{name:'New note',exact:true}).boundingBox())!;
      const meta=(await page.locator('.note-reading-controls').boundingBox())!;
      const style=(await page.getByRole('button',{name:'Text style',exact:true}).boundingBox())!;
      const search=(await page.getByRole('searchbox',{name:'Search notes'}).boundingBox())!;
      expect(meta.x).toBeGreaterThan(fresh.x+fresh.width);expect(style.x).toBeGreaterThan(meta.x+meta.width);
      expect(search.x).toBeGreaterThan(style.x+style.width);expect(search.x+search.width).toBeLessThanOrEqual(width);
      if(mac)expect((await page.getByRole('button',{name:'Hide sidebar'}).boundingBox())!.x).toBeLessThan(25);
      await expect(page.locator('.sidebar-heading')).toHaveText('Notes');await expect(page.locator('.sidebar-count')).toHaveText('1');
      await expect(page.locator('.document-footer')).toHaveCount(0);
      await page.getByRole('button',{name:'Text style',exact:true}).click();await expect(page.getByRole('menu',{name:'Formatting'})).toBeVisible();await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Hide sidebar'}).click();await expect(body(page)).toBeVisible();
      const show=(await page.getByRole('button',{name:'Show sidebar'}).boundingBox())!;const newCollapsed=(await page.getByRole('button',{name:'New note',exact:true}).boundingBox())!;
      expect(newCollapsed.x).toBeGreaterThan(show.x+show.width);await page.getByRole('button',{name:'Show sidebar'}).click();
    }
  }
  await page.setViewportSize({width:1280,height:840});await page.locator('.app-shell').evaluate(e=>e.classList.remove('macos'));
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
