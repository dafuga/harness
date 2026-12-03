/**
 * Extra behaviour wired into the fake `claude` CLI for second-model review gate tests.
 * - Any prompt starting with "Review the rendered " answers every asked checklist item.
 * - ReviewGatePage desktop try 1 draws a warning banner ("Source not provided") that passes
 *   measured checks; both Haiku and Sonnet fail `no-banner` and `no-empty-region` until the
 *   drawing model is told `review failed: no-banner` and redraws without the banner.
 * - ReviewOverridePage desktop: Haiku flags `list-cards-compact`, Sonnet overrules and passes.
 * - ReviewBlockedPage desktop: both Haiku and Sonnet always fail `options-grid`.
 * - Every other drawing passes review on Haiku try 1.
 */
export const reviewProvider = `
if(prompt.startsWith('Review the rendered ')){
const rl=(/Review the rendered (\\w+) artboard/.exec(prompt)??[])[1];
const ids=[...prompt.matchAll(/^- ([a-z-]+):/gm)].map(m=>m[1]);
appendFileSync(import.meta.dir+'/calls.log',JSON.stringify({model,layout:'review-'+rl,review:true,browser,images:images.map(i=>i.source.media_type),checklist:ids})+'\\n');
const bad=new Map();
if(rl==='desktop'&&prompt.includes('ReviewGatePage')&&prompt.includes('Source not provided')){
bad.set('no-banner','Warning banner "Source not provided" is shown on the artboard.');
bad.set('no-empty-region','The left sidebar strip is empty.');
}
if(rl==='desktop'&&prompt.includes('ReviewOverridePage')&&model.includes('haiku')){
bad.set('list-cards-compact','Card looks dense.');
}
if(rl==='desktop'&&prompt.includes('ReviewBlockedPage')){
bad.set('options-grid','Choices sit in full-width stacked rows instead of a 2 to 4 column grid.');
}
answer({items:ids.map(id=>({id,pass:!bad.has(id),reason:bad.get(id)??''}))});
process.exit(0);
}
if(listing&&prompt.includes('FixtureContentPage')){
const clean=prompt.includes('Correct the measured validation failure');
const list=clean?['Atlas Sync','updated 12 min ago','updated 1 h ago','updated 3 h ago','8f3c21a','Raise limit']:['synthetic-sync','example-repo','test-runner','Alpha','Beta','Ada Example','aaaaaa','updated 20 Nov, 10:00','updated 20 Nov, 10:00','updated 20 Nov, 10:00'];
answer({purpose:'Shows active projects and recent updates.',items:list.map((text,i)=>({kind:i===list.length-1?'action':i?'text':'heading',text}))});
process.exit(0);
}
if(wide&&prompt.includes('FixtureContentPage')){
const dirtyInv=prompt.includes('synthetic-sync');
const leak=!dirtyInv&&layout==='desktop'&&!prompt.includes('Correct the measured validation failure')?'<p>synthetic-relay</p><p>aaaaaa</p><p>20 Nov, 10:00</p><p>20 Nov, 10:00</p><p>20 Nov, 10:00</p>':'';
const shown=dirtyInv?['synthetic-sync','example-repo','test-runner','Ada Example','aaaaaa','updated 20 Nov, 10:00','updated 20 Nov, 10:00','updated 20 Nov, 10:00']:['Atlas Sync','updated 12 min ago','updated 1 h ago','updated 3 h ago','8f3c21a','Raise limit'];
const own=':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}';
const tokens=owned?'':own;
const html='<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x'+(layout==='desktop'?1100:900)+'"><style>'+tokens+'body{background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:60%;width:50%;padding:24px;background:var(--card)}button{border:0;background:var(--primary)}</style></head><body><div class="card">'+shown.map((t,i)=>i===shown.length-1?'<button>'+t+'</button>':'<p>'+t+'</p>').join('')+leak+'</div></body></html>';
answer({title:'Projects: '+layout,html});process.exit(0);
}
if(wide&&/Review(Gate|Override|Blocked)Page/.test(prompt)){
const banner=layout==='desktop'&&prompt.includes('ReviewGatePage')&&!prompt.includes('review failed: no-banner')?'<div class="banner">Source not provided</div>':'';
const own=':root{--ink:#111;--paper:#eeeeee;--card:rgb(200,220,250);--primary:#f3c33b}:root[data-theme="dark"]{--ink:#eee}';
const tokens=owned?'':own;
const html='<!doctype html><html><head><meta name="artboard-size" content="'+wide+'x'+(layout==='desktop'?1100:900)+'"><style>'+tokens+'body{background:var(--paper);color:var(--ink)}.card{position:absolute;box-sizing:border-box;left:45%;top:60%;width:50%;padding:24px;background:var(--card)}button{border:0;background:var(--primary)}</style></head><body>'+banner+'<div class="card">'+items.map((t,i)=>i===3?'<button>'+t+'</button>':'<p>'+t+'</p>').join('')+'</div></body></html>';
answer({title:'Review: '+layout,html});process.exit(0);
}
`;
