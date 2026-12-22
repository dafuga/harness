import { expect, it, test, vi } from 'vitest';
import { chooseKept } from '../src/workflows/factory-line/modules/chooseKept';

const item = (id: string, dependsOn: string[] = [], promise = 'p') => ({ id, dependsOn, promise });
const saved = (id: string, more = {}) => ({
	id,
	status: 'passed',
	promise: 'p',
	result: `r-${id}`,
	...more
});
const same = (id: string) => `r-${id}`;
const loose = chooseKept({ rerunDependents: false });
const strict = chooseKept({ rerunDependents: true });

it('keeps what passed under the same promise and still has the same result', async () => {
	expect(await loose([item('a'), item('b', ['a'])], [saved('a'), saved('b')], same)).toEqual({
		keep: ['a', 'b'],
		run: [],
		recheck: []
	});
});

test.each([
	['new', [], same],
	['not-finished', [saved('a', { status: 'running' })], same],
	['not-finished', [saved('a'), saved('a')], same],
	['not-finished', [{ id: 'a', status: 'passed', promise: 'p' }], same],
	['failed', [saved('a', { status: 'failed' })], same],
	['contract-changed', [saved('a', { promise: 'old' })], same],
	['result-changed', [saved('a')], () => 'other'],
	['result-missing', [saved('a')], () => null],
	[
		'result-missing',
		[saved('a')],
		() => {
			throw new Error('unreadable');
		}
	]
])('runs again: %s', async (why, records, check) => {
	expect(await loose([item('a')], records as never, check)).toEqual({
		keep: [],
		run: [{ id: 'a', why }],
		recheck: []
	});
});

it('a changed promise runs everything behind it again, whatever the setting says', async () => {
	const items = [item('a', [], 'new'), item('b', ['a']), item('c', ['b']), item('d')];
	const records = ['a', 'b', 'c', 'd'].map((id) => saved(id));
	const run = [
		{ id: 'a', why: 'contract-changed' },
		{ id: 'b', why: 'needs-changed-item' },
		{ id: 'c', why: 'needs-changed-item' }
	];
	for (const choose of [loose, strict])
		expect(await choose(items, records, same)).toEqual({ keep: ['d'], run, recheck: [] });
});

it('the setting decides when the same promise gave a new result', async () => {
	const items = [item('a'), item('b', ['a']), item('c', ['b'])];
	const records = [saved('a', { status: 'failed' }), saved('b'), saved('c')];
	expect(await loose(items, records, same)).toEqual({
		keep: ['b', 'c'],
		run: [{ id: 'a', why: 'failed' }],
		recheck: ['b']
	});
	expect(await strict(items, records, same)).toEqual({
		keep: [],
		run: [
			{ id: 'a', why: 'failed' },
			{ id: 'b', why: 'needs-rebuilt-item' },
			{ id: 'c', why: 'needs-rebuilt-item' }
		],
		recheck: []
	});
});

it('looks at the result only when the record leaves it open', async () => {
	const check = vi.fn(same);
	await loose(
		[item('a'), item('b', [], 'new'), item('c', ['b'])],
		['a', 'b', 'c'].map((id) => saved(id)),
		check
	);
	expect(check.mock.calls).toEqual([['a']]);
	expect(() => chooseKept({} as never)).toThrow('Invalid choose-kept settings');
});
