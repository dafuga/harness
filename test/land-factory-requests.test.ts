import { expect, test } from 'vitest';
import { commits, land, outside, step, visual } from './support/landFactoryLine';
import type { Row, World } from './support/landFactoryLine.types';

const { merge } = commits;

test.each([
	{ skipTests: true },
	{ acceptTolerances: true },
	{ skipTests: true, by: '  ', skipReason: 'Engine down' },
	{ skipTests: true, by: 'Lead' },
	{ skipTests: true, by: 'Lead', skipReason: ' ' }
])(
	'an exception without a name, or a skip without a reason, is refused before anything is read: %o',
	async (flags) => {
		const { calls, deps } = outside({});
		const input = { mode: 'land', pr: 731, ...flags };
		await expect((await step('validate-request'))(input, deps)).rejects.toMatchObject({
			code: 'AUTHORIZATION_REQUIRED'
		});
		expect(calls).toEqual([]);
	}
);

test.each([
	{ mode: 'deploy', pr: 1 },
	{ mode: 'land' },
	{ mode: 'direct', pr: '0' },
	{ mode: 'land', pr: '12; rm' },
	{ mode: 'sweep', pr: 3 },
	{ mode: 'sweep', batchBranch: 'main' },
	{ mode: 'land', pr: 1, share: 'everyone' }
])('a bad request is refused: %o', async (input) => {
	await expect((await step('validate-request'))(input)).rejects.toMatchObject({
		code: 'INVALID_REQUEST'
	});
});

test.each([
	{ mode: 'direct', pr: 731 },
	{ mode: 'sweep', pr: undefined }
])('tests are never skipped here, even with a name and a reason: %o', async (request) => {
	const { calls, deps } = outside({});
	const input = { ...request, skipTests: true, by: 'Lead', skipReason: 'Engine down' };
	await expect((await step('validate-request'))(input, deps)).rejects.toMatchObject({
		code: 'INVALID_REQUEST'
	});
	expect(calls).toEqual([]);
});

test('defaults are filled in', async () => {
	expect(await (await step('validate-request'))({ mode: 'direct', pr: '#4096' })).toEqual({
		'validated-request': {
			mode: 'direct',
			pr: 4096,
			batchBranch: 'hub-finish-batch',
			targets: [],
			item: null,
			skipTests: false,
			acceptTolerances: false,
			by: null,
			skipReason: null,
			full: false,
			share: 'auto'
		}
	});
});

test.each([
	{ isDraft: true },
	{ isFork: true },
	{ state: 'CLOSED' },
	{ baseBranch: 'hub-finish-batch' }
])('a pull request that cannot land is refused: %o', async (pull) => {
	await expect(land({}, { pull })).rejects.toMatchObject({ code: 'CHANGE_NOT_LANDABLE' });
});

const cases: [string, Row, World, Row][] = [
	[
		'a code unit that already failed',
		{},
		{
			rows: [{ id: 'u1', kind: 'code', error: 'x' }],
			baseline: [{ id: 'u1', kind: 'code', error: 'y' }]
		},
		{ known: 1 }
	],
	[
		'a drop of exactly half a point',
		{},
		{ rows: [visual(96.5)], baseline: [visual(97)] },
		{ known: 0 }
	],
	['a targeted part at 90', { targets: ['PlansPage'] }, { rows: [visual(90)] }, { known: 0 }],
	[
		'a part already below its target that did not get worse',
		{},
		{ rows: [visual(71)], baseline: [visual(71.2)] },
		{ known: 1 }
	],
	[
		'an untargeted drop with tolerances accepted',
		{ acceptTolerances: true, by: 'Lead' },
		{ rows: [visual(92)], baseline: [visual(97)] },
		{ tolerated: ['u1'], acceptedBy: 'Lead' }
	]
];
test.each(cases)('%s', async (_name, request, world, receipt) => {
	const result = await land(request, world);
	expect(result.receipt).toMatchObject({ status: 'merged', ...receipt });
});

test('skipped tests run nothing and keep the name and the reason', async () => {
	const { receipt, names } = await land({
		skipTests: true,
		by: 'Lead',
		skipReason: 'Engine down'
	});
	expect(names).not.toContain('unit-engine:run');
	expect(receipt).toMatchObject({ status: 'merged', skippedBy: 'Lead', unitsRun: 0 });
	expect(receipt.skipReason).toBe('Engine down');
	expect(receipt.note).toContain('Tests skipped by Lead: Engine down');
});

test('a note that cannot be posted does not hide the merge', async () => {
	const note = () => {
		throw Error('Tracker is down');
	};
	const { receipt } = await land({}, { note });
	expect(receipt).toMatchObject({ status: 'merged', mergeCommit: merge, noteRecorded: false });
});
