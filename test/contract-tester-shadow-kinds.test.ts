import { afterAll, beforeAll, expect, test } from 'vitest';
import { decideCallRow } from '../scripts/contract-tester/callRow';
import { repoRoot } from './support/contractBrowserFixtures';
import {
	commandLine,
	counter,
	endpoint,
	expectKindVerdicts,
	invokeRow,
	KIND_PKG,
	KIND_UNIT,
	observe,
	writeKindFixtures
} from './support/contractShadowKindRows';
import type { InvokeData, KindCase, KindFixtures } from './support/contractShadowKindRows.types';

let fx: KindFixtures;

beforeAll(() => {
	fx = writeKindFixtures();
});

afterAll(() => fx?.cleanup());

const expectVerdicts = (cases: KindCase[]) => expectKindVerdicts(fx, cases);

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
	const stoodT = stood({ title: 'T' });
	const denied = { 'result.status': 401, 'result.json.message': 'Sign in first' };
	const old = { ...user, url: 'http://localhost/items/7?old=1' };
	const moved = { 'result.status': 307, 'result.headers.location': '/items/7' };
	await expectVerdicts([
		['json-answer', 'proven', endpoint(file, user, { ...ok, 'result.json': item('real 7') })],
		['wrong-status', 'refused', endpoint(file, user, { ...ok, 'result.status': 201 })],
		['import-stood-in', 'proven', endpoint(file, user, { 'result.json': item('T') }, stoodT)],
		['platform', 'proven', endpoint(file, region, { 'result.json.region': 'eu' })],
		['thrown-error', 'proven', endpoint(file, {}, denied)],
		['thrown-redirect', 'proven', endpoint(file, old, moved)],
		['other-throw', 'proven', endpoint(file, user, {}, { ...stood(null), ...noItem })],
		['body-and-locals', 'proven', endpoint(file, { ...post, ...db }, saved, { fakes })],
		['not-a-response', 'refused', endpoint(file, { method: 'PUT' }, ok), 'not a Response']
	]);
}, 120_000);

test('endpoint: a request that cannot be sent is a gap, and a wrong stand-in a defect', async () => {
	const file = fx.file('+server.ts');
	const ok = { 'result.status': 200 };
	const gap = (name: string, request: InvokeData, reason: string): KindCase => {
		return [name, 'not-expressible', endpoint(file, request, ok), reason];
	};
	const defect = (name: string, standIn: string, exports: object, reason: string): KindCase => {
		const modules = [{ file: fx.file(standIn), exports }];
		return [name, 'contract-defect', endpoint(file, user, ok, { modules }), reason];
	};
	await expectVerdicts([
		['request-with-args', 'not-expressible', endpoint(file, user, ok, { args: [] }), 'invoke.args'],
		gap('body-on-get', { body: { text: 'x' } }, 'invoke.request.body'),
		gap('relative-url', { url: '/items/7' }, 'invoke.request.url'),
		gap('event-twice', { event: { locals: {} } }, 'invoke.request.event.locals'),
		defect('import-not-listed', 'outside.items.ts', { other: 1 }, '"readItem"'),
		defect('replaces-own-code', 'counter.svelte.ts', { a: 1 }, 'invoke.modules[0].file'),
		['no-such-handler', 'refused', endpoint(file, { method: 'DELETE' }, ok), 'not exported']
	]);
}, 120_000);

test('command line: argv is parsed by the registered command; exit and output are judged', async () => {
	const file = fx.file('cli.ts');
	const unknown = "error: unknown command 'nope'\n";
	const list = {
		export: 'ListCommand',
		construct: [{ list: { $fake: 'list' } }],
		method: 'register'
	};
	const fakes = { list: { replies: [{ resolves: ['a', 'b'] }], expectCalls: [[]] } };
	const broken = { expect: { throws: { class: 'RangeError', message: 'broken' } } };
	await expectVerdicts([
		['prints', 'proven', commandLine(file, ['greet', 'Ada'], [0, 'Hello Ada\n', ''])],
		['wrong-output', 'refused', commandLine(file, ['greet', 'Ada'], [0, 'Hello Bob\n', ''])],
		['option', 'proven', commandLine(file, ['greet', 'Ada', '--shout'], [0, 'HELLO ADA\n', ''])],
		['parse-error', 'proven', commandLine(file, ['nope'], [1, '', unknown])],
		['exit-code-left', 'proven', commandLine(file, ['warn'], [3, '', 'careful\n'])],
		['process-exit', 'proven', commandLine(file, ['quit'], [4, 'bye\n', ''])],
		['action-throws', 'proven', commandLine(file, ['boom'], [0, '', ''], broken)],
		['injected', 'proven', commandLine(file, ['list'], [0, '["a","b"]\n', ''], { ...list, fakes })]
	]);
}, 120_000);

test('command line: argv next to other call data is a gap, and a wrong target a defect', async () => {
	const file = fx.file('cli.ts');
	const ran: [number, string, string] = [0, 'Hello Ada\n', ''];
	const argv = ['greet', 'Ada'];
	const outside = { file: fx.file('outside.cli.ts'), export: 'registerOutside' };
	const noMethod = { export: 'ListCommand', construct: [{}] };
	await expectVerdicts([
		[
			'argv-with-args',
			'not-expressible',
			commandLine(file, argv, ran, { args: [] }),
			'invoke.args'
		],
		['argv-not-text', 'not-expressible', commandLine(file, [1] as never, ran), 'invoke.argv.0'],
		['not-owned', 'contract-defect', commandLine(file, argv, ran, outside), 'the unit owns'],
		[
			'no-registration',
			'contract-defect',
			commandLine(file, argv, ran, noMethod),
			'without a method'
		],
		[
			'no-such-export',
			'refused',
			commandLine(file, argv, ran, { export: 'absent' }),
			'not exported'
		]
	]);
	const locked = { lane: 'node' as const, values: [{ exit: 1, stdout: '', stderr: '' }] };
	const row = invokeRow('values-disagree', commandLine(file, argv, ran), locked);
	const result = await decideCallRow(repoRoot, KIND_UNIT, row, fx.lookup);
	expect(result).toMatchObject({ verdict: 'contract-defect' });
}, 120_000);
