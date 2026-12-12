import { expect, test } from 'vitest';
import { assertUiTargetFields } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetFields';

const path = 'src/Overview.svelte';
const field = (name: string, type: string) => ({ name, type, optional: false });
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
