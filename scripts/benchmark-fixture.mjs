// Deterministic generated data shared by the browser and native benchmarks.
export const finishedAt = new Date('2026-10-10T10:00:00+08:00').getTime();
function stroke(i, height=650) {
  return {id:`ink-${i}`,tool:i%7===0?'rectangle':'monoline',color:'#283d2d',width:2,opacity:1,
    points:Array.from({length:i%7===0?2:30},(_,j)=>({x:130+i%40*16+j*1.3,y:150+i%Math.max(1,Math.floor(height/18))*18+Math.sin(j/3)*6,pressure:.7}))};
}
const sections = Array.from({length:500},(_,i)=>({id:`section-${i}`,name:`第 ${i+1} 节 · Section ${i+1}`,description:'复习解剖与细胞结构。 Review anatomy and cell structure.',finishedAt,createdAt:finishedAt,intervals:[1,3,7,15,30],reviewed:i%3===0?{'1':finishedAt+86400000,'3':finishedAt+3*86400000}:{}}));
export const attachments=[];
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
export const note={id:'large',title:'Large mixed note 大型混合笔记',text:blocks.filter(b=>b.content).map(b=>b.content.map(c=>c.text??'').join('')).join('\n'),createdAt:finishedAt,updatedAt:finishedAt+5*86400000,deletedAt:null,content:{type:'doc',attrs:{revisionSections:sections,pageInk:{version:1,width:1000,height:180000,paper:'plain',legacyIds:[],strokes:Array.from({length:2000},(_,i)=>stroke(i,180000))}},content:blocks}};
export const small={id:'small',title:'Small control note',text:'Small control note',createdAt:finishedAt,updatedAt:finishedAt,deletedAt:null,content:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Small control note'}]}]}};
