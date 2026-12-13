import { expect, test } from 'vitest';
import { assertUiTargetFields } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetFields';

const path = 'src/Overview.svelte';
const field = (name: string, type: string, optional = false) => ({ name, type, optional });
const api = {
	path,
	props: [
		field('scope', 'Scope'),
		field('tiles', 'Tile[]'),
		{ ...field('footer', 'Snippet'), optional: true }
	],
	typeImports: [{ name: 'Tile', from: './items.types', imported: 'Item' }],
	typeShapes: [
		{ name: 'Scope', values: ['work', 'personal', 'both'] },
		{
			name: 'Tile',
			fields: [
				field('id', 'string'),
				field('label', 'string'),
				field('work', 'number'),
				field('personal', 'number')
			]
		}
	]
};
const helper = `
const cards=[{id:'one',title:'One'}];
function countFor(title: string) {
 const tile=tiles.find((item)=>item.label===title);
 if(!tile) return 0;
 if(scope==='work') return tile.work;
 if(scope==='personal') return tile.personal;
 return tile.work+tile.personal;
}`;
const markup = '{#each cards as card (card.id)}{countFor(card.title)}{/each}';
function check(script: string, body = '', facts = api) {
	const content = `<script lang="ts">
 import type {Item as Tile} from './items.types';
 let {scope='work',tiles:items=[],footer}:{scope:Scope;tiles:Tile[];footer?:Snippet}=$props();
 const tiles=items;
 ${script}
 </script>${body}`;
	assertUiTargetFields([facts], JSON.stringify({ files: [{ path, content }] }));
}
function failure(fn: () => void) {
	try {
		fn();
	} catch (e) {
		expect(e).toMatchObject({ code: 'PART_REVIEW_FAILED' });
		return (e as Error).message;
	}
	throw Error('unchecked helper');
}
test('allows a pure count helper over pinned tiles and the separate local card title', () => {
	expect(() => check(helper, markup)).not.toThrow();
});
test.each([
	['function pick(name:string){return tiles.find(t=>t.label===name)}', '{pick("One")?.work}'],
	[
		'function total(tile:Tile):number {return scope==="both"?tile.work+tile.personal:tile[scope]}',
		'{#each tiles as item}{total(item)}{/each}'
	],
	['function label(tile?:Tile){const key="label";return tile?.[key]??""}', '{label(tiles[0])}'],
	[
		'function label({label}:Tile){return label.toUpperCase()}',
		'{#each items as item}{label(item)}{/each}'
	],
	[
		'function title(tile:Tile){return tile.label} function first(){return title(tiles[0])}',
		'{first()}'
	],
	['const count=(tile:Tile)=>tile.work+tile.personal', '{#each items as tile}{count(tile)}{/each}'],
	[
		'function first(title:string){const entry=items.find((t:Tile)=>t.label===title);return entry?.id}',
		'{first("One")}'
	]
])('preserves pure helper inference %#', (script, body) =>
	expect(() => check(script, body)).not.toThrow()
);
test.each([
	[helper.replace('item.label', 'item.title'), 'item.title'],
	[helper.replace('tile.personal', 'tile.total'), 'tile.total'],
	['function read(tile:Tile){const alias=tile;return alias?.title}', 'alias.title'],
	['function read(tile:Tile){const key="count";return tile[key]}', 'tile.count'],
	['function read(tile:Tile){return tile[scope]}', 'tile.both'],
	['function read(){return tiles.map(row=>row.missing)}', 'row.missing'],
	['const read=(tile:Tile)=>tile.typo', 'tile.typo']
])('names invalid fields inside helpers without exposing source %#', (script, field) => {
	const message = failure(() => check(script + '\n// SECRET_MARKER'));
	expect(message).toContain(field);
	expect(message).not.toMatch(/SECRET_MARKER|function|items\.types/);
});
test('checks accesses at call sites and never trusts a candidate type declaration', () => {
	const pick = 'function pick(){return tiles.find(t=>t.id==="one")}';
	expect(failure(() => check(pick, '{pick()?.href}'))).toContain('href');
	const fake = 'type Tile={title:string}; function read(tile:Tile){return tile.title}';
	expect(failure(() => check(fake))).toContain('tile.title');
});
test.each([
	'function read(tile:any){return tile.title}',
	'function read(tile:Missing){return tile.title}',
	'function read(tile:{title:string}){return tile.title}',
	'function read(tile:Tile){return (tile as any).title}',
	'function read(tile:Tile){return tile[(scope as keyof Tile)]}',
	'function read(key:string){return tiles[0][key]}',
	'function read(){const t=tiles.find(t=>t.id==="one");return t.work}',
	'function edit(tile:Tile){tile.work++;return tile.work}',
	'function edit(){return tiles[0].personal=5}',
	'function edit(){return tiles.find(t=>++t.work>0)}',
	'function call(){return footer?.()}',
	'function recur():number{return recur()}',
	'function a():number{return b()} function b():number{return a()}',
	'function endless(){while(true){}return 1}',
	'async function external(){return 1}',
	'function read(){return import("./items.types")}',
	'function read(){return globalThis.__fieldProbe="SECRET_MARKER"}',
	'function read(){throw new Error("SECRET_MARKER")}'
])('fails closed on unverified types or unsupported behavior %#', (script) => {
	expect(failure(() => check(script))).not.toContain('SECRET_MARKER');
	expect(globalThis).not.toHaveProperty('__fieldProbe');
});
test('refuses the same helper when the pinned shape is missing', () => {
	failure(() => check(helper, markup, { ...api, typeShapes: api.typeShapes.slice(0, 1) }));
});

const pagePath = 'packages/hub/src/built/pages/HubRemindersPage.svelte';
const rem = {
	path: pagePath,
	blob: 'a207bb9c2863441dbcf0f7d7af84929faed0e49c',
	componentName: 'HubRemindersPage',
	props: [
		field('onNewReminder', '(event: MouseEvent) => void', true),
		field('rows', 'HubRemindersRow[]')
	],
	typeShapes: [
		{ name: 'HubRemindersChip', fields: [field('leading', "'monitor' | 'dot'")] },
		{
			name: 'HubRemindersRow',
			fields: [field('onDone', '(event: MouseEvent) => void', true), field('title', 'string')]
		}
	]
};
test('recognizes reviewed Reminders handlers and local literal scope updates only', () => {
	const content = `<script lang="ts">
 let {onNewReminder,rows}=$props();
 let activeScope=$state<"work"|"personal">("work");
 const items=$derived<HubRemindersRow[]>(rows);
 </script>
 <button onclick={()=>{activeScope="personal";}}>{activeScope}</button>
 <button onclick={onNewReminder}>New</button>
 {#each items as row}<button onclick={row.onDone}>{row.title}</button>{/each}`;
	const run = (text: string, api = rem) =>
		assertUiTargetFields([api], JSON.stringify({ files: [{ path: pagePath, content: text }] }));
	expect(() => run(content)).not.toThrow();
	expect(() =>
		run(content.replace('{activeScope="personal";}', '(activeScope="personal")'))
	).not.toThrow();
	expect(() => run(content, { ...rem, blob: '0'.repeat(40) })).toThrow();
	for (const bad of [
		content.replace('row.title', 'row.missing'),
		content.replace('activeScope="personal"', 'rows[0].title="bad"'),
		content.replace('activeScope="personal"', 'activeScope="invalid"')
	])
		expect(() => run(bad)).toThrow();
});

test('checks Boolean coercion inside a pinned Reminders-style filter', () => {
	expect(() =>
		check('const visible=$derived(tiles.filter(row=>Boolean(row.label)))')
	).not.toThrow();
	expect(() =>
		check('const visible=$derived(tiles.filter(row=>Boolean(row.unknownLabel)))')
	).toThrow();
	expect(() =>
		check('const visible=$derived(tiles.filter(row=>Boolean(fetch(row.label))))')
	).toThrow();
});

test('checks typed snippet bodies and render arguments against pinned fields', () => {
	const snippet =
		'{#snippet row(tile: Tile, key: "work"|"personal")}{tile.label}{tile[key]}{/snippet}';
	const render = '{@render row(tiles[0], "work")}';
	expect(() => check('', render + snippet)).not.toThrow();
	expect(failure(() => check('', snippet.replace('tile.label', 'tile.bogus') + render))).toContain(
		'bogus'
	);
	for (const body of [
		snippet + render.replace('tiles[0]', 'scope'),
		snippet.replace('Tile', 'any'),
		snippet.replace('Tile', '{label:string; work:number; personal:number}'),
		'{__snippet(()=>0)}'
	])
		expect(() => check('', body)).toThrow();
});
test('supports a local state literal union declared on the variable', () => {
	const state = 'let selected:"work"|"personal"=$state("work");';
	const event = '<button onclick={()=>{selected="personal"}}>Select</button>';
	expect(() => check(state, event)).not.toThrow();
	expect(() => check(state, event.replace('personal', 'wrong'))).toThrow();
});
test('allows only direct literal event calls to a local state setter', () => {
	const setter =
		'let selected=$state<"work"|"personal">("work"); function pick(value:"work"|"personal"){selected=value;}';
	const event = '<button onclick={()=>pick("personal")}>Select</button>';
	expect(() => check(setter, event)).not.toThrow();
	for (const script of [
		setter + 'const x=pick;',
		setter.replace('selected=value', 'tiles[0].label=value'),
		setter.replace('selected=value', 'selected=value;selected=value')
	])
		expect(() => check(script, event)).toThrow();
	expect(() => check(setter, event + '{pick("work")}')).toThrow();
});
