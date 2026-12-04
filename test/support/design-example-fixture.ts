/**
 * What the fake `claude` of the design fixture does for ComputerDetail, a screen known from its
 * source alone. Reading the source, it first lists the template slots as they are written
 * ({computer name}, CPU {cpu}%, [plan title]); told which of them are placeholders, it lists one
 * realistic example value for each instead.
 *
 * Asked to draw, it shows the inventory it was given. Haiku adds a slot of its own to the desktop,
 * "From {origin}", until it is told that the drawing shows that placeholder.
 */
export const exampleProvider = `if(prompt.includes('ComputerDetail')){
const told=prompt.includes('Correct the measured validation failure');
const slots=['{computer name}','CPU {cpu}% / {cpu target}% target','[plan title]','Stop session'],values=['Mac Studio','CPU 42% / 80% target','Ship the release','Stop session'];
if(listing){answer({purpose:'Shows one computer and its load.',items:(told&&prompt.includes('"{computer name}"')?values:slots).map((text,i)=>({kind:i===3?'action':i?'data':'heading',text}))});process.exit(0)}
const listed=[...prompt.matchAll(/^\\d+\\. \\[\\w+\\] (.*)$/gm)].map(m=>m[1]);
const slot=on('desktop','haiku')&&!(told&&prompt.includes('"{origin}"'))?'<p>From {origin}</p>':'';
const tokens=owned?'':':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250)}:root[data-theme="dark"]{--ink:#eee}';
answer({title:'Computer: '+layout,html:'<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x900"><style>'+tokens+'body{background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:60%;width:50%;padding:24px;background:var(--card)}</style></head><body><div class="card">'+listed.map(t=>'<p>'+t+'</p>').join('')+slot+'</div></body></html>'});process.exit(0)}`;
