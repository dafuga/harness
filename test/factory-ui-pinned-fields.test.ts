import { assertUiTargetFields as guard } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetFields';
import { expect, test } from 'vitest';

const path = 'src/Panel.svelte';
const field = (name: string, type: string, optional = false) => ({ name, type, optional });
const tile = {
	name: 'Entry',
	fields: [
		field('id', 'string'),
		field('label', 'string'),
		field('work', 'number'),
		field('personal', 'number'),
		field('detail', '{ text: string }', true)
	]
};
const api = {
	path,
	componentName: 'Panel',
	blob: 'a'.repeat(40),
	props: [field('scope', 'Scope'), field('tiles', 'Entry[]'), field('footer', 'Snippet', true)],
	typeImports: [
		{ name: 'Entry', imported: 'Tile', from: '$reports/tiles.types' },
		{ name: 'Scope', from: './types' },
		{ name: 'Snippet', from: 'svelte' }
	],
	typeShapes: [tile, { name: 'Scope', values: ['work', 'personal', 'both'] }]
};
const script = `<script lang="ts">import type {Tile as Entry} from '$reports/tiles.types';import type {Snippet} from 'svelte';
let {scope='work',tiles=[],footer}:{scope:Scope;tiles:Entry[];footer?:Snippet}=$props();</script>`;
const code = (content: string) => JSON.stringify({ files: [{ path, content }] });
function check(body: string, head = script) {
	guard([api], code(head + body));
}
function each(expr: string) {
	return '{#each tiles as tile (tile.id)}{' + expr + '}{/each}';
}
function refusal(fn: () => void) {
	try {
		fn();
	} catch (error) {
		expect(error).toMatchObject({ code: 'PART_REVIEW_FAILED' });
		return (error as Error).message;
	}
	throw Error('accepted invalid field access');
}
test('reports the keyed Home failure and deduplicated safe field names only', () => {
	const message = refusal(() =>
		check(
			'{#each tiles as tile (tile.title)}<a href={tile.href}>{tile.title} {tile.count} SECRET_MARKER</a>{/each}'
		)
	);
	expect(message).toContain('tile.title');
	expect(message).toContain('tile.href');
	expect(message).toContain('tile.count');
	expect(message.match(/tile\.title/g)).toHaveLength(1);
	expect(message).not.toMatch(/SECRET_MARKER|<a|\$reports|\.svelte/);
});
test.each([
	each('tile.label'),
	each("tile['work']"),
	each('tile?.detail?.text'),
	each("tile[scope==='both'?'work':scope]"),
	'{#each tiles as tile (tile.id)}{#if scope === "both"}{tile.work+tile.personal}{:else}{tile[scope]}{/if}{/each}',
	'{#each tiles as {id:key,label} (key)}{label}{/each}',
	'{#each tiles as tile}{@const alias=tile}{alias.label}{/each}',
	'{#if tiles.length}{tiles[0].id}{/if}{#if footer}{@render footer()}{/if}',
	'{tiles.map(t=>t.label).join(", ")}',
	'{#each tiles as tile}{#each [1,2] as tile}{tile.toFixed()}{/each}{tile.id}{/each}'
])('accepts supported field scopes %#', (body) => expect(() => check(body)).not.toThrow());

test('follows renamed props, local aliases and literal keys', () => {
	const head = script
		.replace('tiles=[]', 'tiles:items=[]')
		.replace('</script>', "const key='label';const copy=items;</script>");
	expect(() => check('{#each copy as row (row.id)}{row[key]}{/each}', head)).not.toThrow();
	expect(refusal(() => check('{#each copy as row (row.title)}{row[key]}{/each}', head))).toContain(
		'row.title'
	);
});
test.each([
	each('tile.title'),
	each('tile?.title'),
	each("tile['title']"),
	each('tile[scope]'),
	each('tile[unknownKey]'),
	each('tile?.detail?.missing'),
	'{#each tiles as {title}}{title}{/each}',
	'{#each tiles as tile}{@const a=tile}{a.bad}{/each}',
	'{tiles[0].bad}',
	'{tiles.map(item=>item.bad)}',
	'{#each tiles as tile}<button class:foo={tile.bad}>go</button>{/each}',
	'{#each tiles as tile}{(tile as any).title}{/each}',
	'{#each tiles as tile}{lookup(tile)}{/each}',
	'{#await tiles then xs}{xs[0].title}{/await}',
	'{#each tiles as tile}{tile["private ! raw"]}{/each}',
	'{#each tiles as tile}{tile.constructor}{/each}',
	'{#each tiles as tile}{tile.detail.text}{/each}'
])('refuses invalid or unsupported access %#', (body) => {
	expect(refusal(() => check(body))).not.toContain('private ! raw');
});
test('rejects without running scripts or reading imports', () => {
	const head = script.replace('</script>', "globalThis.__fieldProbe='SECRET_MARKER';</script>");
	expect(refusal(() => check('', head))).not.toContain('SECRET_MARKER');
	expect(globalThis).not.toHaveProperty('__fieldProbe');
});
test('checks inline rows without named shapes and leaves new files alone', () => {
	const props = [field('rows', '{ title: string; due: string }[]')];
	const src =
		'<script lang="ts">let {rows=[]}=$props();</script>{#each rows as row (row.title)}{row.due}{/each}';
	expect(() => guard([{ path, props }], code(src))).not.toThrow();
	expect(
		refusal(() => guard([{ path, props }], code(src.replace('row.due', 'row.bad'))))
	).toContain('row.bad');
	expect(() => guard([], code('<h1>New</h1>'))).not.toThrow();
});
test('rejects ambiguous bindings and missing shapes without following imports', () => {
	for (const data of [
		[api, api],
		[{ ...api, typeShapes: [] }],
		[{ ...api, typeShapes: [tile, tile] }],
		[{ ...api, path: 'other' }]
	]) {
		refusal(() => guard(data, code(script + each('tile.title'))));
	}
	for (const input of [
		'{}',
		'not json',
		JSON.stringify({ files: [] }),
		JSON.stringify({
			files: [
				{ path, content: script },
				{ path, content: script }
			]
		})
	])
		refusal(() => guard([api], input));
});

test('supports inline type imports and field aliases after union narrowing', () => {
	const head = script.replace('import type {Tile as Entry}', 'import {type Tile as Entry}');
	const body =
		'{#each tiles as tile (tile.id)}{#if scope !== "both"}{@const amount=tile[scope]}{amount.toFixed(2)}{/if}{/each}';
	expect(() => check(body, head)).not.toThrow();
});
test('rejects attempts to introduce an undeclared field with an in check', () => {
	refusal(() => check('{#each tiles as tile}{#if "title" in tile}{tile.title}{/if}{/each}'));
});
test('resolves a literal computed diagnostic without inventing a field named key', () => {
	const head = script.replace('</script>', "const key='title';</script>");
	expect(refusal(() => check(each('tile[key]'), head))).toContain('tile.title');
});
test('script errors do not hide template field failures or expose source', () => {
	const head = script.replace(
		'</script>',
		'const first=tiles[0]; const bad=first.missing;</script>'
	);
	const message = refusal(() => check(each('tile.title'), head));
	expect(message).toContain('first.missing');
	expect(message).toContain('tile.title');
	expect(message).not.toContain('const first');
});
test('rejects untyped escape hatches and unsupported template scopes', () => {
	for (const expression of [
		'tile["constructor"]',
		'tile[scope as keyof Entry]',
		'tile[(()=>"title")()]'
	]) {
		refusal(() => check(each(expression)));
	}
	refusal(() => check('{#snippet renderTile(tile)}{tile.title}{/snippet}'));
});

test('uses standard typed members without turning invalid chains or keys into ambient any', () => {
	check(each('tile.label.charAt(0).toLocaleUpperCase() + tile.work.toPrecision(2)'));
	check(
		'{tiles.some(t => t.label.startsWith("x"))}{tiles.at(-1)?.label}{tiles.map(t=>t.id).indexOf("id")}'
	);
	for (const bad of [
		'tile.label.charAt(0).fake',
		'tile.work.charAt(0)',
		'tile.label.charAt("x")',
		'tile["prototype"]'
	])
		refusal(() => check(each(bad)));
	refusal(() => check('{tiles.at(0)?.missing}'));
});

test('accepts typed zero-arg and primitive callback props while still rejecting invalid fields', () => {
	const props = [
		field('pathname', 'string', true),
		field('workScope', '() => void', true),
		field('onSelect', '(id: string) => void', true)
	];
	const ok =
		'<script lang="ts">let {pathname="/",workScope,onSelect}:{pathname?:string;workScope?:()=>void;onSelect?:(id:string)=>void}=$props();</script><button onclick={workScope}>{pathname}</button>';
	expect(() => guard([{ path, props }], code(ok))).not.toThrow();
	expect(refusal(() => guard([{ path, props }], code(ok.replace('{pathname}', '{pathname.bad}'))))).toContain(
		'pathname.bad'
	);
});
