// @harness-uid u_jmdpwwgvib
// Offline by default. Optional one-time font setup: bun scripts/DesignFactory.plans.ts --prepare-fonts
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseExpressionAt } from 'acorn';
import { compilePage } from '../packages/engine/src/lib/development-tooling/compiler';
import { atomicComponents } from '../src/templates/development-tooling/atomicPreprocess.js';

import { clientEntry, serverEntry, publishDemo, interSheet } from './UIBuildFactory.render';
import { compose } from '../packages/engine/src/index';
import { design, componentSnapshot } from '../packages/engine/src/lib/development-tooling/design';
import { designCatalog } from './DesignFactory.component';
import { plans, detail } from './DesignFactory.plansView';

import { pageStyles } from './DesignFactory.plansLayout';

import { prepareLayout, layoutEntry } from './DesignFactory.layout';
const source = resolve('output/build-plans/prototypes/harness-hub-final/plans');
const plan = JSON.parse(readFileSync(source + '/plan.json', 'utf8'));
const html = readFileSync(source + '/prototype-snapshot.html', 'utf8');
assert.equal(createHash('sha256').update(html).digest('hex'), plan.snapshotSha256);

// Keep network access out of design, plan, build and test. The cache is shared with Hub previews.
if (process.argv.includes('--prepare-fonts')) {
	if (!existsSync(interSheet)) {
		const url = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
		assert(html.includes(url));
		const get = (src: string) =>
			execFileSync('curl', [
				'-4',
				'-fsS',
				'--retry',
				'2',
				'--connect-timeout',
				'5',
				'--max-time',
				'15',
				src
			]);
		const faces = get(url)
			.toString()
			.replace(
				/https:\/\/fonts\.gstatic\.com\/s\/inter\/[\w./-]+\.ttf/g,
				(src) => 'data:font/ttf;base64,' + get(src).toString('base64')
			);
		assert(!faces.includes('https:') && faces.includes('data:font/ttf'));
		mkdirSync(dirname(interSheet), { recursive: true });
		writeFileSync(interSheet, faces, { flag: 'wx' });
	}
	console.log(interSheet);
	process.exit(0);
}

const request = process.argv.includes('--composition')
	? JSON.parse(readFileSync(0, 'utf8'))
	: { name: 'Plans', options: {} };
const layout = prepareLayout(request.name, request.options);
const { out, builtin } = layout;
const reports = resolve('packages/reports/src');
const parts = reports + '/components/projects-sessions/hub-home';
mkdirSync(out, { recursive: true });

// Read literal mock rows only. Never run JavaScript from the prototype.
function literal(node: ReturnType<typeof parseExpressionAt>): unknown {
	if (node.type === 'Literal') return node.value;
	if (node.type === 'ArrayExpression')
		return node.elements.map((n) => {
			assert(n && n.type !== 'SpreadElement');
			return literal(n);
		});
	if (node.type === 'ObjectExpression')
		return Object.fromEntries(
			node.properties.map((p) => {
				assert(
					p.type === 'Property' && !p.computed && p.key.type === 'Identifier' && p.kind === 'init'
				);
				return [p.key.name, literal(p.value as typeof node)];
			})
		);
	throw Error('Expected literal mock data');
}
const pos = html.indexOf("\nplans:[\n{id:'p6'");
assert(pos >= 0);
const seed = html.slice(html.indexOf('[', pos), html.indexOf('}],\n', pos) + 2);
const rows = literal(parseExpressionAt(seed, 0, { ecmaVersion: 'latest' }));
assert(Array.isArray(rows) && rows.length === 8);
const started = performance.now();
const {
	catalog: { items },
	rules
} = designCatalog(process.cwd());
const page = design(items, builtin ? plans : layout.views, '$shared/');
const dialog = design(items, builtin ? detail : layout.panel, '$shared/');
const decisions = [...page.decisions, ...dialog.decisions];
writeFileSync(out + '/inventory.json', JSON.stringify({ items, decisions }, null, 2));
const blocked = decisions.filter((d) => d.action !== 'reuse');
assert(page.views && dialog.views, JSON.stringify(blocked));
const catalog = { ...page.catalog, ...dialog.catalog };
console.log({
	scanned: items.length,
	contracts: items.filter((c) => !c.unsupported).length,
	selected: Object.keys(catalog)
});
const virtual: Record<string, string> = {
	'GeneratedPage.svelte': compose(catalog, page.views),
	'GeneratedPanel.svelte': compose(catalog, dialog.views),
	'Fixture.svelte': `<script>
 import Page from './GeneratedPage.svelte';
 import Panel from './GeneratedPanel.svelte';
 import {provideHomeCosChat} from './hubHomeChatContext.svelte';
 const chat=provideHomeCosChat();
 let {model,panel}=$props();
 $effect(()=>{if(chat.target){chat.close();$model.navigate('Chat')}});
 </script><Page vm={$model}/>{#if $panel}<Panel vm={$panel}/>{/if}`
};
const styles = pageStyles(html) + layout.css;
const emitMs = performance.now() - started;
for (const [name, code] of Object.entries(virtual)) writeFileSync(out + '/' + name, code);
writeFileSync(out + '/layout.css', styles);
writeFileSync(
	out + '/recipe.json',
	JSON.stringify(
		{ catalog, plans: page.views, detail: dialog.views, rules: componentSnapshot(rules, catalog) },
		null,
		2
	)
);
const entry = builtin
	? `

import {writable} from 'svelte/store';
import {initialBindings,interactive,primary,mockSession,envelope} from 'event-preview';
import Fixture from './Fixture.svelte';
import {readRecords,plansStore,project} from 'store-fixture';
function present(rows,connection){
let mode='default',latest,actions=interactive(initialBindings),bindings=initialBindings,planning=false;
let pending=false,saveMessage='';
if(connection){
 planning=true;
 bindings=connection.bindings;
 actions=interactive(bindings,null,connection.policies,connection.user);
}
async function send(control){
 pending=true;
 saveMessage='Saving…';
 update(latest);
 try{
   const response=await fetch('/query',{method:'POST',headers:{'Content-Type':'application/json','X-Plans-Spike':'1'},
    body:JSON.stringify(envelope(bindings[control],control,actions.snapshot().view,connection.revision,crypto.randomUUID()))});
   if(!response.ok)throw Error('Write refused');
   const result=await response.json();
   connection.user=result.user;
   connection.revision=result.revision;
   saveMessage='Saved';
 }catch{
   actions=interactive(bindings,null,connection.policies,connection.user);
   saveMessage='Not saved';
 }finally{pending=false;update(latest)}
}
function notifyParent(){
 if(window.parent!==window)window.parent.postMessage({kind:'plan-result',result:actions.snapshot()},'*');
}
function fire(control){
 if(!planning||!bindings[control]||pending)return;
 actions.press(control);
 if(connection&&(bindings[control].save||bindings[control].serverClick!=='none')){void send(control);return}
 update(latest);
 notifyParent();
}
const model=writable(null);
const store=plansStore(()=>connection?null:sessionStorage);
const panel=writable(null);
let opener;
function close(){if(latest)fire('Modal.onClose');panel.set(null);requestAnimationFrame(()=>opener?.focus())}
function show(title,description,steps=[]){
 opener=document.activeElement;
 panel.set({title,description,steps,close,visible:true,variant:'section'});
}
function choose(state){
 close();
 if(state===mode) return;
 location.hash=state;
}
function switcher(label='Mock data'){
 if(connection)return;
 show('Plans preview',label+' · choose a state to preview', ['default','empty','loading','unavailable','refresh','offline'].map(id=>({
 id,title: ({default:'Eight plans',refresh:'Refresh from mock store',offline:'Read saved design offline'})[id]||id[0].toUpperCase()+id.slice(1), status:id===mode?'active':'',open:()=>choose(id)})))
}
function refresh(){
 delete document.body.dataset.ready;
 if(mode==='loading')return store.clear();
 const refreshRequested=mode==='refresh'||mode==='unavailable';
 const scope={source:refreshRequested?'workspace':'design',owner:'mock-owner',workspace:mode==='empty'?'empty':'plans'};
 if(mode==='offline')return store.load(scope);
 if(!refreshRequested)return store.load(scope,async()=>mode==='empty'?[]:rows);
 const updated=rows.map((r,i)=>i===0?{...r,title:'Updated by the mock store'}:r);
 return store.load(scope,async()=>{if(mode==='unavailable')throw Error('Read failed');return readRecords(updated)});
}
function update(snapshot){
 latest=snapshot;
 const {status,data}=snapshot;
 const {view}=actions.snapshot();
 const editing=planning&&Boolean(bindings[primary]);
 const selected=bindings[primary]?.target;
 const label=({waitingOnly:'Waiting only',reverseOrder:'Reverse order'})[selected]||selected;
 const actionTitle=label+' · '+(view[selected]?'On':'Off');
 const loading=status==='loading';
 const result=project(data??[]);
 let notice=null;
 if(status==='unavailable'||status==='refused')
   notice={kind:'error',title:'This page could not load',text:'The main Mac is not answering. Your tasks are safe.',retry:()=>{fire('EmptyMessage.retry');choose('default')}};
 if(data&&!data.length)notice={kind:'empty',title:'No plans yet',text:'Tell an agent what should be true at the end.'};
 const cards=result.cards.filter(c=>!planning||!view.waitingOnly||c.card.waiting).map(c=>({...c,open:()=>{
   fire('PlanCard.open');
   show(c.title,c.description,(c.steps??[]).map(step=>({...step,open:bindings['ListRow.open']?()=>fire('ListRow.open'):undefined})));
 }}));
 if(planning&&view.reverseOrder)cards.reverse();
 const vm={editing,filterTitle:'View',filters:[{label:actionTitle}],preference:()=>fire(primary),mock:true,title:'Plans',page:'plans',scope:'work',alerts:{needsYou:10,vaultPending:5,remindersDue:2,overloaded:0},
   account:{name:'Jordan Doe',open:()=>{fire('AppShell.account.open');switcher()},meter:{now:Date.parse('2026-12-21T10:30Z'),quota:[10,100].map((left,i)=>({
       provider:i?'codex':'claude',readAt:'2026-12-21T10:30Z',id:'example'+i,
       limits:[{id:'weekly',label:'Weekly',left,resetsAt:null}]}))}},
   navigate:name=>{fire('AppShell.onNavigate');switcher(name==='plans'?'Mock data':'Only Plans is included in this demo')},
   changeScope:()=>fire('AppShell.onScopeChange'),vault:()=>{fire('AppShell.onOpenVault');switcher('Only Plans is included in this demo')},
   loading,notice,cards,summary:loading?'Loading…':notice?'\\u00a0':cards.length+' plans · '+result.waiting+' waiting for you'};
 if(connection)vm.summary+=' · '+connection.engine+' test DB'+(saveMessage?' · '+saveMessage:'');
 if(status==='offline')vm.summary+=' · Offline copy';
 if(mode==='refresh'&&data)vm.summary+=' · Mock store';
 model.set(vm);
}
update({status:'ready',data:rows});
function start(){
 if(connection){
   store.seed({owner:'mock-owner',source:'workspace',workspace:'test-db'},rows);
   store.subscribe(update);
   document.body.dataset.ready='database';
   return;
 }
 const saved=document.getElementById('action-plan');
 planning=Boolean(saved)||['#design','#plan'].includes(location.hash)||location.pathname.endsWith('/design.html');
 if(saved){
   const plan=JSON.parse(saved.textContent);
   bindings=plan.bindings;
   actions=interactive(bindings,mockSession,plan.policies);
 }
 if(!saved&&planning&&parent!==window){
   addEventListener('message',event=>{
     if(event.source!==parent||event.data?.kind!=='preview-plan')return;
     const next=event.data;
     try{
       actions=interactive(next.bindings,next.denied?null:mockSession,next.fields);
       bindings=next.bindings;
       update(latest);
       notifyParent();
     }catch{parent.postMessage({kind:'invalid-plan'},'*')}
   });
   parent.postMessage({kind:'preview-ready'},'*');
 }
addEventListener('hashchange',()=>{mode=location.hash.slice(1)||'default';refresh()});
addEventListener('keydown',e=>{if(e.key==='F2'){e.preventDefault();switcher()}});

 mode=location.hash.slice(1)||'default';
 if(mode==='default')store.seed({owner:'mock-owner',source:'design',workspace:'plans'},rows);
 store.subscribe(snapshot=>{
   update(snapshot);
   if(snapshot.status!=='loading'||mode==='loading')document.body.dataset.ready=mode;
 });
 if(mode!=='default')refresh();
}
return {model,panel,start};
}`
	: layoutEntry;
const bundle = performance.now();
const settings = {
	parts,
	out,
	virtual,
	preprocessors: atomicComponents(),
	alias: {
		'resource-store': resolve('packages/engine/src/lib/development-tooling/runtime.ts'),
		'event-preview': resolve('scripts/DesignFactory.event.ts'),
		query: resolve('scripts/DesignFactory.query.ts'),
		$reports: reports,
		$shared: reports + '/components',
		'store-fixture': resolve('scripts/DesignFactory.plansFixture.ts')
	}
};
const client = await compilePage('client', { ...settings, entry: entry + clientEntry });
const server = await compilePage('server', { ...settings, entry: entry + serverEntry });
const assets = {
	out,
	rows: builtin ? rows : layout.data,
	custom: !builtin,
	css: client.css + styles,
	js: client.js,
	server: server.js
};
await publishDemo(assets);
layout.save();
console.log({ emitMs, bundleAndWriteMs: performance.now() - bundle });
