import { afterAll, beforeAll, expect, test } from 'vitest';
import { decidingLane } from '../scripts/contract-tester/laneFaults';
import { checkPlainNodeRenderRow, type SsrHost } from '../scripts/contract-tester/nodeRenderCheck';
import type { LockedRow } from '../scripts/contract-tester/shadowTypes';
import { makeStandIn } from '../scripts/contract-tester/standInRuntime';
import {
	build,
	buildRefusals,
	FUNCTION_REFUSALS,
	moduleRefusals,
	returns,
	standIn
} from './contract-tester-stand-ins.cases';
import {
	STAND_IN_UNIT,
	standInSsrHost,
	textRow,
	writeStandInFixtures
} from './support/contractStandInFixtures';
import type { Refusal } from './support/contractStandInFixtures.types';

let fx: ReturnType<typeof writeStandInFixtures>;
let host: SsrHost;

beforeAll(() => {
	fx = writeStandInFixtures();
	host = standInSsrHost(fx.owned);
});

afterAll(async () => {
	await host?.close();
	fx?.cleanup();
});

const run = (row: LockedRow) => checkPlainNodeRenderRow(STAND_IN_UNIT, row, host);

async function expectRefusals(component: string, cases: Refusal[]): Promise<void> {
	for (const { ssr, verdict, reason } of cases) {
		const res = await run(textRow(fx.file(component), { p: 'never read' }, ssr));
		expect({ verdict: res?.verdict, reason: res?.reason }).toEqual({
			verdict,
			reason: expect.stringContaining(reason)
		});
	}
}

const TEXTS = { '.path': '/p/1', '.name': 'Demo', '.first': 'One', '.deep': 'deep label' };
const props = { workspace: { name: 'Demo', bridge: {} } };

test('functions: members the component calls come from row data, on the real server render', async () => {
	const functions = [
		returns('workspace.path', '/p/1'),
		returns('workspace.projects', [{ title: 'One' }]),
		returns('workspace.bridge.snapshot', {}, [returns('label', 'deep label')])
	];
	const caller = fx.file('Caller.svelte');
	expect(await run(textRow(caller, TEXTS, { props, functions }))).toMatchObject({
		verdict: 'proven',
		lane: 'node'
	});
	const wrong = textRow(caller, { ...TEXTS, '.path': '/p/2' }, { props, functions });
	expect((await run(wrong))?.verdict).toBe('refused');
	expect(await run(textRow(caller, TEXTS, { props }))).toMatchObject({
		verdict: 'refused',
		reason: expect.stringContaining('workspace.path')
	});
	const direct = { functions: [returns('format', 'direct')] };
	expect(
		(await run(textRow(fx.file('Direct.svelte'), { '.out': 'direct' }, direct)))?.verdict
	).toBe('proven');
	const pending = { props: { source: {} }, functions: [{ path: 'source.load', how: 'pending' }] };
	const waiting = textRow(fx.file('Await.svelte'), { '.state': 'loading' }, pending);
	expect((await run(waiting))?.verdict).toBe('proven');
}, 60_000);

test('functions: returns copies, resolves, rejects with an Error, and pending never settles', async () => {
	const value = { list: [1] };
	const give = makeStandIn({ path: 'x', how: 'returns', value }) as () => typeof value;
	give().list.push(2);
	expect(give()).toEqual({ list: [1] });
	expect(makeStandIn({ path: 'x', how: 'returns' })()).toBeUndefined();
	await expect(makeStandIn({ path: 'x', how: 'resolves', value: 7 })()).resolves.toBe(7);
	const failed = makeStandIn({ path: 'x', how: 'rejects', value: 'boom' })() as Promise<never>;
	await expect(failed).rejects.toThrow(new Error('boom'));
	const never = makeStandIn({ path: 'x', how: 'pending' })() as Promise<unknown>;
	const tick = new Promise((done) => setTimeout(() => done('still pending'), 50));
	expect(await Promise.race([never, tick])).toBe('still pending');
});

test('functions: a path that cannot be placed exactly is refused, naming the path', async () => {
	await expectRefusals('Caller.svelte', FUNCTION_REFUSALS);
});

const BUILT = { '.label': 'real seeded', '.seed': 'seeded', '.count': '1', '.title': 'T' };

test('builds: a prop is made by a real export, then functions override its members', async () => {
	const built = fx.file('Built.svelte');
	const store = fx.file('store.svelte.ts');
	const real = await run(textRow(built, BUILT, { builds: [build(store)] }));
	expect(real).toMatchObject({ verdict: 'proven' });
	const overridden = textRow(
		built,
		{ ...BUILT, '.label': 'stood in' },
		{ builds: [build(store)], functions: [returns('store.label', 'stood in')] }
	);
	expect((await run(overridden))?.verdict).toBe('proven');
	const plain = textRow(
		built,
		{ '.label': 'real real', '.seed': 'real', '.count': '1', '.title': 'untitled' },
		{ builds: [build(store, { args: [], assign: {} })] }
	);
	expect((await run(plain))?.verdict).toBe('proven');
}, 60_000);

test('builds: a wrong file, export, call or path is refused with the reason', async () => {
	await expectRefusals('Built.svelte', buildRefusals(fx.file));
}, 60_000);

const REAL = { '.label': 'real own', '.limit': '3' };
const REPLACED = { '.label': 'stand-in', '.limit': '9' };

test('modules: an import is replaced for one render only; the next row sees the real module', async () => {
	const uses = fx.file('Uses.svelte');
	const modules = [standIn(fx.file('store.svelte.ts'))];
	const replaced = () => run(textRow(uses, REPLACED, { modules }));
	const real = () => run(textRow(uses, REAL));
	expect(await replaced()).toMatchObject({ verdict: 'proven' });
	expect(await real()).toMatchObject({ verdict: 'proven' });
	expect(await replaced()).toMatchObject({ verdict: 'proven' });
	expect(await real()).toMatchObject({ verdict: 'proven' });
	// The stand-in is what was rendered: the real module's texts are refused while it is in place.
	expect((await run(textRow(uses, REAL, { modules })))?.verdict).toBe('refused');
	expect((await run(textRow(uses, REPLACED)))?.verdict).toBe('refused');
}, 90_000);

test('modules: a row may not replace the code it checks, and every export is listed once', async () => {
	await expectRefusals('Uses.svelte', moduleRefusals(fx.file));
	expect((await run(textRow(fx.file('Uses.svelte'), REAL)))?.verdict).toBe('proven');
}, 90_000);

test('routing: a node row without ssr that carries browser data is decided in the browser', () => {
	const { ssr, ...plain } = textRow('x.svelte', {});
	const fixture = { file: 'x.svelte' };
	const browser = { pkgDir: 'p', componentFile: 'x.svelte', checks: [] };
	expect(decidingLane({ ...plain, fixture })).toBe('browser');
	expect(decidingLane({ ...plain, browser })).toBe('browser');
	expect(decidingLane({ ...plain, fixture, ssr })).toBe('node');
	expect(decidingLane({ ...plain, fixture: null })).toBe('node');
	expect(decidingLane(plain)).toBe('node');
	expect(decidingLane({ ...plain, evidence: { lane: 'browser' } })).toBe('browser');
});
