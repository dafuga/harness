/**
 * What the fake `claude` of the design fixture does for UsageChartPage, a screen with a bar chart
 * as the pilot's quota dialog had. Reading the old screen, it lists the chart's title and each
 * axis label as an item of its own.
 *
 * Every drawing shows the chart as empty boxes 30px wide on one baseline: three near square (24,
 * 32 and 28px tall) and one taller. They are its data, not icons left out. On the phone Haiku
 * also leaves three equal empty boxes where icons belong.
 */
export const chartProvider = `const charted=prompt.includes('UsageChartPage'),days=['Sun','Mon','Tue','Wed'];
if(charted&&listing){answer({purpose:'Shows the weekly quota and how much of it each day used.',items:[...items.map((text,i)=>({kind:i===3?'action':i?'text':'heading',text})),{kind:'heading',text:'Used per day',note:'Bar chart of four days'},...days.map(text=>({kind:'data',text}))]});process.exit(0)}
if(charted&&wide){
const tokens=owned?'':':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}';
const css='body{margin:0;background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:30%;width:50%;padding:24px;background:var(--card)}button{border:0;background:var(--primary)}.bars,.days{display:flex;align-items:flex-end;gap:6px}.bar{width:30px;border-radius:3px 3px 0 0;background:var(--primary)}.days span{width:30px;font-size:11px;text-align:center}.box{display:inline-block;width:16px;height:16px;border:2px solid var(--ink);border-radius:4px}';
const bars=[24,44,32,28].map(h=>'<i class="bar" style="height:'+h+'px"></i>').join('');
const icons=on('phone','haiku')?'<p><i class="box"></i><i class="box"></i><i class="box"></i></p>':'';
const body=items.map((t,i)=>i===3?'<button>'+t+'</button>':'<p>'+t+'</p>').join('')+icons+'<h4>Used per day</h4><div class="bars">'+bars+'</div><div class="days">'+days.map(d=>'<span>'+d+'</span>').join('')+'</div>';
answer({title:'Usage: '+layout,html:'<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x900"><style>'+tokens+css+'</style></head><body><div class="card">'+body+'</div></body></html>'});process.exit(0)}`;
