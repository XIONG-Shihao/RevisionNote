import { test, expect } from '@playwright/test';
import type { Editor } from '@tiptap/core';
import { NoteWordCounter } from '../src/wordCount';
import { wordCount, type Locale } from '../src/i18n';

for (const locale of ['en', 'zh-CN'] as Locale[]) test(`cached word counts match full segmentation for ${locale}, including edits and removed lines`, () => {
  const counter = new NoteWordCounter();
  const samples = ['细胞、组织与器官。 English words\n中文标点，多个词语。\n👩‍⚕️ e-mail 42', 'a\r\nb\n\n中文\n中文', '\n\n', '第一节\n第二节', '第二节', 'replaced 全部替换'];
  for (const text of samples) expect(counter.count(text, locale)).toBe(wordCount(text, locale));
});

test('changing one line only segments the changed line, and language caches remain independent', () => {
  const segment = Intl.Segmenter.prototype.segment;
  const calls: string[] = [];
  Intl.Segmenter.prototype.segment = function(text: string) { calls.push(text); return segment.call(this, text); };
  try {
    const counter = new NoteWordCounter();
    const text = Array.from({length:1000}, (_, i) => `第 ${i} 行 paragraph`).join('\n');
    counter.count(text, 'en'); calls.length = 0;
    const edited = text.replace('第 500 行 paragraph', '修改 第 500 行 paragraph');
    counter.count(edited, 'en'); expect(calls).toEqual(['修改 第 500 行 paragraph']);
    calls.length = 0; counter.count(edited, 'zh-CN'); expect(calls).toHaveLength(1000);
    calls.length = 0; counter.count(edited, 'en'); expect(calls).toEqual([]);
  } finally { Intl.Segmenter.prototype.segment = segment; }
});

test('offscreen media loads on approach; drawings release raster memory without changing geometry or note data', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('revision-notes-language', 'en');
    const state = window as unknown as { blobLoads: number }; state.blobLoads = 0;
    const create = URL.createObjectURL;
    URL.createObjectURL = function(blob: Blob | MediaSource) { state.blobLoads++; return create.call(this, blob); };
  });
  await page.goto('/'); await expect(page.locator('.tiptap')).toBeVisible();
  await page.getByRole('button', {name:'New note',exact:true}).click();
  await expect(page.locator('.tiptap')).toHaveText('');
  await page.locator('.tiptap').evaluate(async element => {
    const editor = (element as HTMLElement & {editor:Editor}).editor;
    const noteId = element.getAttribute('data-note-id')!;
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII='), c => c.charCodeAt(0));
    const wav = new ArrayBuffer(44 + 16000 * 2), v = new DataView(wav);
    const str = (at:number, text:string) => [...text].forEach((c,i) => v.setUint8(at+i,c.charCodeAt(0)));
    str(0,'RIFF'); v.setUint32(4,wav.byteLength-8,true); str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,wav.byteLength-44,true);
    const image = {id:'far-image',noteId,name:'far.png',mime:'image/png',size:png.byteLength};
    const audio = {id:'far-audio',noteId,name:'far.wav',mime:'audio/wav',size:wav.byteLength};
    const photo = {...image,id:'far-photo-drawing',name:'annotated.png'};
    await new Promise<void>((resolve,reject)=>{const open=indexedDB.open('revision-notes');open.onsuccess=()=>{const db=open.result,tx=db.transaction('attachments','readwrite');for(const a of [image,audio,photo])tx.objectStore('attachments').put({...a,data:a.mime.startsWith('audio')?wav:png.buffer});tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
    const drawing = {version:1,width:1000,height:650,paper:'plain',background:photo,strokes:[{id:'shape',tool:'rectangle',color:'#ff0000',width:4,opacity:1,points:[{x:100,y:100,pressure:1},{x:300,y:300,pressure:1}]}]};
    editor.commands.setContent({type:'doc',content:[{type:'heading',attrs:{level:1},content:[{type:'text',text:'Media performance regression'}]},...Array.from({length:80},(_,i)=>({type:'paragraph',content:[{type:'text',text:`第 ${i} 段 · unchanged text.`}]})),{type:'attachment',attrs:image},{type:'attachment',attrs:audio},{type:'drawing',attrs:{id:'offscreen-drawing',document:drawing}},{type:'paragraph'}]});
  });
  await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state','saved');
  const json = await page.locator('.tiptap').evaluate(el => (el as HTMLElement & {editor:Editor}).editor.getJSON());
  const canvas = page.locator('.drawing-preview canvas');
  const size = await canvas.boundingBox();
  await expect.poll(() => canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBe(1);
  expect(await page.evaluate(()=>(window as unknown as {blobLoads:number}).blobLoads)).toBe(0);
  const exported = await page.locator('.tiptap').evaluate(async el => {
    const editor = (el as HTMLElement & {editor:Editor}).editor;
    const modulePath = '/src/export/notes.ts';
    const { buildNoteExport } = await import(/* @vite-ignore */ modulePath);
    const now = Date.now();
    const note = {id:el.getAttribute('data-note-id'),title:'Offscreen export',text:editor.getText(),content:editor.getJSON(),createdAt:now,updatedAt:now,deletedAt:null};
    const result = await buildNoteExport(note, 'pdf', editor);
    const document = new DOMParser().parseFromString(result.html, 'text/html');
    const original = document.querySelector<HTMLImageElement>('img[alt="far.png"]');
    const ink = [...document.images].find(image => image.alt === 'Drawing');
    if (!ink) throw new Error('Offscreen drawing missing in PDF');
    const decoded = new Image(); decoded.src = ink.src; await decoded.decode();
    return {photo:original?.src.startsWith('data:image/png'),inkWidth:decoded.naturalWidth,bytes:result.data.length};
  });
  expect(exported.photo).toBe(true); expect(exported.inkWidth).toBeGreaterThan(100);expect(exported.bytes).toBeGreaterThan(1000);
  await page.locator('.attachment-node').first().scrollIntoViewIfNeeded();
  await expect(page.locator('.attachment-node img')).toBeVisible();
  const audio = page.locator('audio');await expect(audio).toBeVisible();
  await expect.poll(() => audio.evaluate((el:HTMLAudioElement)=>el.duration)).toBe(1);
  await expect(audio).toHaveAttribute('preload','metadata');
  await canvas.scrollIntoViewIfNeeded();
  await expect.poll(() => canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBeGreaterThan(1);
  expect((await canvas.boundingBox())!.height).toBe(size!.height);
  await audio.evaluate((el:HTMLAudioElement)=>el.play());
  const source = await audio.getAttribute('src');
  await page.locator('.document-scroll').evaluate(el=>{el.scrollTop=0;});
  await expect.poll(() => canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBe(1);
  expect(await audio.getAttribute('src')).toBe(source);
  await page.getByRole('button',{name:'Language',exact:true}).click();
  expect(await audio.getAttribute('src')).toBe(source);
  expect(await page.locator('.tiptap').evaluate(el => (el as HTMLElement & {editor:Editor}).editor.getJSON())).toEqual(json);
  await page.locator('.document-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect.poll(() => canvas.evaluate((el:HTMLCanvasElement)=>el.width*el.height)).toBeGreaterThan(1);
  await canvas.evaluate((el:HTMLCanvasElement)=>{const ctx=el.getContext('2d')!;if(!ctx.getImageData(0,0,el.width,el.height).data.some(v=>v))throw new Error('Returning drawing is blank');});
});

test('cursor transactions skip outline measurements and page-ink edits skip anchor traversal', async ({ page }) => {
  await page.addInitScript(()=>localStorage.setItem('revision-notes-language','en'));
  await page.goto('/');await expect(page.locator('.tiptap')).toContainText('A little space for your thoughts');await page.getByRole('button',{name:'New note',exact:true}).click();
  await expect(page.locator('.tiptap')).toHaveText('');
  await page.locator('.tiptap').evaluate(el=>{
    const editor=(el as HTMLElement & {editor:Editor}).editor, now=Date.now();
    editor.commands.setContent({type:'doc',content:Array.from({length:400},(_,i)=>({type:'paragraph',attrs:{revisionIds:['shared']},content:[{type:'text',text:`Paragraph ${i} 保持分节链接。`}]}))});
    editor.commands.command(({tr})=>{tr.setDocAttribute('revisionSections',[{id:'shared',name:'Mixed section',description:'',finishedAt:now-86400000*4,createdAt:now-86400000*4,intervals:[1,7],reviewed:{}}]).setMeta('revisionMetadata',true);return true;});
  });
  await expect(page.locator('.revision-outline')).toHaveCount(1);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const work=await page.locator('.tiptap').evaluate(async el=>{
    const editor=(el as HTMLElement & {editor:Editor}).editor;
    const rect=Element.prototype.getBoundingClientRect;
    let reads=0;Element.prototype.getBoundingClientRect=function(){if(this.matches('[data-revision-block]'))reads++;return rect.call(this);};
    try {for(let i=0;i<6;i++){editor.commands.setTextSelection(5+i);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}return reads;}finally{Element.prototype.getBoundingClientRect=rect;}
  });expect(work).toBe(0);
  const visits=await page.locator('.tiptap').evaluate(el=>{
    const editor=(el as HTMLElement & {editor:Editor}).editor, old=editor.state.doc;
    const descendants=old.descendants;let visits=0;
    old.descendants=function(...args:Parameters<typeof descendants>){visits++;return descendants.apply(this,args);};
    try{editor.commands.command(({tr})=>{tr.setDocAttribute('pageInk',{version:1,width:1000,height:650,paper:'plain',strokes:[]});return true;});return visits;}finally{old.descendants=descendants;}
  });expect(visits).toBe(0);
});

test('drawing over thousands of existing strokes repaints the new stroke and preserves saved vectors', async ({ page }) => {
  await page.addInitScript(()=>localStorage.setItem('revision-notes-language','en'));
  await page.goto('/'); await expect(page.locator('.tiptap')).toContainText('A little space for your thoughts');
  await page.getByRole('button',{name:'New note',exact:true}).click(); await expect(page.locator('.tiptap')).toHaveText('');
  await page.locator('.tiptap').evaluate(el=>{
    const editor=(el as HTMLElement & {editor:Editor}).editor;
    editor.commands.insertContent('Large drawing');
    editor.commands.command(({tr})=>{tr.setDocAttribute('pageInk',{version:1,width:1000,height:650,paper:'plain',strokes:Array.from({length:1000},(_,i)=>({id:`ink-${i}`,tool:'monoline',color:'#dd2222',opacity:1,width:2,points:Array.from({length:30},(_,j)=>({x:130+i%40*16+j,y:100+Math.floor(i/40)*16,pressure:1}))}))});return true;});
  });
  await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state','saved');
  await page.getByRole('button',{name:'Markup',exact:true}).click();
  const stage=page.locator('.drawing-stage'); await expect(stage).toHaveAttribute('data-stroke-count','1000');
  const box=(await stage.boundingBox())!;
  await page.mouse.move(box.x+260,box.y+260);await page.mouse.down();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.evaluate(()=>{
    const state=window as unknown as {inkSegments:number;restoreInk:()=>void};state.inkSegments=0;
    const original=CanvasRenderingContext2D.prototype.quadraticCurveTo;
    CanvasRenderingContext2D.prototype.quadraticCurveTo=function(...args){state.inkSegments++;return original.apply(this,args);};
    state.restoreInk=()=>{CanvasRenderingContext2D.prototype.quadraticCurveTo=original;};
  });
  for(let i=1;i<=8;i++)await page.mouse.move(box.x+260+i*10,box.y+260+Math.sin(i)*10);
  const work=await page.evaluate(()=>{const state=window as unknown as {inkSegments:number;restoreInk:()=>void};state.restoreInk();return state.inkSegments;});
  expect(work).toBeGreaterThan(0);expect(work).toBeLessThan(1000);
  await page.mouse.up();await expect(stage).toHaveAttribute('data-stroke-count','1001');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-save-state','saved');
  const counts=await page.locator('.tiptap').evaluate(el=>{const ink=(el as HTMLElement & {editor:Editor}).editor.getJSON().attrs!.pageInk;return ink.strokes.map((stroke:{points:unknown[]})=>stroke.points.length);});
  expect(counts.slice(0,1000)).toEqual(Array(1000).fill(30));expect(counts[1000]).toBeGreaterThan(2);
});
