import { prototypeDesignModeCss, prototypeDesignModeScript } from './prototypeComparisonMode';
import { playerAssets, playerHost } from './prototypePlayer';
import { galleryScript, galleryStyles } from './prototypeGallery';
import type { PrototypeBundle } from './prototypeSchema';

const styles = `
*{box-sizing:border-box}body{margin:0;background:#191919;color:#faf9f5;font:14px/1.45 system-ui;display:flex;height:100dvh}
textarea{display:block;width:100%;margin:18px 0;padding:12px}nav[hidden]{display:none}button,input,select{font:inherit;color:inherit;border:1px solid #30302e;background:#252524;border-radius:22px;padding:9px 14px}
button,summary,select{cursor:pointer}button:hover,button.active{background:#36342d;color:#ffcb32}
aside{width:17%;min-width:175px;background:#222;border-right:1px solid #343434;display:flex;flex-direction:column;padding:20px 14px;gap:8px}
aside strong{padding:0 9px 20px;font-size:16px}strong span,.accent{color:#ffcb32}aside button{text-align:left;border-radius:12px;border:0}
main{flex:1;padding:24px 30px;overflow:auto;min-width:0}header,nav,.row{display:flex;align-items:center;gap:10px}header{flex-wrap:wrap}header div{margin-right:auto;flex:1;min-width:195px}header p{max-width:50ch;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
h1,h2,p{margin:0}h1{font-size:29px;letter-spacing:-1px}h2{font-size:15px}small,p{color:#bcbab6}
nav{overflow:auto;margin:20px 0}nav button{white-space:nowrap;font-weight:600}nav::-webkit-scrollbar{height:3px}
#grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr))}
#grid.board{display:flex;overflow:auto;align-items:flex-start}.board section{min-width:202px;flex:1;background:#1f1f1e;border-radius:16px;padding:10px}
section h2{padding:5px 3px 14px}.card{width:100%;text-align:left;border-radius:14px;padding:13px;margin-bottom:10px;background:#242423;display:grid;gap:9px}
.card b{font-size:16px;line-height:1.3}.tag{background:#323230;border-radius:15px;padding:4px 10px;width:fit-content;font-size:12px}
.preview{display:flex;gap:5px;background:#161616;padding:10px;border-radius:8px;height:150px;overflow:hidden}
.preview .rail{background:#222;padding:6px;width:19%;font-size:7px}.preview b{font-size:8px}.preview .rail b{color:#ffcb32}.preview p{margin:6px 0}
.preview .mini{flex:1;font-size:10px;padding:4px}.mini strong{color:#ffcb32}.strip{display:flex;gap:4px;margin-top:8px}.strip div{flex:1;min-width:0}.preview i{display:block;height:26px;background:#272726;margin-bottom:4px;border-top:3px solid #434341;font:7px system-ui;overflow:hidden;color:#ccc}
dialog{background:#202020;color:inherit;border:1px solid #383838;border-radius:18px;width:min(480px,94%);max-height:90vh;padding:22px}
dialog::backdrop{background:#0008}dialog button{float:right}dialog p,details{margin:14px 0}summary{font-weight:bold}
#plans{flex:0 0 340px;padding:20px;background:#212121;overflow:auto}#plans{overflow-wrap:anywhere}#plans p{margin:6px 0}#plans h2{color:#ffcb32;margin:16px 0}
aside{flex-shrink:0}.layouts{margin-top:24px;border-top:1px solid #383838;padding-top:15px;display:grid;gap:4px}
.layouts button{text-transform:capitalize;background:transparent;color:#bcbab6}.layouts button.active{background:#343431;color:#ffcb32}
.layouts button::before{content:"▥"}.layouts button:nth-child(2)::before{content:"☷"}.layouts button:nth-child(3)::before{content:"▦"}
aside small{margin-top:auto;padding:12px;border:1px dashed #45433a;border-radius:15px}
aside strong::before{content:"▦";color:#ffcb32;font-size:24px;margin-right:12px}
aside button::before{content:"◫";margin-right:14px}aside button.active{color:white;font-weight:650}
.board h2{display:flex;gap:8px;align-items:center}.board h2::before,.card small::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--dot,#ffcb32)}
.board h2 span{margin-left:auto}.card small::before{margin-right:6px}.card small{font-size:13px}
section:nth-child(2){--dot:#aaa}section:nth-child(3){--dot:#89bfff}section:nth-child(4){--dot:#b296ee}section:nth-child(5){--dot:#999}section:nth-child(6){--dot:#67d5b5}
.tile{position:relative}.tile .quick{margin:-2px 0 10px 10px;font-size:13px;color:#70e0b9;background:#21322d;padding:5px 12px}
.tile:has(.quick){background:#242423;border-radius:14px;margin-bottom:10px}.tile:has(.quick) .card{margin:0;border:0}
#tabs{background:#232323;width:fit-content;border-radius:22px;margin:0 0 18px;max-width:100%}
#tabs button{background:none;border:none}#tabs .active{color:white;background:#353535}
@media(max-width:800px){.layouts{display:flex;margin:0;padding:0;border:0}body{display:block;overflow:auto}aside{flex-direction:row;align-items:center;width:100%;min-width:0;overflow:auto;padding:10px;white-space:nowrap}aside strong{padding:0}main{padding:16px}input{width:100%}#plans{width:100%}}
`;

export const PROTOTYPE_PART_ATTRIBUTE = 'data-part';

const script = `
const {design,plans,revision}=JSON.parse(document.getElementById('bundle').textContent);
const $=id=>document.getElementById(id);
function el(parent,tag,text,cls){
 const n=document.createElement(tag);n.textContent=text||'';n.className=cls||'';parent.append(n);return n
}
function button(parent,label,fn,cls){const n=el(parent,'button',label,cls);n.onclick=fn;return n}
const stateMap={Filled:'default',Empty:'empty',Loading:'loading',Error:'unavailable'};
const reverseState={default:'Filled',empty:'Empty',loading:'Loading',unavailable:'Error'};
const params=new URLSearchParams(location.search);
let page=design.pages.find(p=>p.id===params.get('page'))||design.pages.at(-1),filter='',tab=0,mode='';
if(params.get('state')&&reverseState[params.get('state')])$('state').value=reverseState[params.get('state')];
const modes=['board','list'];
const done=new Set();
function partName(pattern,fallback){
 const found=(plans[page.id]?.components||[]).find(c=>pattern.test(c.name));
 return found?found.name:fallback;
}
function openItem(record){
 const d=$('detail');d.replaceChildren();d.dataset.part=partName(/(Detail|Panel|Dialog|Sheet)$/i,'DetailPanel');
 button(d,'Close',()=>d.close());el(d,'small',record.project);el(d,'h2',record.title);el(d,'p',record.detail);
 button(d,done.has(record)?'Undo':record.action,()=>{if(done.has(record))done.delete(record);else done.add(record);d.close();render()});
 d.showModal()
}
${galleryScript}
function card(parent,r){
 const tile=el(parent,'div','','tile');tile.dataset.part=partName(/Card$/,'RecordCard');
 const n=button(tile,'',()=>openItem(r),'card');
 n.dataset.initial=r.title[0];if(r.preview||parent.classList.contains('gallery'))thumbnail(n,r);
 el(n,'span',r.project,'tag');el(n,'b',r.title);el(n,'small',done.has(r)?'✓ '+r.action:r.meta);
 if(parent.parentElement.className==='board'&&parent===parent.parentElement.firstChild)button(tile,done.has(r)?'Undo':'✓ '+r.action,()=>{if(done.has(r))done.delete(r);else done.add(r);render()},'quick');
}
function sharing(part){
 const others=design.pages.filter(p=>p!==page&&plans[p.id].components.some(c=>c.name===part.name&&JSON.stringify(c)===JSON.stringify(part)));
 return others.length?' · Shared with '+others.map(p=>p.title).join(', '):'';
}
function drawPlan(){
 const host=$('plans');host.replaceChildren();el(host,'h1',page.title+' plan');el(host,'p','Proposed contracts · Verify reuse against source before building.');
 el(host,'h2','Layout (AppShell)');
 el(host,'p','One content slot. AppShell owns the page title, search, quota meter, avatar, navigation, notifications, chat, padding and safe areas.');
 for(const [key,title] of [['components','Components'],['app','App factories'],['server','Server factories']]){
 el(host,'h2',title);
 for(const part of plans[page.id][key]){
 if(part.name==='AppShell')continue;
 const d=el(host,'details');el(d,'summary',part.name+(key==='components'?sharing(part):''));
 for(const source of plans[page.id].evidence||[]){
 if(!part.sources.includes(source.name))continue;
 el(d,'strong',source.file);
 for(const key of ['props','choices','labels','children'])if(source[key].length)el(d,'p',key+' · '+source[key].join(', '))
 }
 for(const [k,v] of Object.entries(part))if(k!=='name')el(d,'p',k+' · '+(Array.isArray(v)?v.join(', ')||'New':v))
 }}
}
function render(){
 const nav=$('pages');nav.replaceChildren();el(nav,'strong',design.title);
 for(const p of design.pages)button(nav,p.title,()=>{page=p;filter='';tab=0;mode='';$('q').value='';render()},page===p?'active':'');
 if(page.layout==='board'){
 const layouts=el(nav,'div','','layouts');
 for(const choice of modes)button(layouts,choice,()=>{mode=choice;render()},(mode||page.layout)===choice?'active':'')
 }
 const badge=el(nav,'small','Mock data · '+revision.slice(0,7),'accent');badge.dataset.designOnly='true';
 const main=document.querySelector('main');
 const state=$('state').value;
 main.dataset.page=page.id;main.dataset.state=stateMap[state]||'default';
 main.dataset.part=page.id.charAt(0).toUpperCase()+page.id.slice(1)+'Page';
 $('title').textContent=page.title;$('sub').textContent=page.subtitle;
 const filters=$('filters');filters.replaceChildren();
 for(const label of ['',...new Set(page.sections.flatMap(s=>s.records.map(r=>r.project)))])
 button(filters,label||'All',()=>{filter=label;render()},filter===label?'active':'');
 const tabs=$('tabs');tabs.replaceChildren();const tabbed=['gallery','tabs'].includes(page.layout);tabs.hidden=!tabbed;
 const grid=$('grid');grid.replaceChildren();grid.className=mode||(page.layout==='gallery'?'tabs':page.layout);
 grid.dataset.part=partName(/(Board|List|Grid|Gallery|Calendar|Table)$/i,page.layout==='board'?'TaskBoard':'ListGroup');
 drawPlan();playback(page.timeline&&state==='Filled'?page:null);
 if(state!=='Filled'){const empty=el(grid,'p',state==='Loading'?'Loading…':state==='Error'?'Unable to load records.':'No records.');empty.dataset.part='EmptyMessage';button(grid,'Reset',()=>{$('state').value='Filled';render()});return}
 page.sections.forEach((s,i)=>{
 if(tabbed){button(tabs,s.title,()=>{tab=i;render()},tab===i?'active':'');if(tab!==i)return}
 const records=s.records.filter(r=>(!filter||r.project===filter)&&r.title.toLowerCase().includes($('q').value.toLowerCase()));
 const view=mode&&mode!=='board'?mode:s.view||(page.layout==='gallery'?'gallery':'');
 const previews=view==='cards'&&s.records.some(record=>record.preview);
 const parent=el(grid,'section','',previews?'gallery':view);
 if(!tabbed)el(el(parent,'h2',s.title),'span',String(records.length),'tag');
 records.forEach(r=>card(parent,r))
 });
 if(!grid.querySelector('.card')){const none=el(grid,'p','No matches.');none.dataset.part='EmptyMessage'}

}
window.__harnessPrototype={
 setPage(id){const next=design.pages.find(p=>p.id===id);if(!next)return false;page=next;filter='';tab=0;mode='';$('q').value='';render();return true},
 setState(name){$('state').value=reverseState[name]||name;render();return $('state').value},
 openDetail(){const first=page.sections[0]?.records[0];if(!first)return false;openItem(first);return true},
 closeDetail(){const d=$('detail');if(d.open)d.close()},
 listParts(){return [...new Set([...document.querySelectorAll('[data-part]')].map(n=>n.dataset.part).filter(Boolean))]}
};
$('comment').onclick=()=>{
 const d=$('detail');d.replaceChildren();button(d,'Close',()=>d.close());el(d,'h2','Comment on '+page.title);
 const field=el(d,'textarea');field.rows=5;field.maxLength=4000;field.placeholder='What should change?';
 el(d,'p','Send this file to the design agent to request a new revision.');
 button(d,'Save comment',()=>{
 if(!field.value.trim())return;
 const url=URL.createObjectURL(new Blob([JSON.stringify({revision,page:page.id,text:field.value})],{type:'application/json'}));
 const a=el(d,'a');a.download='comment.json';a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);d.close()});
 d.showModal()
};
$('q').oninput=render;$('state').onchange=render;$('toggle').onclick=()=>{$('plans').hidden=!$('plans').hidden};
render()
`;

export function prototypeHtml(bundle: PrototypeBundle) {
	const assets = playerAssets(bundle.design);
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>Prototype review</title><style>${styles}${galleryStyles}${prototypeDesignModeCss}</style>
 <aside id="pages" data-part="AppShell"></aside><main><header data-part="PageHeader"><div><h1 id="title"></h1><p id="sub"></p></div>
 <input type="search" aria-label="Search" placeholder="Find a record" id="q" data-part="SearchWindow"><select aria-label="State" id="state" data-design-only="true"><option>Filled</option><option>Empty</option><option>Loading</option><option>Error</option></select>
 <button id="toggle" data-design-only="true">Plan</button><button id="comment" data-design-only="true">Comment</button></header><nav id="filters" data-part="ScopeSwitch"></nav><div id="playback"${assets ? ' data-part="TimelinePlayer"' : ''} hidden></div><nav id="tabs" data-part="TabBar"></nav><div id="grid"></div></main>
 <section id="plans" data-design-only="true" hidden></section><dialog id="detail" data-part="DetailPanel"></dialog>
 ${assets}<script type="application/json" id="bundle">${JSON.stringify(bundle).replaceAll('<', '\\u003c')}</script><script>${prototypeDesignModeScript}${assets ? playerHost : 'function playback(){}'}${script}</script></html>`;
}
