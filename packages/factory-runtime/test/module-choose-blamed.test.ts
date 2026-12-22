import { expect, it, test } from 'vitest';
import { chooseBlamed } from '../src/workflows/factory-line/modules/chooseBlamed';

const items = [
	{ id: 'a', dependsOn: [] },
	{ id: 'b', dependsOn: ['a'] },
	{ id: 'c', dependsOn: ['b'] }
];
const passed = items.map(({ id }) => ({ id, status: 'passed' as const }));
const failed = (id: string, reason?: string) => ({ id, status: 'failed' as const, reason });
const note = (text: string, blocking: boolean, id?: string) => ({ id, blocking, text });
const choose = chooseBlamed({ maxRounds: 3, maxBlamed: 2 });
const input = { results: passed, findings: [], round: 1, items };

it('is done when everything passed and nothing blocks', () => {
	const findings = [note('Nice name?', false, 'a'), note('General remark', false)];
	expect(choose({ ...input, findings })).toEqual({ action: 'done' });
});

it('sends only the blamed items back, with every reason, and tests what needs them', () => {
	const results = [failed('a', 'Row 2 fails'), ...passed.slice(1)];
	const findings = [note('Wrong total', true, 'a'), note('Wrong total', true, 'a')];
	expect(choose({ ...input, results, findings })).toEqual({
		action: 'again',
		items: [{ id: 'a', reasons: ['Row 2 fails', 'Wrong total'] }],
		recheck: ['b']
	});
	expect(choose({ ...input, results: [...passed, failed('c')] })).toMatchObject({
		items: [{ id: 'c', reasons: ['Failed without a reason'] }],
		recheck: []
	});
});

test.each([
	['blamed-unknown', { findings: [note('x', false, 'gone')] }, ['gone']],
	['blamed-unknown', { findings: [note('x', true)] }, ['']],
	['blamed-unknown', { results: [...passed, { status: 'failed' as const }] }, ['']],
	['not-tested', { results: passed.slice(1) }, ['a']],
	['not-tested', { results: [], items: [] }, []],
	['too-many', { results: items.map(({ id }) => failed(id)) }, ['a', 'b', 'c']],
	['rounds-used', { results: [failed('a'), ...passed.slice(1)], round: 3 }, ['a']]
])('stops: %s', (reason, change, named) => {
	expect(choose({ ...input, ...change })).toEqual({ action: 'stop', reason, items: named });
});

it('refuses bad settings and rounds', () => {
	expect(() => chooseBlamed({ maxRounds: 0, maxBlamed: 1 })).toThrow(
		'Invalid choose-blamed settings'
	);
	expect(() => choose({ ...input, round: 0 })).toThrow('Invalid choose-blamed round settings');
});
