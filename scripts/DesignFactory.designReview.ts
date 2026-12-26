// @harness-uid u_ucmlcpz4s4
// Offline review artifact. The comparison gallery is optional.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { actionEditor, actionScript, actionStyles } from './DesignFactory.eventView';
import { buildSync } from 'esbuild';
import { chromium } from 'playwright';
import type { Candidate } from '../packages/engine/src/index';
import type { plansData } from './UIPlanFactory.pageData';

const out = resolve('.cache/harness/rbscd6');
const read = (name: string) => JSON.parse(readFileSync(out + '/' + name + '.json', 'utf8'));
const data: ReturnType<typeof plansData> = read('page-data');
const { items }: { items: Candidate[] } = read('inventory');
const selected = new Set(
	Object.values(read('recipe').catalog as Record<string, { source: string }>).map(
		(part) => part.source
	)
);
const included = (part: Candidate) => selected.has('$shared/' + part.source);
const scores: Record<string, number> = existsSync(out + '/scores.json') ? read('scores') : {};
const example = existsSync(out + '/modules.json') ? read('modules') : null;
const escape = (v: string) =>
	v
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
const uses = data.views.flatMap((v) => v.uses.map((u) => ({ ...u, page: v.name })));
const labels = (keys: string[]) =>
	keys.map((k) => data.fields.find((f) => f.key === k)!.label).join(', ');
const fieldList = data.fields
	.map(
		(f) => `<article data-views="${escape(
			data.views
				.filter((v) => v.select.includes(f.key))
				.map((v) => v.name)
				.join(' ')
		)}">
<div><b>${escape(f.label)}</b> <code>${escape(f.key)}</code><small>${escape(f.grant)} · read only</small></div>
<p>${escape([...new Set(f.consumers)].join(' · '))}</p></article>`
	)
	.join('');
const local = uses
	.filter((u) => u.local)
	.map((u) => `<p><b>${escape(u.consumer)}</b> · ${escape(u.local!)}</p>`)
	.join('');
const components = items
	.slice()
	.sort((a, b) => Number(included(b)) - Number(included(a)) || b.usedBy.length - a.usedBy.length)
	.map((c) => {
		const used = included(c);
		const bindings = used ? uses.filter((u) => u.consumer.split(/[. ]/)[0] === c.name) : [];
		return `<details data-used="${used}" data-name="${escape(c.name.toLowerCase())}">
 <summary>${escape(c.name)}<small>${used ? 'In page · ' : ''}${c.usedBy.length} importers</small></summary>
 <p>${escape(c.source)}</p>${bindings.map((u) => `<p><b>${escape(u.page + ' / ' + u.consumer)}</b><br>${escape([labels(u.fields), u.local].filter(Boolean).join(' · '))}</p>`).join('')}
 <p>${escape(c.unsupported ?? 'Inputs · ' + [...c.props, ...(c.slots ?? [])].join(', '))}</p>
 <p>${escape(c.usedBy.join(' · '))}</p></details>`;
	})
	.join('');
const examples = (example?.modules ?? [])
	.map(
		(m: { job: string; candidates: { name: string }[] }) =>
			`<article><b>${escape(m.candidates[0]!.name)}</b><p>${escape(m.job)}</p></article>`
	)
	.join('');
const options = Object.entries(scores)
	.map(
		([name, n]) =>
			`<option value="${escape(name)}">${escape(name.replace('-', ' · '))} — ${n.toFixed(2)}%</option>`
	)
	.join('');
const runtime = buildSync({
	entryPoints: ['scripts/DesignFactory.event.ts'],
	globalName: 'Events',
	format: 'iife',
	bundle: true,
	minify: true,
	write: false
}).outputFiles[0]!.text;
const { design, layout, factoryDefinition, factoryTests, pageChecks, workspace } =
	read('Plans.plan');
const manifest = JSON.stringify({
	workspace,
	design,
	layout,
	factoryDefinition,
	factoryTests,
	pageChecks,
	data,
	components: read('recipe'),
	factory: null
}).replaceAll('<', '\\u003c');
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plans · Harness review</title><style>
*{box-sizing:border-box}body{font:14px/1.45 system-ui;margin:0;background:#161616;color:#f6f5ef}
header,nav,.row,article>div{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header{height:62px;padding:0 20px;border-bottom:1px solid #373632}header b{font-size:18px}
header a{margin-left:auto}a,code{color:#f8cb43}a{text-decoration:none}a:hover{text-decoration:underline}
main{display:grid;height:calc(100dvh - 62px);grid-template-columns:minmax(0,1fr) minmax(410px,36%)}
section{display:flex;flex-direction:column;min-height:0}aside{background:#202020;overflow-y:auto;padding:0 20px 30px;border-left:1px solid #363632}
iframe{width:100%;border:0;flex:1}h1{font-size:22px;margin:19px 0 4px}h2{font-size:16px;margin:20px 0 6px}
nav{position:sticky;top:0;background:#202020;padding:14px 0;z-index:1}
button,select,input{font:inherit;color:inherit;background:#2b2b2b;padding:7px 12px;border:1px solid #47453e;border-radius:9px;cursor:pointer}
button[aria-pressed=true]{color:#181611;background:#f7c840;border-color:#f7c840;font-weight:600}
button:hover,select:hover{border-color:#e4b933}small{color:#90d8c4;margin-left:auto;font-size:12px}summary small{float:right}
article,details{padding:12px 0;border-bottom:1px solid #393936}p{color:#bab8b0;margin:4px 0;overflow-wrap:anywhere}summary{cursor:pointer;font-weight:600}
.row{padding:12px 16px;border-bottom:1px solid #363632}#compare{overflow:auto;padding:15px;text-align:center}
img{max-width:100%;max-height:calc(100dvh - 200px);border:1px solid #363632}
[hidden]{display:none!important}#needle{width:100%;cursor:text;margin:12px 0 4px}
.tag{color:#f7c840;font-weight:600}#filter{margin-top:10px}
@media(max-width:930px){main{display:block;height:auto}header{padding:0 12px}section{height:68dvh}aside{padding:0 15px 28px;border-top:1px solid #47453e}header span{display:none}img{max-height:45dvh}nav{gap:5px}button{padding:7px 9px}}
${actionStyles}</style><header><b>Harness / Plans</b><span class="tag">Offline spike</span><a href="index.html">Open full page ↗</a></header>
<main><section><div class="row"><button id="live" aria-pressed="true">1 · Design</button><button id="plan" aria-pressed="false">2 · Plan</button>
<button ${options ? '' : 'hidden'} id="pics" aria-pressed="false">Compare 12 views</button><span id="hint">Profile or F2 switches data</span></div>
<iframe title="Generated Plans page" src="design.html#design"></iframe><div id="compare" hidden>
<div class="row"><select aria-label="View" id="shot">${options}</select><select id="version" aria-label="Version">
<option>Generated</option><option>Reference</option><option>Difference</option></select></div>
<img alt="Selected page comparison"></div></section>
<aside><nav><button aria-pressed="false" data-tab="actions">Actions</button><button aria-pressed="true" data-tab="values">Data</button>
<button aria-pressed="false" data-tab="factories">Factories</button><button aria-pressed="false" data-tab="parts">Components</button></nav>
${actionEditor}<div id="values"><span class="tag">${escape(data.query.operation)} · ${data.query.select.length} selected of ${data.fields.length} fields</span>
<h1>What the page reads</h1><p>The server requests the list and detail together. Select a view to trace which fields it uses.</p>
<select id="filter" aria-label="View bindings"><option value="">All views</option>${data.views.map((v) => `<option>${escape(v.name)}</option>`).join('')}</select>
<details><summary>Local and mock values</summary>${local}</details>
${fieldList}<p><a href="page-data.json">Inspect query and bindings ↗</a></p></div>
<div id="factories" hidden><span class="tag">Engine query</span><h1>Owner-only plan data</h1>
<p>The engine checks the signed-in account and each field before reading. Opening Plans runs no factory.</p>
<article><b>Workspace fields</b><p>${workspace.query.select.map((key: string) => escape(workspace.permissions.fields[key].label)).join(' · ')}</p>
<p>Read only · No data sent by page actions</p></article>
<h2>Action factories in the design preview</h2><p>${factoryTests.map((f: { name: string }) => escape(f.name)).join(', ')} handles the optional display preference.</p>
${
	example
		? `<h2>When a factory is missing</h2><p>${escape(example.brief.goal)} These suggestions come from ${example.moduleCount} runtime modules. They require review.</p>
${examples}<p><a href="modules.json">Inspect module candidates ↗</a></p>`
		: ''
}</div>
<div id="parts" hidden><span class="tag">${selected.size} reused · ${items.length} discovered</span><h1>Component usage</h1>
<p>Expand a component for bindings and direct Svelte imports. Search the full catalog to find other parts.</p>
<input type="search" aria-label="Component name" placeholder="Find a component" id="needle">
<label><input id="only" type="checkbox" checked> Used on this page</label>${components}</div></aside></main>
<script>
${runtime.replaceAll('</script', '<\\/script')}
const manifest=${manifest};
const el=id=>document.getElementById(id), all=s=>document.querySelectorAll(s);
${actionScript}
for(const tab of all('[data-tab]'))tab.onclick=()=>{
 if(tab.dataset.tab==='actions'&&el('plan').getAttribute('aria-pressed')!=='true'){el('plan').click();return}
 for(const b of all('[data-tab]')){b.setAttribute('aria-pressed',b===tab);el(b.dataset.tab).hidden=b!==tab}
 document.querySelector('aside').scrollTop=0;
};
el('filter').onchange=()=>{for(const row of all('[data-views]'))row.hidden=!row.dataset.views.includes(el('filter').value)};
function search(){for(const d of all('[data-name]'))d.hidden=el('only').checked&&d.dataset.used==='false'||!d.dataset.name.includes(el('needle').value.toLowerCase())}
el('needle').oninput=()=>{el('only').checked=!el('needle').value;search()};el('only').onchange=search;search();
function picture(){
 const n=el('shot').value,v=el('version').value;
 document.querySelector('img').src=(v==='Reference'?'../../../output/build-plans/prototypes/harness-hub-final/plans/reference-crops/page-PlansPage-':'')+n+(v==='Difference'?'-diff':'')+'.png';
}
el('shot').onchange=el('version').onchange=picture;
for(const id of ['live','plan','pics'])el(id).onclick=()=>{
 const pics=id==='pics',planning=id==='plan';
 for(const key of ['live','plan','pics'])el(key).setAttribute('aria-pressed',key===id);
 el('compare').hidden=!pics;frame.hidden=pics;el('hint').hidden=pics;
 if(pics){picture();return}
 el('hint').textContent=planning?'Try a button to see its effects':'Profile or F2 switches data';
 if(planning){document.querySelector('[data-tab=actions]').click();preview()}
 else{frame.contentWindow.postMessage({kind:'preview-plan',fields:baseFields,bindings:initialBindings},'*');document.querySelector('[data-tab=values]').click()}
};
if(location.hash==='#plan')el('plan').click();
</script></html>`;
writeFileSync(out + '/review.html', page);
if (!process.argv.includes('--emit-only')) {
	const browser = await chromium.launch();
	try {
		const tab = await browser.newPage({ offline: true, viewport: { width: 1460, height: 960 } });
		tab.setDefaultTimeout(5000);
		const errors: string[] = [];
		tab.on('pageerror', (error) => errors.push(error.message));
		await tab.goto(pathToFileURL(out + '/review.html').href);
		await tab.frameLocator('iframe').locator('body[data-ready=design]').waitFor({ timeout: 5000 });
		await tab.screenshot({ path: out + '/review.png' });
		await tab.click('#plan');
		const frame = tab.frameLocator('iframe');
		await frame.getByRole('button', { name: /Waiting only/ }).click();
		await tab.locator('#trace li').nth(5).waitFor();
		assert.equal(await frame.locator('[data-part=PlanCard]').count(), 3);
		assert.match(await tab.locator('#savedValue').innerText(), /true/);
		await tab.screenshot({ path: out + '/actions.png' });
		await tab.selectOption('#route', 'value');
		await tab.click('#apply');
		await frame.getByRole('button', { name: /Waiting only · Off/ }).click();
		await tab.locator('#outbound').filter({ hasText: '"value":true' }).waitFor();
		await tab.selectOption('#route', 'client');
		await tab.click('#apply');
		await frame.getByRole('button', { name: /Waiting only · Off/ }).click();
		await tab.getByText('view.waitingOnly = true', { exact: true }).waitFor();
		assert.equal(await tab.locator('#outbound').innerText(), 'No data sent');
		await tab.selectOption('#route', 'signal');
		await tab.check('#save');
		await tab.selectOption('#update', 'on');
		await tab.click('#apply');
		await frame.getByRole('button', { name: /Waiting only · Off/ }).click();
		await frame.getByRole('button', { name: /Waiting only · On/ }).click();
		await tab.waitForFunction(() => document.querySelectorAll('#trace li').length === 4);
		await tab.check('#deny');
		await frame.getByRole('button', { name: /Waiting only · Off/ }).click();
		await tab.getByText(/client value restored/).waitFor();
		assert.match(await tab.locator('#savedValue').innerText(), /false/);
		await tab.uncheck('#deny');
		await tab.getByText('Add a field with permissions').click();
		await tab.fill('#newField', 'compactLayout');
		await tab.click('#createField');
		await tab.getByText(/choose both read/).waitFor();
		await tab.selectOption('#readRule', 'owner');
		await tab.selectOption('#writeRule', 'never');
		await tab.click('#createField');
		assert(await tab.isDisabled('#save'));
		await tab.selectOption('#control', 'PlanCard.open');
		await tab.selectOption('#target', 'reverseOrder');
		await tab.uncheck('#save');
		await tab.selectOption('#serverClick', 'none');
		await tab.click('#apply');
		await frame.locator('[data-part=PlanCard]').first().click();
		await tab.getByText('view.reverseOrder = true', { exact: true }).waitFor();
		assert.match(await tab.locator('#savedValue').innerText(), /false/);
		const [download] = await Promise.all([tab.waitForEvent('download'), tab.click('#export')]);
		const planFile = JSON.parse(readFileSync(await download.path(), 'utf8'));
		writeFileSync(out + '/edited.plan.json', JSON.stringify(planFile, null, 2));
		assert.equal(planFile.actions.policies.at(-1).write, 'never');
		assert.equal(planFile.actions.bindings['PlanCard.open'].save, false);
		assert.deepEqual(planFile.data.query.select, data.query.select);
		assert.deepEqual(planFile.workspace, workspace);
		await tab.click('[data-tab=values]');
		await tab.selectOption('#filter', 'Detail');
		assert.equal(await tab.locator('[data-views]:visible').count(), 3);
		await tab.getByText('Factories', { exact: true }).click();
		await tab.getByText('Owner-only plan data', { exact: true }).waitFor();
		assert(!JSON.stringify(planFile).includes('PlansFactory'));
		assert.equal(await tab.locator('a[href="modules.json"]').isVisible(), Boolean(example));
		if (example) assert(await tab.getByText('check-access', { exact: true }).isVisible());
		await tab.getByText('Components', { exact: true }).click();
		assert.equal(await tab.locator('[data-name]:visible').count(), selected.size);
		await tab.fill('#needle', 'StatusLabel');
		await tab.locator('[data-name=statuslabel] summary').click();
		assert.match(await tab.locator('[data-name=statuslabel]').innerText(), /PlanCard.svelte/);
		if (options) await tab.click('#pics');
		for (const shot of Object.keys(scores)) {
			await tab.selectOption('#shot', shot);
			for (const version of ['Reference', 'Difference', 'Generated']) {
				await tab.selectOption('#version', version);
				await tab.locator('img').evaluate((img) => (img as HTMLImageElement).decode());
			}
		}
		await tab.setViewportSize({ width: 390, height: 844 });
		assert(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		assert.deepEqual(errors, []);
		console.log(
			'Plan editor, event callbacks, no-op, denial, field policies, second control and export passed'
		);
		console.log(
			'Inspector, field filters, component usage, query permissions, optional comparisons and phone width passed'
		);
	} finally {
		await browser.close();
	}
}
