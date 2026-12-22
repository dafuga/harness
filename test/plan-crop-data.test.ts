import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { readPartSources } from '../src/commands/development-tooling/factory-command/UIPlanFactory/partProps';
import {
	readDrawn,
	shownContent
} from '../src/commands/development-tooling/factory-command/UIPlanFactory/shownContent';

let root: string;
let browser: Browser;
const at = (name: string) => join(root, 'packages/reports/src', name);
beforeAll(async () => {
	root = mkdtempSync(join(tmpdir(), 'crop-data-'));
	mkdirSync(at('lib'), { recursive: true });
	browser = await chromium.launch({ headless: true });
});
afterAll(async () => {
	await browser.close();
	rmSync(root, { recursive: true, force: true });
});

async function shown(body: string, fixedTexts: string[] = []) {
	const page = await browser.newPage();
	try {
		await page.setContent(`<main>${body}</main>`);
		const drawn = await readDrawn(page.locator('main'));
		expect(await page.locator('[data-unseen]').count()).toBe(0);
		return shownContent(drawn, fixedTexts);
	} finally {
		await page.close();
	}
}

test('reads what a person sees and leaves hidden text out', async () => {
	const result = await shown(`
		<h2>Check <b>the backup</b></h2>
		<p style="display:none">Hidden</p><p style="visibility:hidden">Unseen</p>
		<p style="opacity:0">Faded</p><p style="text-transform:uppercase">Due now</p>
		<input value="Atlas"><input type="password" value="demo"><input type="checkbox">
		<select><option>First</option><option selected>Second</option></select>`);
	expect(result.texts).toEqual(['Check', 'the backup', 'Due now', 'Atlas', 'Second']);
});

test('names pictures and icons, and reads meters', async () => {
	const svg = (inner = '', attrs = '') => `<svg width="9" height="9" ${attrs}>${inner}</svg>`;
	const result = await shown(
		svg('<title>Close</title>') +
			svg('', 'aria-label="Search"') +
			svg('<text>x</text>') +
			'<img alt="Front view" width="9" height="9" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' +
			'<progress value="46" max="100"></progress><div aria-valuenow="0.5">Half</div>'
	);
	expect(result.icons).toEqual(['Close', 'Search', 'icon']);
	expect(result.pictures).toEqual(['Front view']);
	expect(result.values).toEqual([46, 0.5]);
	expect(result.texts).toEqual(['Half']);
});

test('counts rows with data, not fixed labels, bare icons or words in a line', async () => {
	const result = await shown(
		'<ul><li>One</li><li>Two</li><li>Three</li></ul>' +
			'<div><button>Save</button><button>Stop</button></div>' +
			'<div><button><svg width="9" height="9"/></button><button><svg width="9" height="9"/></button></div>' +
			'<p><span>Due</span><span>now</span></p>',
		['Save', 'Stop']
	);
	expect(result.counts).toEqual([{ name: 'rows', count: 3 }]);
});

test('knows a switched-on control by its label or its first text', async () => {
	const result = await shown(`
		<button aria-pressed="true" aria-label="All">A</button><button aria-pressed="false">B</button>
		<div role="option" aria-selected="true"><b>First row</b><i>More</i></div>
		<label><input type="checkbox" checked>Quiet hours</label><a aria-current="page">Home</a>`);
	expect(result.states).toEqual([
		{ name: 'pressed', on: 'All' },
		{ name: 'selected', on: 'First row' },
		{ name: 'checked', on: 'Quiet hours' },
		{ name: 'current', on: 'Home' }
	]);
});

const part = (source: string) => {
	const file = at('Demo.svelte');
	writeFileSync(file, source);
	return readPartSources(root, [{ part: 'Demo', file }])[0];
};
const demo = (extra = '', markup = '<b>Total</b>') => `<script lang="ts">
	import type { Row } from '$reports/lib/demo.types';
	import Child from '$reports/Child.svelte';
	let { rows, tone = 'ok', value, when, open }: {
		rows: Row[]; tone?: 'ok' | 'warn'; value: string | boolean; when?: Date;
		names?: string[]; open: () => void; ${extra}
	} = $props();
</script>${markup}<Child /><p class="wide">{tone === 'ok' ? 'Fine' : 'Check'}</p>`;

test('reads the props and fixed texts of a component from its source', () => {
	writeFileSync(at('lib/demo.types.ts'), 'export interface Row { id: string; count?: number }');
	writeFileSync(at('Child.svelte'), '<i title="Hint">Below</i>');
	const { props, fixedTexts } = part(demo());
	const id = { name: 'id', required: true, kind: 'text' };
	expect(props).toEqual([
		{
			...{ name: 'rows', required: true, kind: 'list' },
			fields: [id, { name: 'count', required: false, kind: 'number' }]
		},
		{ name: 'tone', required: false, kind: 'text', choices: ['ok', 'warn'] },
		{ name: 'value', required: true, kind: 'mixed' },
		{ name: 'names', required: false, kind: 'texts' },
		{ name: 'open', required: true, kind: 'action' }
	]);
	expect(fixedTexts).toEqual(expect.arrayContaining(['Below', 'Check', 'Fine', 'Hint', 'Total']));
	expect(fixedTexts).not.toContain('wide');
});

test('the hash follows props and fixed texts, not styles', () => {
	const first = part(demo()).sha256;
	expect(part(demo() + '<style>p { color: red }</style>').sha256).toBe(first);
	expect(part(demo('late?: boolean;')).sha256).not.toBe(first);
	expect(part(demo('', '<b>Sum</b>')).sha256).not.toBe(first);
	expect(readFileSync(at('Demo.svelte'), 'utf8')).toContain('Sum');
});
