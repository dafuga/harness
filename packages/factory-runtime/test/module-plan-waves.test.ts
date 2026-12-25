import { expect, it, test } from 'vitest';
import { planWaves } from '../src/workflows/factory-line/modules/planWaves';

const item = (id: string, dependsOn: string[] = [], writes?: string[]) => ({
	id,
	dependsOn,
	writes
});
const plan = planWaves({ maxItems: 5, outside: 'refuse' });
const partial = planWaves({ maxItems: 5, outside: 'done' });

it('puts every item in the first wave where its needs are done, by id', () => {
	const items = [item('d', ['b', 'c']), item('c', ['a']), item('b', ['a']), item('a'), item('e')];
	expect(plan(items)).toEqual({
		ok: true,
		waves: [['a', 'e'], ['b', 'c'], ['d']],
		takenAsDone: []
	});
});

it('keeps writers of one path apart, folders included', () => {
	const items = [
		item('b', [], ['src/x/one.ts']),
		item('a', [], ['src/x']),
		item('c', [], ['src/xy'])
	];
	expect(plan(items)).toMatchObject({ waves: [['a', 'c'], ['b']] });
	expect(plan([item('a', [], ['f']), item('b', ['a'], ['f'])])).toMatchObject({
		waves: [['a'], ['b']]
	});
});

test.each([
	['no-items', [], []],
	['duplicate-id', [item('a'), item('b'), item('a'), item('a')], ['a']],
	['unknown-dependency', [item('a', ['x']), item('b')], ['a']],
	[
		'cycle',
		[item('a'), item('b', ['a', 'c']), item('c', ['b']), item('d', ['c'])],
		['b', 'c', 'd']
	],
	['cycle', [item('a', ['a'])], ['a']],
	['too-many', ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => item(id)), ['f']]
])('refuses %s and names the items', (reason, items, ids) => {
	expect(plan(items)).toEqual({ ok: false, reason, ids });
});

it('names every need it took as done in a partial build', () => {
	expect(partial([item('b', ['a', 'x', 'x']), item('a', ['y'])])).toEqual({
		ok: true,
		waves: [['a'], ['b']],
		takenAsDone: [
			{ id: 'b', needs: ['x'] },
			{ id: 'a', needs: ['y'] }
		]
	});
});

it('refuses bad settings', () => {
	const make = (value: unknown) => () => planWaves(value as never);
	for (const value of [
		{ maxItems: 0, outside: 'done' },
		{ maxItems: 3 },
		{ maxItems: 3, outside: 'done', x: 1 }
	])
		expect(make(value)).toThrow('Invalid plan-waves settings');
});
