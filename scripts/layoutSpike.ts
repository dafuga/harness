import { resolveLayout } from '../packages/engine/src/design.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Intent } from '../packages/engine/src/index.ts';
import type { DesignOptions } from './layoutSpike.types.ts';

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,60}$/);
const item = z.strictObject({
	id: z.string().min(1),
	title: z.string().min(1),
	description: z.string(),
	category: z.string(),
	status: z.string(),
	progress: z.number().min(0).max(100).optional()
});
const sample = z.strictObject({ summary: z.string(), items: z.array(item) });
const layout = z.strictObject({
	version: z.literal(1),
	name: id,
	shell: z.literal('AppShell'),
	header: z.literal('PageHeader'),
	pattern: z.enum(['grid', 'list']),
	minCardWidth: z.number().int().min(180).max(640),
	gap: z.number().int().min(4).max(48)
});
const cache = resolve('.cache/harness/rbscd6');
export function outputFor(name: string) {
	const slug = id.parse(name).replace(/Page$/i, '').toLowerCase();
	if (!slug) throw Error('Name the page');
	return slug === 'plans' ? cache : resolve(cache, 'pages', slug);
}
function reference(name: string) {
	const source = id.parse(name).replace(/Page$/, '');
	const saved = outputFor(name) + '/layout.json';
	if (existsSync(saved)) {
		const previous = JSON.parse(readFileSync(saved, 'utf8'));
		const current = layout.parse(previous.layout);
		const recipe = JSON.parse(readFileSync(outputFor(name) + '/recipe.json', 'utf8'));
		return {
			name,
			source: saved,
			components: Object.keys(recipe.catalog),
			pattern: current.pattern,
			minCardWidth: current.minCardWidth,
			gap: current.gap
		};
	}
	const file =
		'packages/reports/src/components/projects-sessions/hub-home/' + source + 'Page.svelte';
	if (!existsSync(file)) throw Error('Unknown reference page ' + name);
	const text = readFileSync(file, 'utf8');
	const grid = text.match(
		/grid-template-columns:\s*repeat\(auto-(?:fit|fill),\s*minmax\(min\(100%,\s*(\d+)px/
	);
	const gap = text.slice(grid?.index ?? 0).match(/gap:\s*var\(--hx-space-(\d+)\)/);
	return {
		name,
		source: file,
		sha256: createHash('sha256').update(text).digest('hex'),
		components: [...new Set([...text.matchAll(/<([A-Z]\w+)\b/g)].map((m) => m[1]!))],
		pattern: grid ? ('grid' as const) : ('list' as const),
		minCardWidth: Number(grid?.[1] ?? 310),
		gap: Number(gap?.[1] ?? 16)
	};
}
export function prepareLayout(name: string, options: DesignOptions) {
	const out = outputFor(name);
	const builtin = out === cache;
	const refs = options.reference ?? (builtin ? [] : ['Plans']);
	if (refs.some((ref) => outputFor(ref) === out))
		throw Error('Cannot reference the output page itself');
	const sources = refs.map(reference);
	const base = sources[0];
	if (options.pattern !== undefined && !['grid', 'list'].includes(options.pattern))
		throw Error('Expected grid or list');
	if (builtin && name.toLowerCase() !== 'plans' && name.toLowerCase() !== 'planspage')
		throw Error('Reserved page name');
	const pattern = options.pattern ?? base?.pattern ?? 'list';
	const layoutName = id.parse(options.layout ?? (pattern === 'grid' ? 'HubGrid' : 'HubList'));
	const registry = resolveLayout(
		resolve(cache, 'layouts'),
		{
			version: 1,
			name: layoutName,
			shell: 'AppShell',
			header: 'PageHeader',
			pattern,
			minCardWidth: base?.minCardWidth ?? 310,
			gap: base?.gap ?? 18
		} as const,
		(value) => layout.parse(value),
		options.pattern
	);
	const { path, config, created } = registry;
	if (
		builtin &&
		(options.layout || options.pattern || refs.length || options.data || options.title)
	)
		throw Error('Use a new page name when adapting the Plans reference.');
	const title =
		options.title ??
		name
			.replace(/Page$/, '')
			.replace(/([a-z])([A-Z])/g, '$1 $2')
			.replaceAll('-', ' ');
	const data = sample.parse(
		options.data
			? JSON.parse(readFileSync(options.data, 'utf8'))
			: {
					summary: 'Example records · mock store',
					items: ['Ready for review', 'In progress', 'Waiting for feedback'].map((status, i) => ({
						id: String(i),
						title: title + ' ' + (i + 1),
						description: 'Example record ' + (i + 1) + ' for ' + title + '.',
						category: 'Example',
						status,
						progress: [100, 60, 30][i]
					}))
				}
	);
	if (new Set(data.items.map((row) => row.id)).size !== data.items.length)
		throw Error('Duplicate item ID');
	const parts = new Set(sources.flatMap((s) => s.components));
	const skeleton = parts.has('ProjectsPageSkeleton');
	const progress = data.items.some((i) => i.progress !== undefined);
	const views: Intent[] = [
		{
			role: config.shell,
			props: {
				activePage: 'page',
				pageScope: 'mock',
				scope: 'scope',
				alerts: 'alerts',
				mockMode: 'mock',
				account: 'account',
				onNavigate: 'navigate',
				onScopeChange: 'navigate',
				onOpenVault: 'navigate'
			},
			slots: {
				children: [
					{
						role: config.header,
						region: 'header',
						props: { title: 'title', summary: 'summary' },
						slots: {
							children: [
								{ role: 'StatusLabel', props: { label: 'filter', onOpen: 'toggle', tone: 'tone' } }
							]
						}
					},
					...(skeleton
						? [{ role: 'ProjectsPageSkeleton', when: 'loading', props: { label: 'summary' } }]
						: []),
					{
						role: 'EmptyMessage',
						when: 'empty',
						props: { title: 'emptyTitle', text: 'emptyHint' }
					},
					{
						role: 'ItemCard',
						each: { from: 'items', key: 'id' },
						props: { title: 'title', onOpen: 'open', quiet: 'description' },
						slots: {
							head: [
								{ role: 'StatusLabel', props: { label: 'category' } },
								{ role: 'StatusLabel', props: { label: 'status', tone: 'tone' } }
							],
							labels: progress
								? [
										{
											role: 'Meter',
											when: 'measured',
											props: { value: 'progress', label: 'title', display: 'percent' }
										}
									]
								: []
						}
					}
				]
			}
		}
	];
	const panel: Intent[] = [
		{
			role: 'Modal',
			props: { title: 'title', isOpen: 'visible', variant: 'variant', onClose: 'close' },
			slots: {
				children: [
					{ role: 'EmptyMessage', props: { text: 'description' } },
					{ role: 'StatusLabel', props: { label: 'status', tone: 'tone' } }
				]
			}
		}
	];
	const css = builtin
		? ''
		: `
 #sample .hs-shell .hs-content{display:grid;align-content:start;gap:${config.gap}px;
 grid-template-columns:${config.pattern === 'grid' ? 'repeat(auto-fit,minmax(min(100%,' + config.minCardWidth + 'px),1fr))' : 'minmax(0,1fr)'}}
 #sample .hs-content>:not(.item-card){grid-column:1/-1}
 #sample .item-card .item-card-row:last-child{margin-top:auto}
 #sample .item-card .item-card-quiet{font-size:14px;line-height:1.55;color:var(--ink2)}
 #sample .item-card:has(.item-card-title:hover){border-color:var(--gold)}
 #sample .meter{gap:0 10px}
 #sample .head{flex-wrap:wrap;gap:10px}
 #sample .head h1{display:block;overflow-wrap:anywhere}
 #sample .hs-page-head .hs-phone-title,#sample .hs-page-head .hs-page-title{display:none}
 #sample .hs-shell .head .sub{margin-top:4px}
 @media(max-width:640px){#sample .head h1{font-size:22px}}
 `;
	function save() {
		registry.save();
		writeFileSync(
			out + '/layout.json',
			JSON.stringify({ layout: config, path, created, references: sources }, null, 2)
		);
	}
	return { out, builtin, views, panel, css, save, data: { name, title, ...data } };
}

// Reference pages contribute structure. Records are always supplied by the new page's scoped mock store.
export const layoutEntry = `
import {writable} from 'svelte/store';
import {resource} from 'resource-store';
import Fixture from './Fixture.svelte';
function present(data){
 const model=writable(null),panel=writable(null);
 const store=resource({dataset:data.name,version:1,open:()=>null,validate:value=>value,authorize:scope=>scope.source==='design'});
 let filtered=false,visible=data.items;
 const close=()=>panel.set(null);
 function show(title,description,status,tone){
  panel.set({title,description,status,tone,close,visible:true,variant:'section'});
 }
 function navigate(){show(data.title,'This standalone preview contains one page.','Mock data','info')}
 function update(loading=false){
  const items=visible.filter(r=>!filtered||r.progress!==100).map(r=>{
   const tone=r.progress===100?'ok':r.status.toLowerCase().includes('wait')?'warn':'info';
   return {...r,tone,measured:r.progress!=null,percent:r.progress+'%',open:()=>show(r.title,r.description,r.status,tone)};
  });
  model.set({page:data.name,scope:'work',alerts:{needsYou:0,vaultPending:0,remindersDue:0,overloaded:0},mock:true,
    title:data.title,summary:data.summary,items:loading?[]:items,empty:!loading&&!items.length,loading,
    emptyTitle:'No items to show',emptyHint:'Clear the filter or add mock records.',
    filter:filtered?'Show all':'Hide completed',tone:filtered?'ok':'accent',
    toggle:()=>{filtered=!filtered;update()},navigate,account:{name:'Jordan Doe',open:navigate,meter:{now:0,quota:[]}}});
 }
 store.seed({owner:'designer',source:'design',workspace:data.name},data.items);
 store.subscribe(s=>{visible=s.data??[];update(s.status==='loading')});
 function start(){
  if(location.hash==='#loading')update(true);
  if(location.hash==='#empty'){visible=[];update()}
  document.body.dataset.ready='default';
 }
 return {model,panel,start};
}`;
