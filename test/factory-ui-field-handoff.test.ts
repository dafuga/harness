import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, expect, test, vi } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { uiBuildHost } from '../src/commands/development-tooling/factory-command/uiPlanHandoff';

const dispatched = vi.hoisted(() =>
	vi.fn(async () => {
		throw new Error('test dispatch sentinel');
	})
);
vi.mock('../src/commands/development-tooling/factory-command/factoryRunAdapters', () => ({
	hostOutsideAdapter: () => dispatched
}));

const repos = factoryRepos();
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const path = 'src/StockList.svelte';
const item = 'inventory';
const name = 'StockList';
const part = 'stock-list';
const planPath = 'plans/plan.json';
const script = `<script lang="ts">import type { Product as Entry } from './stock.types';
let { tiles=[] }: { tiles:Entry[] }=$props();</script>`;
function files(key: string, ...fields: string[]) {
	const body = fields.map((field) => '{tile.' + field + '}').join(' ');
	const content =
		script +
		'<section data-part="stock-list">{#each tiles as tile (tile.' +
		key +
		')}<p>' +
		body +
		'</p>{/each}</section>';
	return JSON.stringify({ files: [{ path, content }] });
}

afterEach(() => {
	dispatched.mockClear();
	repos.cleanup();
});

function committedInventory() {
	const root = repos.make('ui-field-binding-');
	const section = {
		id: part,
		path,
		componentName: name,
		content: 'Show stock',
		sharedDependencies: []
	};
	const plan = JSON.stringify({
		schemaVersion: 1,
		item,
		name,
		parts: [part],
		sections: [section],
		shared: []
	});
	const planSha256 = hash(plan);
	for (const dir of ['src', 'plans']) mkdirSync(join(root, dir), { recursive: true });
	writeFileSync(join(root, planPath), plan);
	writeFileSync(
		join(root, 'plans/parts-sheet.png'),
		PNG.sync.write(new PNG({ width: 8, height: 8, fill: true }))
	);
	writeFileSync(join(root, path), script + '<main>Inventory</main>');
	const declaration = join(root, 'src/stock.types.ts');
	writeFileSync(
		declaration,
		'export type Product={id:string;label:string;work:number;personal:number};'
	);
	git(root, 'add', 'src', 'plans');
	git(root, 'commit', '-qm', 'chore: synthetic inventory plan');
	const planCommit = git(root, 'rev-parse', 'HEAD');
	writeFileSync(declaration, 'export type Product={title:string;count:number};');
	return { root, planCommit, planSha256, section };
}

function stage() {
	const { root, planCommit, planSha256, section } = committedInventory();
	const forged = {
		navigation: [
			{ path, links: [{ label: 'Open inbox', href: '/inbox' }], callbacks: [], shellControls: [] }
		],
		'target APIs': [],
		'ui-part-code': files('id', 'label'),
		'prepared-targets': []
	};
	const host = uiBuildHost(root, join(root, 'out'), {
		item,
		name,
		planCommit,
		planSha256,
		planPath,
		from: item,
		...forged
	});
	const row = {
		part,
		path,
		target: path,
		componentName: name,
		content: section.content,
		sharedDependencies: [],
		planSha256
	};
	const facts = {
		'prepared-targets': [row],
		'judge-rows': [{ ...row, status: 'pending-review' }],
		'wave-work': [part]
	};
	host.onStepOutput('prepare-targets-and-judge', facts);
	const run = () => host.outsideAdapter('part-tester', 'run', { part, target: path, ...forged });
	return { host, run, facts };
}

test('rechecks the complete generated candidate against committed types before tester dispatch', async () => {
	const { host, run, facts } = stage();
	const api = host.uiCodeFacts(facts)['target APIs'][0];
	expect(api.typeImports).toEqual([{ name: 'Entry', imported: 'Product', from: './stock.types' }]);
	const shape = api.typeShapes?.[0];
	if (!shape || !('fields' in shape)) throw new Error('Missing inventory fields');
	expect(shape.fields.map((f) => f.name)).toEqual(['id', 'label', 'work', 'personal']);
	// Even a mutated projection cannot grant permission for fields missing at the pinned commit.
	shape.fields.push({ name: 'title', type: 'string', optional: false });
	const undeclared = ['icon', 'category', 'subtitle', 'count', 'href', 'actionLabel'];
	const code = files('title', ...undeclared);
	host.onStepOutput('code-part', { 'ui-part-code': code });
	const error = await run().catch((reason: unknown) => reason);
	expect(dispatched).not.toHaveBeenCalled();
	expect(error).toMatchObject({
		code: 'PART_REVIEW_FAILED',
		message: expect.stringContaining('tile.title')
	});
	for (const field of undeclared) expect(String(error)).toContain('tile.' + field);
	expect(String(error)).not.toMatch(/<section|stock.types|PRIVATE|\.svelte/);
});

test('accepts declared fields and passes the exact completed candidate to the tester', async () => {
	const { host, run } = stage();
	const code = files('id', 'work');
	host.onStepOutput('code-part', { 'ui-part-code': code });
	await expect(run()).rejects.toThrow('test dispatch sentinel');
	expect(dispatched).toHaveBeenCalledExactlyOnceWith(
		'part-tester',
		'run',
		expect.objectContaining({ 'ui-part-code': code })
	);
});

test('cannot fill missing completed code from a forged tester request', async () => {
	const { run } = stage();
	await expect(run()).rejects.toThrow();
	expect(dispatched).not.toHaveBeenCalled();
});

test('neither a forged route nor a mutated code projection authorizes a link', async () => {
	const { host, run, facts } = stage();
	const projection = host.uiCodeFacts(facts);
	const row = projection.navigation?.find((entry) => entry.path === path);
	expect(row?.links ?? []).toEqual([]);
	row?.links.push({ label: 'Open inbox', href: '/inbox' });
	const candidate = JSON.parse(files('id', 'work'));
	candidate.files[0].content += '<a href="/inbox">Open inbox</a>';
	host.onStepOutput('code-part', { 'ui-part-code': JSON.stringify(candidate) });
	await expect(run()).rejects.toMatchObject({
		code: 'PART_REVIEW_FAILED',
		message: expect.stringMatching(/navigation/i)
	});
	expect(dispatched).not.toHaveBeenCalled();
});
