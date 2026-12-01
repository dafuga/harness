import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { runBrowserLaneRow } from '../scripts/contract-tester/browserRowRoute';
import { fixtureToBrowserSpec } from '../scripts/contract-tester/pipelineFixture';
import { runShadowRouter } from '../scripts/contract-tester/shadowRouter';
import type { LockedRow } from '../scripts/contract-tester/shadowTypes';
import { standIn } from './contract-tester-stand-ins.cases';
import { fixtureHost, repoRoot } from './support/contractBrowserFixtures';
import { STAND_IN_UNIT, writeStandInFixtures } from './support/contractStandInFixtures';
import type { Data } from './support/contractStandInFixtures.types';

let fx: ReturnType<typeof writeStandInFixtures>;
let host: ReturnType<typeof fixtureHost>;

beforeAll(() => {
	fx = writeStandInFixtures();
	host = fixtureHost({ [STAND_IN_UNIT]: fx.owned });
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

const none = { role: null, name: null, selector: null, of: null };
const text = (selector: string, expect: string) => ({ ...none, read: 'text', selector, expect });
const label = (expect: string) => ({
	...none,
	read: 'attribute',
	selector: 'select',
	of: 'aria-label',
	expect
});
const calls = (of: string, expect: number) => ({ ...none, read: 'calls', of, expect });

/** A pipeline fixture row; the locked values are the checks' expected values, in order. */
function row(name: string, checks: Data[], patch: Data = {}, lane: 'node' | 'browser' = 'browser') {
	const fixture = {
		file: name.includes('/') ? name : fx.file(name),
		props: null,
		answers: [],
		bindings: [],
		children: null,
		path: null,
		actions: [],
		checks,
		...patch
	};
	const evidence = { lane, values: checks.map((check) => check.expect), throws: null };
	const locked: LockedRow = { caseId: 'c', kind: 'state', arrange: '', call: '', assert: '' };
	return { ...locked, evidence, fixture };
}

const run = (locked: LockedRow) => runBrowserLaneRow(host, STAND_IN_UNIT, locked);
const answer = (how: string, value: string | null = null) => ({
	props: '{"source":{}}',
	answers: [{ prop: 'source.load', how, value }]
});

test('answers: a dotted prop is answered inside its prop object; pending never settles', async () => {
	const state = (expected: string) => [text('.state', expected), calls('source.load', 1)];
	const loaded = row('Await.svelte', state('Loaded'), answer('resolves', '{"title":"Loaded"}'));
	expect(await run(loaded)).toMatchObject({ verdict: 'proven', lane: 'browser' });
	const failed = row('Await.svelte', state('boom'), answer('rejects', 'boom'));
	expect(await run(failed)).toMatchObject({ verdict: 'proven' });
	const waiting = row('Await.svelte', state('loading'), answer('pending'));
	expect(await run(waiting)).toMatchObject({ verdict: 'proven' });
	const never = row('Await.svelte', state('Loaded'), answer('pending'));
	expect((await run(never)).verdict).toBe('refused');
}, 60_000);

test('answers: a dotted prop follows the path rules, and other fixtures map as before', () => {
	const gap = (patch: Data) => {
		const mapped = fixtureToBrowserSpec(row('Await.svelte', [text('p', 'x')], patch).fixture);
		return mapped.ok ? 'mapped' : mapped.reason;
	};
	const load = { prop: 'source.load', how: 'pending', value: null };
	expect(gap({ answers: [load] })).toContain(
		'answers[0].prop: source.load parent source is missing'
	);
	expect(gap({ props: '{"source":1}', answers: [load] })).toContain('is not a plain object');
	expect(gap({ props: '{"source":{"load":null}}', answers: [load] })).toContain(
		'already holds a value'
	);
	expect(gap({ props: '{"source":{}}', answers: [load, load] })).toContain('answered twice');
	expect(gap({ ...answer('pending', '1') })).toContain('answers[0].value');
	const before = row('Await.svelte', [text('p', 'x')], {
		props: '{"a":1}',
		answers: [{ prop: 'onpick', how: 'records', value: null }]
	});
	expect(fixtureToBrowserSpec(before.fixture)).toEqual({
		ok: true,
		spec: {
			pkgDir: 'packages/reports',
			componentFile: fx.file('Await.svelte'),
			props: { a: 1 },
			...{ callbacks: ['onpick'], returns: {}, resolves: {}, rejects: {} },
			bindings: [],
			actions: [],
			checks: [{ kind: 'text', target: { selector: 'p' }, equals: 'x' }]
		}
	});
});

const REAL = [text('.label', 'real own'), text('.limit', '3')];
const REPLACED = [text('.label', 'stand-in'), text('.limit', '9')];

test('modules: an import is replaced for one mount only; the next row sees the real module', async () => {
	const modules = [standIn(fx.file('store.svelte.ts'))];
	const replaced = () => run(row('Uses.svelte', REPLACED, { modules }));
	const real = () => run(row('Uses.svelte', REAL));
	expect(await real()).toMatchObject({ verdict: 'proven' });
	expect(await replaced()).toMatchObject({ verdict: 'proven' });
	expect(await real()).toMatchObject({ verdict: 'proven' });
	expect(await replaced()).toMatchObject({ verdict: 'proven' });
	expect((await run(row('Uses.svelte', REAL, { modules }))).verdict).toBe('refused');
	expect((await run(row('Uses.svelte', REPLACED))).verdict).toBe('refused');
}, 120_000);

test('modules: a browser row follows the same refusal rules as a node render row', async () => {
	const store = fx.file('store.svelte.ts');
	const refused = async (reason: string, verdict: string, ...modules: unknown[]) => {
		const res = await run(row('Uses.svelte', REPLACED, { modules }));
		expect({ verdict: res.verdict, reason: res.reason }).toEqual({
			verdict,
			reason: expect.stringContaining(reason)
		});
	};
	const gap = 'not-expressible';
	const defect = 'contract-defect';
	await refused('fixture.modules[1].file', gap, standIn(store), standIn(store));
	await refused('fixture.modules[0]: has no exports', gap, { file: store });
	await refused('unsupported key(s) extra', gap, standIn(store, { extra: 1 }));
	await refused(
		'export createStore is named twice',
		gap,
		standIn(store, { exports: { createStore: 1 } })
	);
	await refused('does not exist', defect, standIn('packages/reports/src/store.svelte'));
	await refused('is the component under test', defect, standIn(fx.file('Uses.svelte')));
	await refused(`is owned by unit ${STAND_IN_UNIT}`, defect, standIn(fx.file('Built.svelte')));
	await refused('imports "LIMIT"', defect, standIn(store, { exports: {} }));
}, 120_000);

const SELECT = 'packages/reports/src/components/shared-primitives/Select.svelte';

test('routing: the shadow router sends a node row with a fixture and no ssr to the browser', async () => {
	const fixtureRow = (lane: 'node' | 'browser', patch: Data = {}) => ({
		...row(SELECT, [label('Pick')], { props: '{"label":"Pick"}', children: '' }, lane),
		...patch
	});
	const ssr = {
		pkgDir: 'packages/reports',
		componentFile: SELECT,
		props: { label: 'Pick' },
		snippets: { children: '' },
		checks: [{ kind: 'attr', selector: 'select', name: 'aria-label', equals: 'Pick' }]
	};
	const exampleTests = [
		fixtureRow('node', { caseId: 'node-fixture' }),
		fixtureRow('node', { caseId: 'node-ssr', ssr }),
		fixtureRow('node', { caseId: 'node-nothing', fixture: null }),
		fixtureRow('browser', { caseId: 'browser-fixture' })
	];
	const dir = mkdtempSync(join(tmpdir(), 'cej0t1-routing-'));
	try {
		const doc = {
			module: 'reports.component.select',
			instructions: JSON.stringify({ exampleTests })
		};
		writeFileSync(join(dir, 'select.json'), JSON.stringify(doc));
		const [summary] = await runShadowRouter(repoRoot, dir);
		const seen = summary.rows.map(({ caseId, lane, decidedBy, verdict }) => ({
			...{ caseId, lane, verdict },
			...(decidedBy ? { decidedBy } : {})
		}));
		expect(seen).toEqual([
			{ caseId: 'node-fixture', lane: 'node', decidedBy: 'browser', verdict: 'proven' },
			{ caseId: 'node-ssr', lane: 'node', verdict: 'proven' },
			{ caseId: 'node-nothing', lane: 'node', verdict: 'not-expressible' },
			{ caseId: 'browser-fixture', lane: 'browser', verdict: 'proven' }
		]);
		expect(summary.rows[0].reason).toContain('in Chromium');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}, 120_000);
