// Throwaway local spike. From the worktree root run node scripts/planCardCompositionPrototype.ts.
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import postcss from 'postcss';
import { PNG } from 'pngjs';
import { compile, preprocess } from 'svelte/compiler';
import { atomicComponents } from '../src/templates/development-tooling/atomicPreprocess.js';
import { comparePixels } from './shared-checks/checkUnitPixels.ts';

const out = resolve('.cache/harness/219kpy');
const reports = resolve('packages/reports/src');
const parts = reports + '/components/projects-sessions/hub-home';
const source = resolve('output/build-plans/prototypes/harness-hub-final/plans');
const plan = JSON.parse(readFileSync(source + '/plan.json', 'utf8'));
const html = readFileSync(source + '/prototype-snapshot.html', 'utf8');
const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
assert.equal(hash(html), plan.snapshotSha256);
mkdirSync(out, { recursive: true });

// The page plan lacks slot bindings. This is the hand-authored part contract for this trial.
const recipe = {
  component: 'ItemCard', props: { title: 'title', onOpen: 'open', selected: 'selected' },
  slots: {
    head: [
      { component: 'StatusLabel', props: { label: 'project' } },
      { component: 'StatusLabel', props: { state: 'status', label: 'owner' } }
    ],
    labels: [{ component: 'Meter', props: { label: 'caption', value: 'percent', display: 'progress', note: 'detail' } }]
  },
  layout: { spacing: 10, progress: 'inline' }
} as const;

function compose(spec: typeof recipe) {
  const names = new Set<string>();
  function tag(name: string, props: Record<string, string>) {
    names.add(name);
    const args = Object.entries(props).map(([key, field]) => key + '={vm.' + field + '}');
    return '<' + name + ' ' + args.join(' ');
  }
  const root = tag(spec.component, spec.props);
  const slots = Object.entries(spec.slots).map(([slot, nodes]) => [
    '{#snippet ' + slot + '()}',
    ...nodes.map(node => '  ' + tag(node.component, node.props) + ' />'),
    '{/snippet}'
  ].join('\n'));
  const imports = [...names].map(n => "import " + n + " from './" + n + ".svelte';");
  return ['<script>', ...imports, 'let { vm } = $props();', '</script>', root + '>',
    ...slots, '</' + spec.component + '>'].join('\n');
}

// Adapt the prototype's style roles to the shared parts. Keep these overrides inside the fixture.
function layout(spec: typeof recipe) {
  const style = html.match(/<style>([\s\S]*?)<\/style>/);
  assert(style);
  const sheet = postcss.parse(style[1]);
  function rule(selector: string) {
    const rules = sheet.nodes.flatMap(n => n.type === 'rule' && n.selectors.includes(selector) ? n.nodes : []);
    assert(rules.length, selector);
    return rules.map(d=>d.toString()).join(';');
  }
  const gap = spec.layout.spacing;
  const narrow = style[1].match(/@container app \(max-width:(\d+px)\)\{[^@]*?\.card\{padding:(\d+px)\}/);
  assert(narrow);
  return `
  :root{${rule(':root')}}
  body{${rule('body')};overflow:auto}
  *{box-sizing:border-box}
  #sample{-webkit-font-smoothing:antialiased}
  #sample .item-card{${rule('.card')};gap:${gap}px;color:var(--ink)}
  @media(max-width:${narrow[1]}){#sample .item-card{padding:${narrow[2]}}}
  #sample .item-card[data-selected=true]{${rule('.card.sel')}}
  #sample .item-card-title{min-height:0;${rule('h2')}}
  #sample .item-card-title:after{content:"";position:absolute;inset:0;border-radius:inherit}
  #sample .pill{${rule('.pill')};line-height:1.5}
  #sample .pill.warn{${rule('.pill.warn')}}
  #sample .pill.info{${rule('.pill.info')}}
  #sample .pill.ok{${rule('.pill.ok')}}
  ${spec.layout.progress === 'inline' ? `
  #sample .meter{width:100%;grid-template-columns:1fr auto;align-items:center;gap:${gap}px 8px}
  #sample .meter-head{grid-area:1/2}
  #sample .meter-head span{display:none}
  #sample .meter-head strong,#sample .meter-note{${rule('.mut')};font-weight:400;font-variant-numeric:normal;line-height:round(nearest,1.5em,1px)}
  #sample .meter-track{grid-area:1/1;${rule('.bar')}}
  #sample .meter-fill{${rule('.bar i')}}
  #sample .meter-note{grid-column:1/-1}` : ''}`;
}

// Cache the prototype's own font once. The standalone demo and Chromium checks work offline.
function fontSheet() {
  const cached = out + '/inter.css';
  if (!existsSync(cached)) {
    const url = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
    assert(html.includes(url));
    const get = (src:string) => execFileSync('curl',['-4','-fsS','--retry','2','--connect-timeout','5','--max-time','15',src]);
    const faces = get(url).toString().replace(/https:\/\/fonts\.gstatic\.com\/s\/inter\/[\w./-]+\.ttf/g,
      src => 'data:font/ttf;base64,' + get(src).toString('base64'));
    assert(!faces.includes('https:') && faces.includes('data:font/ttf'));
    writeFileSync(cached,faces);
  }
  return readFileSync(cached,'utf8');
}
const setup = performance.now();
const fonts = fontSheet();
const start = performance.now();
console.log({fontSetupMs:start-setup});
const generated = compose(recipe);
const css = layout(recipe);
const generatedMs = performance.now() - start;
writeFileSync(out + '/PlanSummary.svelte', generated);
writeFileSync(out + '/layout.css', css);
assert.deepEqual([...generated.matchAll(/<([A-Z]\w+) /g)].map(m=>m[1]),['ItemCard','StatusLabel','StatusLabel','Meter']);
const bundleStart = performance.now();
const result = await build({
  stdin: { resolveDir: parts, contents: `
    import { mount, unmount } from 'svelte';
    import Card from './PlanSummary.svelte';
    import { planCard } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
    const target = document.querySelector('#sample'), note = document.querySelector('output');
    let instance, selected = false, current = 0;
    const states = ['in-review', 'in-progress', 'done'];
    function render() {
      const plan = {id:'p2',project:'TrellisPilot',title:'Reliable offline downloads and QA checklist',
        steps:[],state:states[current],done:[3,4,5][current],total:5,
        planning:{ artifacts:{design:{links:[1,2].map(n=>({kind:'image',url:'https://example.org/'+n+'.png'}))}}}};
      const card = planCard(plan,[{itemId:plan.id,state:'working',model:'Opus 5.5'}]);
      const vm = {title:plan.title, project:plan.project, selected, status:card.status,
        owner:card.model+' · '+card.status, caption:'Steps completed',
        percent:100*card.progress.done/card.progress.total, progress:card.progress.text,
        detail:card.images+' screenshots', open:()=>{selected=!selected;render();target.querySelector('button').focus()}};
      if(instance) unmount(instance);
      instance = mount(Card,{target,props:{vm}});
      note.textContent = selected ? 'Opened '+plan.id+' · '+plan.title : 'Select the card to open the mock plan.';
      document.querySelectorAll('nav button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===current)));
    }
    document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>{current=i;selected=false;render()});
    render();` },
  tsconfigRaw:{compilerOptions:{target:"ES2022"}},bundle:true, write:false, outdir:out, minify:true, conditions:['svelte','browser'],
  alias: { $reports: reports, $shared: reports+'/components' },
  plugins: [{ name:'spike', setup(b) {
    b.onResolve({filter:/PlanSummary\.svelte$/},()=>({path:parts+'/PlanSummary.svelte'}));
    b.onLoad({filter:/\.svelte$/},async ({path})=>{
      const input = path.endsWith('/PlanSummary.svelte') ? generated : readFileSync(path,'utf8');
      const {code} = await preprocess(input,atomicComponents(),{filename:path});
      return {contents:compile(code,{filename:path,generate:'client',css:'injected'}).js.code};
    });
  }}]
});
const bundleMs = performance.now() - bundleStart;
const file = out + '/index.html';
const asset = (ext:string) => result.outputFiles.find(f=>f.path.endsWith(ext))!.text;
writeFileSync(file,`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Plans · composition spike</title>
<style>${fonts}${readFileSync(reports+'/lib/styles/app-tokens.css','utf8')}${asset('.css')}${css}
main{width:min(1168px,calc(100% - 32px));margin:48px auto}nav{display:flex;gap:8px;margin:20px 0;flex-wrap:wrap}
nav button{font:inherit;color:inherit;cursor:pointer;background:var(--surface);border:1px solid var(--line2);padding:8px 14px;border-radius:99px}
nav [aria-pressed=true]{color:var(--gold);border-color:currentColor}output{display:block;margin-top:20px;color:var(--ink2)}
small{color:var(--gold);letter-spacing:.08em}h1{margin:6px 0;font-size:26px}</style>
<main><small>HARNESS HUB · MOCK DATA</small><h1>Plan summary</h1>
<nav aria-label="Example state"><button>Needs you</button><button>Running</button><button>Done</button></nav>
<div id="sample"></div><output aria-live="polite"></output></main>
<script>${asset('.js').replaceAll('</script','<\\/script')}</script></html>`);
console.log({generatedMs,bundleMs,file});

// Third card in each pinned default Plans frame. Width comes from the host, height is intrinsic.
const crops = {desktop:[244,426,1168,147],tablet:[86,426,728,147],phone:[16,466,358,164]};
const verifyStart = performance.now();
const browser = await chromium.launch({headless:true});
const errors:string[] = [];
try {
  const page = await browser.newPage({offline:true});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.setDefaultTimeout(4000);
  await page.goto(pathToFileURL(file).href);
  const card = page.locator('#sample article');
  await card.waitFor();
  assert.equal(await card.locator('[data-part=StatusLabel]').count(),2);
  assert.equal(await card.getByRole('meter').getAttribute('aria-valuenow'),'60');
  assert.match(await card.innerText(),/2 screenshots/);
  for (const [size,[x,y,width,height]] of Object.entries(crops)) {
    const shot = plan.sections[0].referenceCrops.find((s:{id:string})=>s.id==='page-PlansPage-default-'+size);
    const bytes = readFileSync(source+'/'+shot.file);
    assert.equal(hash(bytes),shot.sha256);
    const reference = new PNG({width,height});
    PNG.bitblt(PNG.sync.read(bytes),reference,x,y,width,height,0,0);
    await page.setViewportSize({width:shot.width,height:shot.height});
    await page.locator('main').evaluate((el,w)=>el.style.width=w+'px',width);
    await card.evaluate(async el=>{
      await document.fonts.ready;
      if(!document.fonts.check('700 16px Inter') || !getComputedStyle(el).fontFamily.includes('Inter')) throw Error('Font not ready');
      const bounds=()=>JSON.stringify(el.getBoundingClientRect());
      const first=bounds();
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      if(bounds()!==first || el.scrollWidth>el.clientWidth) throw Error('Unstable or overflowing card');
    });
    const actual=await card.screenshot({path:out+'/'+size+'.png',animations:'disabled'});
    const expected=PNG.sync.write(reference);
    writeFileSync(out+'/'+size+'-reference.png',expected);
    const score=comparePixels(expected,actual);
    console.log(size,PNG.sync.read(actual).width,PNG.sync.read(actual).height,score.match.toFixed(2));
    if(score.diff) writeFileSync(out+'/'+size+'-diff.png',score.diff);
    if(score.match < 90) process.exitCode=1;
  }
  await page.locator('main').evaluate(el=>el.style.width='');
  await card.getByRole('button').click();
  assert.match(await page.locator('output').innerText(),/^Opened p2/);
  await page.keyboard.press('Enter');
  assert.equal(await card.getAttribute('data-selected'),'false');
  for(const [state,value] of [['Running','80'],['Done','100'],['Needs you','60']]){
    await page.getByRole('button',{name:state,exact:true}).click();
    assert.equal(await card.getByRole('meter').getAttribute('aria-valuenow'),value);
    assert((await card.innerText()).toLowerCase().includes(state.toLowerCase()));
  }
  await page.mouse.move(0,0);
  await page.locator('h1').click();
  await page.evaluate(async()=>{await document.fonts.ready; await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))});
  await page.screenshot({path:out+'/demo.png'});
  assert.deepEqual(errors,[]);
  console.log('Interactions passed');
} finally {await browser.close()}
console.log({verifyMs:performance.now()-verifyStart,totalMs:performance.now()-start});
