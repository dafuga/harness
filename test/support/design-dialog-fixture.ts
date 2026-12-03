/**
 * What the fake `claude` of the design fixture does for a dialog. Reading the old screen of
 * TasksQuotaDialog or WorkbenchSwitcherDialog, it reports the page the dialog sits over: Tasks,
 * naming the saved design HubTasksPage when it is offered, or Workbench with two of its texts.
 *
 * Told to draw only the dialog (the command lays the saved page behind it), Sonnet covers the
 * artboard with a backdrop of its own and Opus draws the dialog alone. Told to draw the page
 * behind as well, Sonnet draws an empty bar where the page belongs and Opus draws its texts. On
 * the phone Haiku draws the Workbench dialog as a part sheet over a dimmed empty area; every other
 * phone drawing is a sheet that fills the artboard.
 *
 * Every drawing takes its colours from tokens: its own on :root, or none of its own when told
 * that the tool writes the tokens.
 */
export const dialogProvider = `const behindOf=prompt.includes('TasksQuotaDialog')?{page:'Tasks',saved:prompt.includes('HubTasksPage')?'HubTasksPage':undefined,items:['Tasks']}:prompt.includes('WorkbenchSwitcherDialog')?{page:'Workbench',items:['Open files','Run history']}:undefined;
if(listing&&behindOf){answer({purpose:'Raises the weekly quota.',over:behindOf,items:items.map((text,i)=>({kind:i===3?'action':i?'text':'heading',text}))});process.exit(0)}
if(wide&&(behindOf||prompt.includes('ForcedQuotaDialog'))){
const only=prompt.includes('Draw only the dialog'),box=(/artboard is exactly (\\d+x\\d+)/.exec(prompt)??[])[1]??wide+'x900';
const texts=items.map(t=>'<p>'+t+'</p>').join('');
const tokens=owned?'':':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--bar:#dddddd;--scrim:rgba(0,0,0,.4)}:root[data-theme="dark"]{--ink:#eee}';
const card='<div style="position:absolute;left:35%;top:30%;width:30%;padding:24px;background:var(--card)">'+texts+'</div>';
const dim='position:absolute;inset:0;background:var(--scrim)';
const page=(inner)=>'<div data-behind style="position:absolute;inset:0;background:var(--paper)">'+inner+'</div><div data-scrim style="'+dim+'"></div>';
let body=only?card:page('<h1>Workbench</h1><p>Open files</p><p>Run history</p>')+card;
if(only&&on('desktop','sonnet'))body='<div style="position:fixed;inset:0;background:var(--paper)">'+card+'</div>';
if(!only&&on('desktop','sonnet'))body=page('<i style="display:block;width:120px;height:12px;background:var(--bar)"></i>')+card;
if(layout==='phone')body=on('phone','haiku')&&prompt.includes('Workbench')?'<div style="'+dim+'"></div><div style="position:absolute;left:0;right:0;bottom:0;padding:24px;background:var(--card)">'+texts+'</div>':'<div style="padding:24px">'+texts+'</div>';
answer({title:'Dialog: '+layout,html:'<!doctype html><html><head><meta name="artboard-size" content="'+box+'"><style>'+tokens+'body{margin:0;background:var(--paper);color:var(--ink)}</style></head><body>'+body+'</body></html>'});process.exit(0)}`;
