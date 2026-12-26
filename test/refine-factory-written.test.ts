import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
	refusedCode,
	stylesOnly
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/writtenParts';

const before = `<script lang="ts">
	import EmptyMessage from './EmptyMessage.svelte';
	let { title, open, items, ready = true }: { title: string; open?: () => void; items: string[]; ready?: boolean } = $props();
	const count = $derived(items.length);
</script>

<hx-section class="group" aria-label={title}>
	<hx-h2>{title} {count}</hx-h2>
	{#if ready}<hx-button type="button" onclick={open}>Open</hx-button>{/if}
</hx-section>
`;
const props = 'ready = true }: { title';
const change = (...edits: [string, string][]) =>
	edits.reduce((text, [from, to]) => {
		expect(text).toContain(from);
		return text.replace(from, () => to);
	}, before);
const refused = (after: string, more = {}) =>
	refusedCode({ part: 'ListGroup', before, after, ...more });
const drawn = (markup: string) =>
	refused(
		change(
			[props, 'ready = true, loading = false }: { loading?: boolean; title'],
			['	<hx-h2>', markup + '\n	<hx-h2>']
		)
	);

test('a state drawn from props, with a callback the part has, is accepted', () => {
	const wrapped = change(
		[props, 'ready = true, loading = false, error }: { loading?: boolean; error?: string; title'],
		[
			'	<hx-h2>',
			'	{#if loading}<hx-p class="wait" role="status">Loading…</hx-p>{:else if error}<EmptyMessage text={error} /><hx-button type="button" onclick={open}>Try again</hx-button><hx-button type="button" onclick={() => open()}>Again</hx-button>{:else}{#each items.slice(0, 6) as item, at}<hx-div class="block">{item} {at}</hx-div>{/each}\n	<hx-h2>'
		],
		['{/if}\n</hx-section>', '{/if}{/if}\n</hx-section>']
	);
	expect(refused(wrapped)).toEqual([]);
	expect(refused(before)).toEqual([]);
});

describe('a file that drops or moves what was there is refused', () => {
	test.each([
		['a handler', [' onclick={open}', '']],
		['a changed handler', ['onclick={open}', 'onclick={() => {}}']],
		[
			'a condition',
			[
				'{#if ready}<hx-button type="button" onclick={open}>Open</hx-button>{/if}',
				'<hx-button type="button" onclick={open}>Open</hx-button>'
			]
		],
		['a label', [' aria-label={title}', '']],
		['a prop', [', items,', ', ']],
		['a script line', ['	const count = $derived(items.length);\n', '']],
		[
			'code hidden in a comment',
			[
				'{#if ready}<hx-button type="button" onclick={open}>Open</hx-button>{/if}',
				'<!-- {#if ready}<hx-button type="button" onclick={open}>Open</hx-button>{/if} -->'
			]
		],
		[
			'a button moved out of its condition',
			[
				'{#if ready}<hx-button type="button" onclick={open}>Open</hx-button>{/if}',
				'{#if ready}{title}{/if}<hx-button type="button" onclick={open}>Open</hx-button>'
			]
		]
	] as [string, [string, string]][])('%s', (_name, edit) => {
		expect(refused(change(edit)).join()).toContain('Existing code is gone or changed');
	});
	test('only a line of a listed difference may change', () => {
		const label = change(['>Open<', '>Open all<']);
		expect(refused(label)).not.toEqual([]);
		expect(refused(label, { mayChange: ['Open'] })).toEqual([]);
	});
});

test.each([
	['{#if loading}{fetch("/x")}{/if}', 'It calls fetch'],
	['{globalThis["fet" + "ch"]("/x")}', 'It calls something unknown'],
	['{title["constructor"]}', 'computed name'],
	['{title.constructor}', 'It reads constructor'],
	['{localStorage.length}', 'localStorage, which is no prop'],
	['{document.cookie}', 'document, which is no prop'],
	['{items.map((item) => window.name)}', 'window, which is no prop'],
	['{open()}', 'It calls open'],
	['{@html title}', 'raw HTML'],
	['<hx-a href="/x">x</hx-a>', 'It sets href'],
	['<hx-p>https://example.com</hx-p>', 'outside address'],
	['<hx-img alt="x" />', 'It draws a hx-img'],
	['<img alt="x" />', 'It draws a img'],
	['<hx-div style="background: red"></hx-div>', 'It sets style'],
	['<hx-div onmouseenter={open}></hx-div>', 'It listens to onmouseenter'],
	['<hx-button onclick={() => title}>x</hx-button>', 'something else than call'],
	['<hx-button onclick={count}>x</hx-button>', 'does not receive'],
	['<hx-div {...title}></hx-div>', 'unnamed props'],
	['<hx-div use:open></hx-div>', 'attaches code'],
	['{#if import.meta.env.TEST}<hx-p>x</hx-p>{/if}', 'always the same'],
	['{#if true}<hx-p>x</hx-p>{/if}', 'always the same'],
	['{#if loading && import.meta.env.TEST}<hx-p>x</hx-p>{/if}', 'where it runs'],
	['<svelte:element this={title} />', 'It adds svelte:element']
])('%s is refused', (markup, reason) => {
	expect(drawn(markup).join()).toContain(reason);
});

test('script that does more than read, and imports from elsewhere, are refused', () => {
	const add = (line: string) =>
		refused(change(['	const count', '	' + line + '\n	const count'])).join();
	expect(add("import { read } from 'node:fs';")).toContain('It imports node:fs');
	expect(add("import { save } from '$reports/lib/store';")).toContain(
		'It imports $reports/lib/store'
	);
	expect(add("import SecretForm from './SecretForm.svelte';")).toContain(
		'SecretForm may not be added'
	);
	expect(add('$effect(() => { open?.(); });')).toContain('more than read a value');
	expect(add('let seen = $state(0);')).toContain('more than read a value');
	expect(add('const seen = (title = "x");')).toContain('It sets a value');
	expect(add("import DetailPanel from './DetailPanel.svelte';")).toBe('');
	expect(add("import type { Row } from './listRow.types';")).toBe('');
	expect(refused('<script module>export const x = 1;</script>\n' + before)).not.toEqual([]);
	expect(refused(before + '<style>.a { background: url(/x.png) }</style>')).toEqual([
		'A style loads something'
	]);
	expect(refused(before + '<svelte:window onclick={open} />')).toContain('It adds svelte:window');
	expect(refused(before + '{#if')).toEqual(['The file is not a valid component']);
});

test('sample text of the page is not copied into the component', () => {
	const sampleTexts = ['Jordan · signed in on 4 devices'];
	const after = change(['	<hx-h2>', '	<hx-p>Jordan · signed in on 4 devices</hx-p>\n	<hx-h2>']);
	expect(refused(after, { sampleTexts }).join()).toContain('It holds sample text of the page');
});

test('approval, sign-in, secrets and buttons that send or remove get styles only', () => {
	expect(
		[
			'SecretForm',
			'NativeApproval',
			'EmailProofPanel',
			'VaultRequest',
			'SecureBrowser',
			'DraftCard'
		].every((part) => stylesOnly(part, before))
	).toBe(true);
	expect(stylesOnly('ListGroup', before)).toBe(false);
	expect(
		stylesOnly('Queue', before.replace('onclick={open}', 'onclick={() => approve(title)}'))
	).toBe(true);
	const passed = before.replace('</hx-section>', '<Other {onRemove} /></hx-section>');
	expect(stylesOnly('Queue', passed)).toBe(false);
	const script = before.replace('</script>', 'function go() { sendAll(); }</script>');
	expect(stylesOnly('Queue', script)).toBe(true);
	expect(refusedCode({ part: 'SecretForm', before, after: before + ' ' })).toHaveLength(1);
	const folder = 'packages/reports/src/components/projects-sessions/hub-home/';
	const real = (name: string) => stylesOnly(name, readFileSync(folder + name + '.svelte', 'utf8'));
	expect([real('SettingsPage'), real('ListRow'), real('ListGroup')]).toEqual([false, false, false]);
	expect(real('SettingsDevicesSection')).toBe(true);
});
