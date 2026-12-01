import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, test } from 'vitest';
import { decideCallRow } from '../scripts/contract-tester/callRow';
import {
	fn,
	makeCallFixture,
	notFound,
	row,
	service,
	UNIT,
	writeTasks
} from './contract-tester-call-rows.cases';

const script = fileURLToPath(new URL('../scripts/contract-tester.ts', import.meta.url));
const root = makeCallFixture();
afterAll(() => rmSync(root, { recursive: true, force: true }));

type Case = [name: string, verdict: string, invoke: unknown, evidence?: object];

async function expectVerdicts(cases: Case[]): Promise<void> {
	for (const [name, verdict, invoke, evidence] of cases) {
		const result = await decideCallRow(root, UNIT, row(name, invoke, evidence));
		expect(`${name}: ${result?.verdict}`, result?.reason).toBe(`${name}: ${verdict}`);
	}
}

test('a function call is proven only when the result is exactly the stated value', async () => {
	const ada = { id: 'u1', name: 'Ada' };
	const stamped = { at: { $date: '1970-01-01T00:00:00.000Z' }, bytes: { $bytes: [1, 2] } };
	await expectVerdicts([
		['sum', 'proven', fn('add', [2, 3], { returns: 5 })],
		['wrong-sum', 'refused', fn('add', [2, 3], { returns: 6 })],
		['same-object', 'proven', fn('profile', ['u1'], { returns: ada })],
		['extra-field', 'refused', fn('profileExtra', ['u1'], { returns: ada })],
		['missing-field', 'refused', fn('profileMissing', ['u1'], { returns: ada })],
		['awaited', 'proven', fn('later', [2], { returns: 4 }, { await: true })],
		['not-awaited', 'refused', fn('later', [2], { returns: 4 })],
		['markers', 'proven', fn('stamp', [], { returns: { ...stamped, note: { $undefined: true } } })],
		['unstated-key', 'refused', fn('stamp', [], { returns: stamped })],
		['unstatable', 'not-expressible', fn('handle', [], { returns: {} })],
		['missing-export', 'refused', fn('absent', [], { returns: 1 })],
		['alias', 'proven', { ...fn('sum', [2, 3], { returns: 5 }), file: 'src/aliased.ts' }]
	]);
}, 60_000);

test('a thrown error must be the real class with the exact message', async () => {
	const plainError = { throws: { class: 'Error', message: 'No user u1.' } };
	await expectVerdicts([
		['real-class', 'proven', fn('lookup', ['u1'], notFound)],
		['name-string-only', 'refused', fn('lookupNamed', ['u1'], notFound)],
		['wrong-message', 'refused', fn('lookupWrongMessage', ['u1'], notFound)],
		['subclass-is-not-exact', 'refused', fn('lookup', ['u1'], plainError)],
		['returned-instead', 'refused', fn('add', [1, 2], notFound)],
		['threw-instead', 'refused', fn('lookup', ['u1'], { returns: 1 })]
	]);
}, 60_000);

test('fake dependencies answer as scripted and their calls are checked exactly', async () => {
	const once = [['u1']];
	const absent = service('greet', notFound, once);
	absent.fakes.fetchUser.replies = [{ resolves: null }];
	absent.fakes.log.expectCalls = [];
	const greeted = { returns: 'Hello Ada' };
	const observe = [
		{ value: 'result', equals: 'Hello Ada' },
		{ value: 'fakes.fetchUser.callCount', equals: 2 },
		{ value: 'fakes.log.calls.0.0', test: 'nonEmptyString', equals: true }
	];
	const locked = { lane: 'node', values: ['Hello Ada', 2, true] };
	await expectVerdicts([
		['greets', 'proven', service('greet', greeted, once)],
		['called-twice', 'refused', service('greetTwice', greeted, once)],
		['wrong-arguments', 'refused', service('greet', greeted, [['u2']])],
		['dependency-miss', 'proven', absent],
		['observed', 'proven', service('greetTwice', { observe }), locked],
		['observed-wrong', 'refused', service('greet', { observe }), locked]
	]);
}, 60_000);

test('prepared values from a dependency unit feed the call through $ref', async () => {
	const prepare = [{ name: 'key', file: 'dep/keys.ts', export: 'makeKey', args: [7] }];
	const keyed = fn('keyId', [{ $ref: 'key' }], { returns: 'k7' }, { prepare });
	const stray = [{ ...prepare[0], file: 'src/outside.ts', export: 'add' }];
	await expectVerdicts([
		['prepared', 'proven', keyed, { lane: 'node', values: ['k7'] }],
		['unknown-ref', 'contract-defect', fn('keyId', [{ $ref: 'key' }], { returns: 'k7' })],
		['prepare-outside', 'contract-defect', { ...keyed, prepare: stray }]
	]);
}, 60_000);

test('rows the data cannot settle are defects, gaps or timeouts, never proven', async () => {
	const locked = { className: 'NotFoundError', message: 'No user u9.' };
	await expectVerdicts([
		[
			'not-owned',
			'contract-defect',
			{ ...fn('add', [2, 3], { returns: 5 }), file: 'src/outside.ts' }
		],
		['both-outcomes', 'contract-defect', fn('add', [2, 3], { returns: 5, ...notFound })],
		['undefined-fake', 'contract-defect', fn('add', [{ $fake: 'dep' }, 3], { returns: 5 })],
		['values-disagree', 'contract-defect', fn('add', [2, 3], { returns: 5 }), { values: [6] }],
		['throws-disagree', 'contract-defect', fn('lookup', ['u1'], notFound), { throws: locked }],
		['browser-lane', 'contract-defect', fn('add', [2, 3], { returns: 5 }), { lane: 'browser' }],
		['no-expectation', 'not-expressible', { file: 'src/calls.ts', export: 'add', args: [2, 3] }],
		['module-mock', 'not-expressible', fn('add', [2, 3], { returns: 5 }, { mocks: {} })],
		['endless-loop', 'timeout', fn('spin', [], { returns: 1 }, { timeoutMs: 1500 })],
		['never-settles', 'timeout', fn('never', [], { returns: 1 }, { await: true, timeoutMs: 1500 })]
	]);
	expect(await decideCallRow(root, UNIT, row('prose-only'))).toBeNull();
}, 60_000);

test('--require-all exits 0 only when every row of every requested unit is proven', () => {
	const proven = writeTasks(root, 'tasks-proven', [row('sum', fn('add', [2, 3], { returns: 5 }))]);
	const open = writeTasks(root, 'tasks-open', [row('prose-only'), row('prose-too')]);
	const run = (tasks: string, units: string, ...flags: string[]) => {
		const args = [script, '--experimental', '--shadow', tasks, '--units', units, ...flags];
		const done = spawnSync('bun', args, { cwd: root, encoding: 'utf8' });
		return { status: done.status, units: JSON.parse(done.stdout), stderr: done.stderr };
	};
	const all = run(proven, UNIT, '--require-all');
	expect(all.status).toBe(0);
	expect(all.units[0].verdicts).toMatchObject({ proven: 1, 'not-expressible': 0 });
	const none = run(open, UNIT, '--require-all');
	expect(none.status).toBe(1);
	expect(none.units[0].verdicts).toMatchObject({ proven: 0, 'not-expressible': 2 });
	expect(none.stderr).toContain('0/2 proven; 2 not-expressible');
	expect(run(open, UNIT).status).toBe(0);
	const unknown = run(proven, 'fixture.absent', '--require-all');
	expect(unknown.status).toBe(1);
	expect(unknown.units).toMatchObject([{ unitId: 'fixture.absent', total: 0, missing: true }]);
}, 60_000);
