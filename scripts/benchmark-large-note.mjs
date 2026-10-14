// Production-browser benchmark. All note/media data lives in disposable browser contexts.
import { chromium, webkit } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import { cpus, totalmem } from 'node:os';
const url = process.argv[2] ?? 'http://localhost:1420';
const label = process.argv[3] ?? 'working';
const repetitions = Number(process.env.PERF_RUNS ?? 5);
const engines = (process.env.PERF_ENGINES ?? 'chromium,webkit').split(',');
const finishedAt = new Date('2026-10-10T10:00:00+08:00').getTime();
function stroke(i, height=650) {
  return {id:`ink-${i}`,tool:i%7===0?'rectangle':'monoline',color:'#283d2d',width:2,opacity:1,
    points:Array.from({length:i%7===0?2:30},(_,j)=>({x:130+i%40*16+j*1.3,y:150+i%Math.max(1,Math.floor(height/18))*18+Math.sin(j/3)*6,pressure:.7}))};
}
const sections = Array.from({length:500},(_,i)=>({id:`section-${i}`,name:`第 ${i+1} 节 · Section ${i+1}`,description:'复习解剖与细胞结构。 Review anatomy and cell structure.',finishedAt,createdAt:finishedAt,intervals:[1,3,7,15,30],reviewed:i%3===0?{'1':finishedAt+86400000,'3':finishedAt+3*86400000}:{}}));
const attachments=[];
const blocks=[{type:'heading',attrs:{level:1},content:[{type:'text',text:'Large mixed note 大型混合笔记'}]}];
for(let i=0;i<500;i++) {
  const attrs={revisionIds:[`section-${i}`]};
  blocks.push({type:'heading',attrs:{...attrs,level:2},content:[{type:'text',text:`${i+1} · Anatomy 解剖与生理`}]});
  const paragraph={type:'paragraph',attrs,content:[{type:'text',text:'细胞组成组织，组织形成器官。学习时注意结构与功能之间的关系。 Cells form tissues and organs; review structure and function. '.repeat(3)}]};
  blocks.push(paragraph,i%4===0?{type:'blockquote',content:[paragraph]}:paragraph);
  if(i%10===0)blocks.push({type:'drawing',attrs:{id:`drawing-${i}`,revisionIds:attrs.revisionIds,document:{version:1,width:1000,height:650,paper:'plain',strokes:Array.from({length:40},(_,j)=>({...stroke(j),id:`drawing-${i}-ink-${j}`}))}}});
  if(i%12===0 || i%25===0)for(const kind of ['image','audio'])if(i%(kind==='image'?12:25)===0) {
    const item={id:`${kind}-${i}`,noteId:'large',name:`${kind}-${i}.${kind==='image'?'png':'wav'}`,mime:kind==='image'?'image/png':'audio/wav',size:0};
    attachments.push(item);blocks.push({type:'attachment',attrs:{...item,...attrs}});
  }
}
const note={id:'large',title:'Large mixed note 大型混合笔记',text:blocks.filter(b=>b.content).map(b=>b.content.map(c=>c.text??'').join('')).join('\n'),createdAt:finishedAt,updatedAt:finishedAt+5*86400000,deletedAt:null,content:{type:'doc',attrs:{revisionSections:sections,pageInk:{version:1,width:1000,height:180000,paper:'plain',legacyIds:[],strokes:Array.from({length:2000},(_,i)=>stroke(i,180000))}},content:blocks}};
const small={id:'small',title:'Small control note',text:'Small control note',createdAt:finishedAt,updatedAt:finishedAt,deletedAt:null,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Small control note'}]}]}};
const results={label,url,generatedAt:new Date().toISOString(),sourceRevision:process.env.PERF_SOURCE_REF ?? 'working tree',fixture:{sections:500,logicalTextBlocks:1501,inlineDrawings:50,strokes:4000,images:42,audio:20,noteJSONBytes:Buffer.byteLength(JSON.stringify(note))},environment:{platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,memoryBytes:totalmem(),viewport:{width:1280,height:840},deviceScaleFactor:1},engines:{}};
for(const engineName of engines) {
  const browser=await ({chromium,webkit}[engineName]).launch();
  const samples=[];let fixtureMediaBytes=0;
  for(let run=-1;run<repetitions;run++) {
    const context=await browser.newContext({viewport:{width:1280,height:840},deviceScaleFactor:1,locale:'en-US',timezoneId:'Asia/Singapore'});
    const page=await context.newPage();page.setDefaultTimeout(90000);
    await page.route('**/__seed',route=>route.fulfill({contentType:'text/html',body:'<html><body>isolated benchmark</body></html>'}));
    await page.goto(`${url}/__seed`);
    const mediaBytes=await page.evaluate(async ({note,small,attachments})=>{
      localStorage.setItem('revision-notes-language','en');localStorage.setItem('revision-notes-zoom','100');
      const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600;
      const ctx=canvas.getContext('2d');const pixels=ctx.createImageData(800,600);
      let random=42;for(let i=0;i<pixels.data.length;i+=4){random=(Math.imul(random,1664525)+1013904223)|0;pixels.data[i]=(random>>>24)&255;pixels.data[i+1]=(random>>>16)&255;pixels.data[i+2]=(random>>>8)&255;pixels.data[i+3]=255;}ctx.putImageData(pixels,0,0);
      const image=await (await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))).arrayBuffer();
      const audio=new ArrayBuffer(44+16000*2*5),v=new DataView(audio);
      const str=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i));};
      str(0,'RIFF');v.setUint32(4,audio.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,audio.byteLength-44,true);
      for(let i=0;i<80000;i++)v.setInt16(44+i*2,Math.sin(i*440*2*Math.PI/16000)*6000,true);
      await new Promise((resolve,reject)=>{const req=indexedDB.open('revision-notes',1);req.onupgradeneeded=()=>{req.result.createObjectStore('notes',{keyPath:'id'});req.result.createObjectStore('attachments',{keyPath:'id'});};req.onsuccess=()=>{const db=req.result,tx=db.transaction(['notes','attachments'],'readwrite');tx.objectStore('notes').put(note);tx.objectStore('notes').put(small);for(const a of attachments){const data=a.mime.startsWith('image')?image:audio;tx.objectStore('attachments').put({...a,size:data.byteLength,data});}tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});
      return image.byteLength*42+audio.byteLength*20;
    },{note,small,attachments});fixtureMediaBytes=mediaBytes;
    await page.addInitScript(()=>{
      Date.now = () => 1791950400000; // 2026-10-14 12:00 Singapore; performance.now remains real.
      const stats=window.__perf={rectReads:0,canvasClears:0,canvasPixels:0,blobBytes:0,blobCount:0,longTasks:[]};
      const rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){if(this.matches('.note-document p,.note-document h2,.note-document blockquote'))stats.rectReads++;return rect.call(this);};
      const clear=CanvasRenderingContext2D.prototype.clearRect;CanvasRenderingContext2D.prototype.clearRect=function(...args){stats.canvasClears++;stats.canvasPixels+=this.canvas.width*this.canvas.height;return clear.apply(this,args);};
      const create=URL.createObjectURL;URL.createObjectURL=function(blob){stats.blobCount++;stats.blobBytes+=blob.size;return create.call(this,blob);};
      try{new PerformanceObserver(list=>stats.longTasks.push(...list.getEntries().map(e=>e.duration))).observe({type:'longtask',buffered:true});}catch{}
    });
    await page.goto(url);
    await page.waitForSelector('.tiptap[data-note-id="large"]');
    await page.waitForFunction(()=>document.querySelectorAll('.revision-outline').length===333);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const load=await page.evaluate(()=>({ms:performance.now(),...window.__perf,canvases:document.querySelectorAll('canvas').length,allocatedPixels:[...document.querySelectorAll('canvas')].reduce((s,c)=>s+c.width*c.height,0)}));
    // Let initial loading/decode finish before the independent interaction measurements.
    await page.waitForTimeout(350);
    const action=async(type)=>page.evaluate(async type=>{
      const before={...window.__perf};const start=performance.now();const editor=document.querySelector('.tiptap').editor;
      const click=name=>document.querySelector(`button[aria-label="${name}"]`).click();
      if(type==='panel')click('Revision sections');
      if(type==='language')click(document.documentElement.lang==='zh-CN'?'语言':'Language');
      if(type==='type'){editor.commands.setTextSelection(5);editor.commands.insertContent('X');}
      if(type==='selection')for(let i=0;i<10;i++){editor.commands.setTextSelection(6+i);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}
      if(type==='markup')click('Markup');
      if(type==='photo'){document.querySelector('[data-attachment-id="image-492"]').scrollIntoView({block:'center'});}
      if(type==='switch'){document.querySelectorAll('.note-card')[1].click();}
      if(type==='move'){const stage=document.querySelector('.drawing-stage');stage.focus();stage.dispatchEvent(new KeyboardEvent('keydown',{key:'a',metaKey:true,bubbles:true}));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));}
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      if(type==='type'||type==='move')while(document.querySelector('.app-shell').dataset.saveState!=='saved')await new Promise(r=>requestAnimationFrame(r));
      return {ms:performance.now()-start,rectReads:window.__perf.rectReads-before.rectReads,canvasClears:window.__perf.canvasClears-before.canvasClears};
    },type);
    const panel=await action('panel');const selection=await action('selection');
    let profiler;
    if(process.env.PERF_PROFILE && engineName==='chromium'){profiler=await context.newCDPSession(page);await profiler.send('Profiler.enable');await profiler.send('Profiler.start');}
    const typing=await action('type');
    if(profiler){const profile=await profiler.send('Profiler.stop');await writeFile('/tmp/revision-note-typing.cpuprofile',JSON.stringify(profile.profile));await profiler.detach();}
    const language=await action('language');await action('language');
    await page.getByRole('button',{name:'Close revision panel',exact:true}).click();
    const markup=await action('markup');
    const drawingFrames=await page.evaluate(()=>{const gaps=[];let previous=performance.now();const track=now=>{gaps.push(now-previous);previous=now;window.__drawingFrame=requestAnimationFrame(track);};window.__drawingFrame=requestAnimationFrame(track);window.__drawingGaps=gaps;return performance.now();});
    const stageBox=await page.locator('.drawing-stage').boundingBox();
    const scrollBox=await page.locator('.document-scroll').boundingBox();
    await page.mouse.move(stageBox.x+180,scrollBox.y+220);await page.mouse.down();
    for(let i=1;i<=12;i++)await page.mouse.move(stageBox.x+180+i*12,scrollBox.y+220+Math.sin(i/2)*12);
    await page.mouse.up();
    await page.waitForFunction(()=>document.querySelector('.app-shell').dataset.saveState==='saved');
    const draw=await page.evaluate(start=>{cancelAnimationFrame(window.__drawingFrame);return {ms:performance.now()-start,maxFrameGap:Math.max(...window.__drawingGaps),strokeCount:Number(document.querySelector('.drawing-stage').dataset.strokeCount)};},drawingFrames);
    if(draw.strokeCount!==4001)throw new Error(`Drawing was not committed: ${draw.strokeCount}`);
    const beforeMove=await page.evaluate(()=>document.querySelector('.tiptap').editor.getJSON().attrs.pageInk.strokes.map(s=>s.points[0].x));
    const move=await action('move');
    const afterMove=await page.evaluate(()=>document.querySelector('.tiptap').editor.getJSON().attrs.pageInk.strokes.map(s=>s.points[0].x));
    if(afterMove.length!==beforeMove.length || afterMove.some((x,i)=>Math.abs(x-beforeMove[i]-1)>1e-8))throw new Error('Bulk movement lost or skipped an object');
    await page.getByRole('button',{name:'Markup',exact:true}).click();
    const photoStart=await page.evaluate(()=>performance.now());await action('photo');
    await page.waitForFunction(()=>{const img=document.querySelector('[data-attachment-id="image-492"] img');return img?.complete && img.naturalWidth>0;});
    const photo=await page.evaluate(start=>({ms:performance.now()-start}),photoStart);
    // Loaded audio keeps the same source while offscreen; metadata is real PCM WAV.
    await page.locator('[data-attachment-id="audio-0"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('audio')?.duration===5);
    const audio=await page.evaluate(async()=>{const el=document.querySelector('audio'),start=performance.now();await el.play();const playing=!el.paused;el.pause();return {ms:performance.now()-start,playing,duration:el.duration};});
    if(!audio.playing)throw new Error('Audio playback failed');
    const immutable=await page.evaluate(()=>document.querySelector('.tiptap').editor.getJSON().attrs.revisionSections.map(s=>s.finishedAt));
    if(immutable.some(t=>t!==finishedAt))throw new Error('Drawing/editing changed completion dates');
    const switchStart=await page.evaluate(()=>performance.now());await action('switch');await page.waitForSelector('.tiptap[data-note-id="small"]');
    const noteSwitch=await page.evaluate(start=>({ms:performance.now()-start}),switchStart);
    const stats=await page.evaluate(()=>window.__perf);
    const sample={load,panel,selection,typing,language,markup,draw,move,photo,audio,noteSwitch,final:stats};
    console.log(JSON.stringify({label,engine:engineName,run:run<0?'warmup':run,...sample}));
    if(run>=0)samples.push(sample);
    await context.close();
  }
  results.engines[engineName]={browserVersion:browser.version(),fixtureMediaBytes,samples};await browser.close();
}
await mkdir('artifacts',{recursive:true});await writeFile(`artifacts/large-note-${label}.json`,JSON.stringify(results,null,2)+'\n');
