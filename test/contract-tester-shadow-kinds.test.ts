import { afterAll, beforeAll, expect, test } from 'vitest';
import { decideCallRow } from '../scripts/contract-tester/callRow';
import { repoRoot } from './support/contractBrowserFixtures';
import {
	counter,
	invokeRow,
	KIND_PKG,
	KIND_UNIT,
	observe,
	writeKindFixtures
} from './support/contractShadowKindRows';
import type { KindCase, KindFixtures } from './support/contractShadowKindRows.types';

let fx: KindFixtures;

beforeAll(() => {
	fx = writeKindFixtures();
});

afterAll(() => fx?.cleanup());

async function expectVerdicts(cases: KindCase[]): Promise<void> {
	for (const [name, verdict, invoke, reason] of cases) {
		const result = await decideCallRow(repoRoot, KIND_UNIT, invokeRow(name, invoke), fx.lookup);
		expect(`${name}: ${result?.verdict}`, result?.reason).toBe(`${name}: ${verdict}`);
		if (reason) expect(result?.reason).toContain(reason);
	}
}

const add = (by?: number) => ({ method: 'add', ...(by === undefined ? {} : { args: [by] }) });
const tooFar = { throws: { class: 'RangeError', message: 'too far' } };

test('store: a rune module is created, its methods run in order and its state is read after', async () => {
	const store = fx.file('counter.svelte.ts');
	const then = [add(2), add()];
	const state = { 'result.count': 4, 'result.doubled': 8, 'steps.0': 3 };
	const log = { 'result.log': ['add 2', 'add 1'] };
	const fakes = { read: { always: { resolves: 9 }, expectCalls: [[]] } };
	const load = { method: 'load', args: [{ $fake: 'read' }], await: true };
	const nine = { 'result.count': 9 };
	const shared = { pkgDir: KIND_PKG, file: store, export: 'shared', asValue: true };
	const bumps = { then: [{ method: 'bump' }, { method: 'bump' }] };
	await expectVerdicts([
		['state-after-steps', 'proven', counter(store, then, { ...state, ...log })],
		['wrong-state', 'refused', counter(store, then, { ...state, 'result.count': 5 })],
		['awaited-step', 'proven', counter(store, [load], nine, { fakes })],
		[
			'member-set',
			'proven',
			counter(store, [{ set: 'label', value: 'b' }], { 'result.label': 'b' })
		],
		['step-throws', 'proven', counter(store, [add(), { method: 'fail' }], {}, { expect: tooFar })],
		['module-store', 'proven', { ...shared, ...bumps, expect: observe({ 'result.total': 2 }) }]
	]);
	const unawaited = [{ ...load, await: false }];
	const setGetter = [{ set: 'count', value: 7 }];
	await expectVerdicts([
		['step-not-awaited', 'refused', counter(store, unawaited, nine, { fakes }), 'invoke.then[0]'],
		['getter-not-set', 'refused', counter(store, setGetter, nine), 'result.count cannot be set'],
		['no-such-method', 'refused', counter(store, [{ method: 'reset' }], nine), 'result.reset'],
		['endless-step', 'timeout', counter(store, [{ method: 'spin' }], nine, { timeoutMs: 1500 })]
	]);
}, 120_000);

test('store: data that cannot be applied is a gap, and a wrong file or step a defect', async () => {
	const store = fx.file('counter.svelte.ts');
	const one = { 'result.count': 1 };
	const { pkgDir, ...plain } = counter(store, [], one);
	const outside = { file: fx.file('outside.svelte.ts'), export: 'createOutside' };
	await expectVerdicts([
		['no-package', 'not-expressible', plain, 'without invoke.pkgDir'],
		[
			'value-with-args',
			'not-expressible',
			counter(store, [], one, { asValue: true }),
			'invoke.args'
		],
		['unknown-step', 'not-expressible', counter(store, [{ call: 'add' }], one), 'invoke.then.0'],
		['modules-no-package', 'not-expressible', { ...plain, modules: [] }, 'invoke.pkgDir'],
		['not-owned', 'contract-defect', counter(store, [], one, outside), 'the unit owns'],
		['missing-package', 'contract-defect', { ...plain, pkgDir: `${pkgDir}-x` }, 'invoke.pkgDir'],
		['no-such-step', 'contract-defect', counter(store, [add()], { 'steps.1': 2 }), 'steps.1']
	]);
}, 120_000);
