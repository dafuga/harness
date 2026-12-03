/**
 * What the fake `claude` of the design fixture does for UsageChartPage and UsageSharesPage,
 * screens with a bar chart as the pilot's quota dialog had. Reading the old screen, it lists the
 * chart's title and each axis label as an item of its own. For UsageSharesPage it also joins a
 * name and the value beside it in one item with a dash, as the pilot's reader did.
 *
 * Every drawing shows the chart as empty boxes 30px wide on one baseline: three near square (24,
 * 32 and 28px tall) and one taller. They are its data, not icons left out. On the phone of
 * UsageChartPage Haiku also leaves three equal empty boxes where icons belong. A drawing of
 * UsageSharesPage shows the name and its value apart; on the phone Haiku leaves the value off.
 */
export const chartProvider = `const shares=prompt.includes('UsageSharesPage'),charted=shares||prompt.includes('UsageChartPage'),days=['Sun','Mon','Tue','Wed'];
if(charted&&listing){answer({purpose:'Shows the weekly quota and how much of it each day used.',items:[...items.map((text,i)=>({kind:i===3?'action':i?'text':'heading',text})),{kind:'heading',text:'Used per day',note:'Bar chart of four days'},...days.map(text=>({kind:'data',text})),...(shares?[{kind:'data',text:'Harness builder — 31% of this week'}]:[])]});process.exit(0)}
if(charted&&wide){
const tokens=owned?'':':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}';
const css='body{margin:0;background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:30%;width:50%;padding:24px;background:var(--card)}button{border:0;background:var(--primary)}.bars,.days{display:flex;align-items:flex-end;gap:6px}.bar{width:30px;border-radius:3px 3px 0 0;background:var(--primary)}.days span{width:30px;font-size:11px;text-align:center}.box{display:inline-block;width:16px;height:16px;border:2px solid var(--ink);border-radius:4px}.row{display:flex;justify-content:space-between;gap:12px}';
const bars=[24,44,32,28].map(h=>'<i class="bar" style="height:'+h+'px"></i>').join('');
const icons=!shares&&on('phone','haiku')?'<p><i class="box"></i><i class="box"></i><i class="box"></i></p>':'';
const share=shares?'<div class="row"><b>Harness builder</b>'+(on('phone','haiku')?'':'<span>31% of this week</span>')+'</div>':'';
const body=items.map((t,i)=>i===3?'<button>'+t+'</button>':'<p>'+t+'</p>').join('')+icons+'<h4>Used per day</h4><div class="bars">'+bars+'</div><div class="days">'+days.map(d=>'<span>'+d+'</span>').join('')+'</div>'+share;
answer({title:'Usage: '+layout,html:'<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x900"><style>'+tokens+css+'</style></head><body><div class="card">'+body+'</div></body></html>'});process.exit(0)}`;
