import { expect, test } from 'vitest';
import { commits, land, step, visual } from './support/landFactoryLine';
import type { Row, World } from './support/landFactoryLine.types';

const { base, moved } = commits;

const cases: [string, Row, World, string][] = [
	['a missing result', {}, { units: ['u1', 'u2'] }, 'No result was returned'],
	[
		'a cancelled result, even when the base failed too',
		{},
		{
			rows: [{ id: 'u1', kind: 'code', error: 'Run was cancelled' }],
			baseline: [{ id: 'u1', kind: 'code', error: 'Broken before' }]
		},
		'Run was cancelled'
	],
	[
		'a targeted part at 89.9 that scored the same on the base',
		{ targets: ['PlansPage'] },
		{ rows: [visual(89.9)], baseline: [visual(89.9)] },
		'Targeted part is below its design target'
	],
	[
		'a targeted part at 89.9 with tolerances accepted',
		{ targets: ['PlansPage'], acceptTolerances: true, by: 'Lead' },
		{ rows: [visual(89.9)], baseline: [visual(89.9)] },
		'Targeted part is below its design target'
	],
	[
		'a targeted part that was never measured',
		{ targets: ['PlansPage'], skipTests: true, by: 'Lead', skipReason: 'Engine down' },
		{},
		'Targeted part was not measured'
	],
	[
		'a score that drops by more than half a point',
		{},
		{ rows: [visual(96.3)], baseline: [visual(97)] },
		'Scores lower than the base'
	],
	[
		'a part that passed on the base',
		{},
		{ rows: [visual(89.9)], baseline: [visual(90.1)] },
		'Passed on the base and fails now'
	],
	[
		'a code unit that starts failing',
		{},
		{ rows: [{ id: 'u1', kind: 'code', error: 'expected 2' }] },
		'expected 2'
	],
	[
		'a measured part whose prototype reference was deleted',
		{},
		{
			rows: [{ id: 'u1', kind: 'visual', part: 'PlansPage', error: 'Missing prototype reference' }],
			baseline: [visual(97)]
		},
		'The prototype reference is missing but the base was measured'
	],
	[
		'a new error on a part that keeps its score',
		{},
		{ rows: [visual(97, { error: 'Console error' })], baseline: [visual(97)] },
		'Console error'
	],
	[
		'a base that was only measured on another host',
		{},
		{ rows: [visual(97, { host: 'mac' })], baseline: [visual(97, { host: 'nuc' })] },
		'Measured on another host'
	],
	[
		'an unreadable result next to a passing one',
		{},
		{ rows: [null as unknown as Row, { id: 'u1', kind: 'code' }] },
		'A result could not be read'
	]
];
test.each(cases)('%s', async (_name, request, world, reason) => {
	const { receipt, merged } = await land(request, world);
	expect(merged).toBe(false);
	expect(receipt).toMatchObject({ status: 'blocked', mergeCommit: null, noteRecorded: true });
	expect((receipt.blocking as Row[]).map((b) => String(b.reason)).join()).toContain(reason);
});

test.each([
	() => {
		throw Error('Engine stopped');
	},
	() => ({ headCommit: moved, rows: [], baseline: [], cached: 0, elapsedMs: 1 }),
	() => ({})
])('a failed, wrong or empty unit run blocks and is recorded', async (engine) => {
	const { receipt, merged } = await land({}, { engine });
	expect(merged).toBe(false);
	expect(receipt).toMatchObject({ status: 'blocked', noteRecorded: true });
});

test('a targeted part without a prototype picture has no proof, so it blocks', async () => {
	const rows = [
		{ id: 'u1', kind: 'visual', part: 'PlansPage', error: 'Missing prototype reference' }
	];
	const { receipt, merged } = await land({ targets: ['PlansPage'] }, { rows });
	expect(merged).toBe(false);
	expect((receipt.blocking as Row[]).map((b) => b.reason)).toEqual(['Missing prototype reference']);
});

test('a state outside the prototype lands, and is named in the receipt and the note', async () => {
	const gap = { kind: 'not-in-prototype', reason: 'The prototype has no picture of this state' };
	const rows = [{ id: 'u1', kind: 'visual', part: 'PlansPage', state: 'empty', gap }];
	const { receipt, calls } = await land({}, { rows, baseline: [visual(97)] });
	expect(receipt).toMatchObject({
		status: 'merged',
		known: 0,
		notInPrototype: [{ id: 'u1', part: 'PlansPage', state: 'empty', reason: gap.reason }]
	});
	const note = calls.find((call) => call.name === 'tracker:note')!.request;
	expect(note.body).toContain('Not in the prototype, not checked: PlansPage (empty)');
});

test.each([undefined, null, {}, { status: 'odd', rows: [] }, { status: 'completed' }])(
	'a unit receipt that cannot be read is never clear: %o',
	async (receipt) => {
		const input = { change: { baseCommit: base }, 'unit-receipt': receipt };
		const { comparison } = await (await step('compare-with-main'))(input);
		expect(comparison).toMatchObject({ status: 'blocked' });
	}
);

test('an unexpected error while comparing blocks', async () => {
	const row = {
		id: 'u1',
		get error() {
			throw Error('Unreadable row');
		}
	};
	const input = {
		change: { baseCommit: base },
		'validated-request': { targets: [] },
		'unit-receipt': { status: 'completed', rows: [row], baseline: [], missing: [] }
	};
	const { comparison } = await (await step('compare-with-main'))(input);
	expect(comparison).toMatchObject({ status: 'blocked' });
});

test('the receipt names the parts and pull requests, also when the graph fails', async () => {
	const world = { rows: [{ id: 'u1', kind: 'code', error: 'expected 2' }] };
	const named = await land({}, world);
	expect(named.receipt.blocking).toMatchObject([{ id: 'u1', parts: ['PlansPage'], pulls: [731] }]);
	expect(named.receipt.note).toContain('PlansPage');
	const reach = () => {
		throw Error('Graph unavailable');
	};
	const blind = await land({}, { ...world, reach });
	expect(blind.receipt).toMatchObject({ status: 'blocked', blocking: [{ id: 'u1', parts: [] }] });
});

test('a failure whose error changed lands, with both messages in the receipt', async () => {
	const { receipt, merged } = await land(
		{},
		{
			rows: [{ id: 'u1', kind: 'code', error: 'new crash' }],
			baseline: [{ id: 'u1', kind: 'code', error: 'old failure' }]
		}
	);
	expect(merged).toBe(true);
	expect(receipt.known).toBe(1);
	expect(receipt.note).toContain('Now: new crash Base: old failure');
});
