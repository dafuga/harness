import { afterAll, beforeAll, expect, test } from 'vitest';
import { decideCallRow } from '../scripts/contract-tester/callRow';
import { repoRoot } from './support/contractBrowserFixtures';
import {
	counter,
	endpoint,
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

const user = { locals: { user: 'Ada' } };
const item = (title: string) => ({ item: { title }, by: 'Ada', region: null });

test('endpoint: a handler answers the request of the row with a status, headers and a body', async () => {
	const file = fx.file('+server.ts');
	const ok = { 'result.status': 200, 'result.headers.cache-control': 'no-store' };
	const stood = (value: unknown) => ({
		modules: [
			{
				file: fx.file('outside.items.ts'),
				functions: [{ path: 'readItem', how: 'resolves', value }]
			}
		]
	});
	const region = { ...user, platform: { env: { REGION: 'eu' } } };
	const post = { method: 'POST', body: { json: { title: 'T' } }, headers: { 'x-kind': 'k' } };
	const db = { locals: { db: { save: { $fake: 'save' } } } };
	const fakes = { save: { replies: [{ resolves: 'id1' }], expectCalls: [['T']] } };
	const saved = { 'result.status': 201, 'result.text': 'saved id1', 'result.headers.x-kind': 'k' };
	const noItem = { expect: { throws: { class: 'TypeError', message: 'no item' } } };
	await expectVerdicts([
		['json-answer', 'proven', endpoint(file, user, { ...ok, 'result.json': item('real 7') })],
		['wrong-status', 'refused', endpoint(file, user, { ...ok, 'result.status': 201 })],
		[
			'import-stood-in',
			'proven',
			endpoint(file, user, { 'result.json': item('T') }, stood({ title: 'T' }))
		],
		['platform', 'proven', endpoint(file, region, { 'result.json.region': 'eu' })],
		[
			'thrown-error',
			'proven',
			endpoint(file, {}, { 'result.status': 401, 'result.json.message': 'Sign in first' })
		],
		[
			'thrown-redirect',
			'proven',
			endpoint(
				file,
				{ ...user, url: 'http://localhost/items/7?old=1' },
				{ 'result.status': 307, 'result.headers.location': '/items/7' }
			)
		],
		['other-throw', 'proven', endpoint(file, user, {}, { ...stood(null), ...noItem })],
		['body-and-locals', 'proven', endpoint(file, { ...post, ...db }, saved, { fakes })],
		['not-a-response', 'refused', endpoint(file, { method: 'PUT' }, ok), 'not a Response']
	]);
}, 120_000);

test('endpoint: a request that cannot be sent is a gap, and a wrong stand-in a defect', async () => {
	const file = fx.file('+server.ts');
	const ok = { 'result.status': 200 };
	const modules = (name: string, exports: object) => ({
		modules: [{ file: fx.file(name), exports }]
	});
	await expectVerdicts([
		['request-with-args', 'not-expressible', endpoint(file, user, ok, { args: [] }), 'invoke.args'],
		[
			'body-on-get',
			'not-expressible',
			endpoint(file, { body: { text: 'x' } }, ok),
			'invoke.request.body'
		],
		[
			'relative-url',
			'not-expressible',
			endpoint(file, { url: '/items/7' }, ok),
			'invoke.request.url'
		],
		[
			'event-twice',
			'not-expressible',
			endpoint(file, { event: { locals: {} } }, ok),
			'invoke.request.event.locals'
		],
		[
			'import-not-listed',
			'contract-defect',
			endpoint(file, user, ok, modules('outside.items.ts', { other: 1 })),
			'"readItem"'
		],
		[
			'replaces-own-code',
			'contract-defect',
			endpoint(file, user, ok, modules('counter.svelte.ts', { a: 1 })),
			'invoke.modules[0].file'
		],
		[
			'no-such-handler',
			'refused',
			endpoint(file, { method: 'DELETE' }, ok),
			'DELETE is not exported'
		]
	]);
}, 120_000);
