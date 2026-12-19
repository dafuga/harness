export const galleryStyles = `
#grid.stack,#grid.list,#grid.tabs{display:block}
#grid.split{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
#grid.split>section:first-child{grid-row:span 2}
#grid section{min-width:0;margin-bottom:14px}
section.metrics,section.people,section.cards,section.calendar,section.gallery{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr))}
section.gallery{grid-template-columns:repeat(auto-fit,minmax(min(295px,100%),1fr))}
section.calendar{grid-template-columns:repeat(7,minmax(100px,1fr));overflow:auto}
section.board{display:flex;gap:12px;flex-wrap:wrap}section.board .tile{width:205px}
section h2{grid-column:1/-1;width:100%}
section.metrics .card b{font-size:25px;color:#ffd04b}
section.table .card,section.list .card{display:flex;align-items:center;gap:16px}
section.table .card small,section.list .card small{margin-left:auto}
section.timeline{border-left:2px solid #45433b;padding-left:18px}
section.timeline .tile::before{content:"";position:absolute;left:-24px;top:20px;background:#ffcb32;width:10px;height:10px;border-radius:50%}
.people .card::before{content:attr(data-initial);font-size:20px;border-radius:50%;background:#4d3b12;color:#ffce52;padding:9px 15px;width:fit-content}
.preview{height:182px;padding:0;border-radius:10px;gap:8px;border:1px solid #343332}
.preview .rail{width:18%;font-size:6px;padding:8px 4px}.preview .rail b{font-size:6px}
.preview .mini{overflow:hidden;padding:10px 6px 4px 0}.mini b{display:block;font-size:9px}
.mini .tools{display:flex;gap:3px;margin:6px 0}.tools span{border-radius:8px;color:#ccc;background:#292929;padding:2px 5px;font-size:6px}.tools span:first-child{color:#ffcb32}
.sample{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;font-size:7px}
.sample div{border-radius:5px;background:#252525;padding:5px;overflow:hidden;min-height:30px}
.sample span{display:block;color:#ffcb32;margin-bottom:3px}
.sample.calendar{grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
.sample.calendar div{min-height:21px;padding:2px}.sample.calendar .event{background:#4a3c1b;color:#ffd453}
.sample.people,.sample.timeline,.sample.list,.sample.table{display:block}
.sample.people div,.sample.timeline div,.sample.list div,.sample.table div{display:flex;gap:7px;align-items:center;min-height:20px;margin:3px 0}
.sample.people span{border-radius:50%;background:#49402d;padding:2px 4px}
.sample.timeline div{border-left:2px solid #6ba9de}
.sample.metrics span{font-size:15px}.sample.metrics div{min-height:50px}
.sample.board{grid-template-columns:repeat(4,minmax(0,1fr))}.sample.board div{min-height:44px}
.sample.gallery div::before,.sample.cards div::before{content:"";display:block;height:24px;background:repeating-linear-gradient(90deg,#171716 0 9px,#353532 9px 11px);margin-bottom:4px}
@media(max-width:800px){#grid.split{display:block}.preview{height:165px}}
`;

export const galleryScript = `
function thumbnail(parent,record){
 const preview=el(parent,'div','','preview');preview.setAttribute('aria-hidden','true');
 const sample=design.pages.find(p=>p.title.toLowerCase()===record.title.toLowerCase());
 const side=el(preview,'div','','rail');el(side,'b',design.title);
 for(const item of design.pages)el(side,'p',item.title);
 const canvas=el(preview,'div','','mini');el(canvas,'b',record.title);
 const tools=el(canvas,'div','','tools');
 for(const label of ['All',...new Set(page.sections[0].records.map(r=>r.project))])el(tools,'span',label);
 const view=record.preview?.view||sample?.layout||'list';
 const values=record.preview?.items||sample?.sections.flatMap(s=>s.records.map(r=>r.title))||[record.meta,record.detail];
 const content=el(canvas,'div','','sample '+view);
 if(view==='calendar'){
 for(let day=1;day<=35;day++){
 const event=day%5===0?values[day/5-1]:'';
 el(content,'div',event||String(day),event?'event':'')
 }
 return;
 }
 values.slice(0,12).forEach((label,i)=>{
 const item=el(content,'div');
 const marker=view==='people'?label.slice(0,1):view==='metrics'?label.match(/[0-9]+/)?.[0]||'•':view==='timeline'?'◆':'●';
 el(item,'span',marker);item.append(label)
 })
}
`;
