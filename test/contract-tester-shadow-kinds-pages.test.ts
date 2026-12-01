import { resolve } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
	checkPlainNodeRenderRow,
	createSsrHost,
	type SsrHost
} from '../scripts/contract-tester/nodeRenderCheck';
import type { NodeSsrCheck, NodeSsrSpec } from '../scripts/contract-tester/shadowTypes';
import { repoRoot } from './support/contractBrowserFixtures';
import {
	expectKindVerdicts,
	KIND_PKG,
	KIND_UNIT,
	load,
	observe,
	writeKindFixtures
} from './support/contractShadowKindRows';
import type { KindFixtures } from './support/contractShadowKindRows.types';

let fx: KindFixtures;
let host: SsrHost;

beforeAll(() => {
	fx = writeKindFixtures();
	const owned = fx.owned.map((file) => resolve(repoRoot, file));
	host = createSsrHost(repoRoot, (unitId) => (unitId === KIND_UNIT ? owned : undefined));
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

const text = (selector: string, equals: string): NodeSsrCheck => ({
	kind: 'text',
	selector,
	equals
});

/** Renders a fixture through the server render lane; the locked values are the checks' values. */
async function render(name: string, checks: NodeSsrCheck[], ssr: Partial<NodeSsrSpec>) {
	const values = checks.map((check) => check.equals);
	const spec = { pkgDir: KIND_PKG, componentFile: fx.file(name), checks, ...ssr };
	const row = { caseId: name, kind: 'state', arrange: '', call: '', assert: '' };
	const evidence = { lane: 'node' as const, values, throws: null };
	const result = await checkPlainNodeRenderRow(KIND_UNIT, { ...row, evidence, ssr: spec }, host);
	return { verdict: result?.verdict, reason: result?.reason ?? '' };
}

const items = [
	{ name: 'a', done: true },
	{ name: 'b', done: false }
];
const data = { title: 'Items', items };

test('page: a +page.svelte is rendered with the data of the row and read by selector', async () => {
	const count: NodeSsrCheck = { kind: 'count', selector: 'ul > li', equals: 2 };
	const listed = [text('h1', 'Items'), count, text('li.done', 'a')];
	expect(await render('+page.svelte', listed, { props: { data } })).toMatchObject({
		verdict: 'proven'
	});
	const wrong = [text('h1', 'Things'), count];
	expect((await render('+page.svelte', wrong, { props: { data } })).verdict).toBe('refused');
	const failed = { props: { data, form: { error: 'Bad name' } } };
	const alert = [text('p[role=alert]', 'Bad name')];
	expect((await render('+page.svelte', alert, failed)).verdict).toBe('proven');
	const noData = await render('+page.svelte', listed, { props: {} });
	expect(noData.verdict).toBe('refused');
	const nth = await render('+page.svelte', [text('li:nth-child(2)', 'b')], { props: { data } });
	expect(nth.verdict).toBe('not-expressible');
	const taken = { props: { data }, functions: [{ path: 'data', how: 'returns', value: 1 }] };
	expect(await render('+page.svelte', listed, taken)).toEqual({
		verdict: 'not-expressible',
		reason: expect.stringContaining('ssr.functions[0].path')
	});
	const other = await render('outside.svelte.ts', listed, { props: { data } });
	expect(other.verdict).toBe('contract-defect');
}, 120_000);

test('layout: a +layout.svelte gets children and a stand-in for the page state it imports', async () => {
	const at = (pathname: string, exports: object = { page: { url: { pathname } } }) => ({
		props: { data: { user: 'Ada' } },
		snippets: { children: '<p class="kid">inside</p>' },
		modules: [{ file: '$app/state', exports }]
	});
	const home: NodeSsrCheck = {
		kind: 'attr',
		selector: 'nav a',
		name: 'aria-current',
		equals: 'page'
	};
	const shown = [text('main > p.kid', 'inside'), text('.user', 'Ada')];
	expect(await render('+layout.svelte', [...shown, home], at('/'))).toMatchObject({
		verdict: 'proven'
	});
	expect((await render('+layout.svelte', [...shown, home], at('/items'))).verdict).toBe('refused');
	const away = [...shown, { ...home, equals: null }];
	expect((await render('+layout.svelte', away, at('/items'))).verdict).toBe('proven');
	expect(await render('+layout.svelte', shown, at('/', { updated: {} }))).toEqual({
		verdict: 'contract-defect',
		reason: expect.stringContaining('imports "page" from $app/state')
	});
	const twice = at('/');
	twice.modules.push(twice.modules[0]);
	expect(await render('+layout.svelte', shown, twice)).toEqual({
		verdict: 'not-expressible',
		reason: expect.stringContaining('$app/state is given twice')
	});
	const bare = { ...at('/'), modules: [] };
	expect((await render('+layout.svelte', shown, bare)).verdict).not.toBe('proven');
}, 120_000);

test('load: a load function gets params, a URL, fetch and parent; data or a thrown answer is judged', async () => {
	const file = fx.file('+page.ts');
	const seven = { $response: { json: { name: 'Seven' } } };
	const loaded = { item: { name: 'Seven' }, user: 'Ada', tab: 'open' };
	const gone = { 'error.status': 404, 'error.body.message': 'No item 7' };
	const moved = { 'error.status': 308, 'error.location': '/items/new' };
	const outside = {
		...load(file, '7', seven, { returns: loaded }),
		file: fx.file('outside.cli.ts')
	};
	await expectKindVerdicts(fx, [
		['returned-data', 'proven', load(file, '7', seven, { returns: loaded })],
		['wrong-data', 'refused', load(file, '7', seven, { returns: { ...loaded, tab: 'all' } })],
		['thrown-error', 'proven', load(file, '7', { $response: { status: 404 } }, observe(gone))],
		['thrown-redirect', 'proven', load(file, 'old', seven, observe(moved))],
		[
			'wrong-redirect',
			'refused',
			load(file, 'old', seven, observe({ ...moved, 'error.status': 307 }))
		],
		[
			'bad-response',
			'not-expressible',
			load(file, '7', { $response: { body: 'x' } }, { returns: loaded }),
			'$response'
		],
		[
			'response-expected',
			'contract-defect',
			load(file, '7', seven, { returns: seven }),
			'$response'
		],
		['not-owned', 'contract-defect', outside, 'the unit owns']
	]);
}, 120_000);
