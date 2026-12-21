import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';

type Row = Record<string, unknown>;
type Call = (action: string, request: Row) => Promise<Row>;
type Step = (input: Row, deps?: Record<string, Call>) => Promise<Row>;

const steps = join(import.meta.dirname, '../output/built-factories/LandFactory/steps');
const ids = [
	'validate-request',
	'read-change',
	'select-units',
	'run-units',
	'compare-with-main',
	'name-worse-parts',
	'merge-change',
	'record-receipt'
];
const line = new Map<string, Step>();
const sha = (digit: string) => digit.repeat(40);
const [base, source, checked, moved, merge] = ['a', 'b', 'c', 'd', 'e'].map(sha);

beforeAll(async () => {
	for (const id of ids) {
		const file = join(steps, id, id + '.ts');
		if (!existsSync(file)) throw Error('Missing built step ' + id);
		const name = 'execute' + id.replace(/(?:^|-)(\w)/g, (_, c: string) => c.toUpperCase());
		line.set(id, (await import(pathToFileURL(file).href))[name] as Step);
	}
});

interface World {
	pull?: Row;
	now?: { head?: string; state?: string; base?: string; files?: unknown; parts?: unknown };
	units?: string[];
	parts?: string[];
	rows?: Row[];
	baseline?: Row[];
	engine?: () => Row;
	merge?: () => Row;
	note?: () => Row;
	reach?: () => Row;
}

function outside(world: World) {
	const calls: { name: string; request: Row }[] = [];
	const branch = (request: Row) => String(request.mode === 'direct' ? request.batchBranch : 'main');
	const replies: Record<string, (request: Row) => Row> = {
		'github:read': (request) =>
			request.query === 'head'
				? { headCommit: world.now?.head ?? source, state: world.now?.state ?? 'OPEN' }
				: {
						pulls: [
							{
								number: 731,
								title: 'Tidy the plans list',
								state: 'OPEN',
								isDraft: false,
								isFork: false,
								baseBranch: branch(request),
								headBranch: 'topic/plans',
								headCommit: source,
								files: ['src/plans.ts'],
								...world.pull
							}
						]
					},
		'git:read': (request) =>
			request.query === 'moved'
				? {
						baseCommit: world.now?.base ?? base,
						files: world.now && 'files' in world.now ? world.now.files : [],
						parts: world.now && 'parts' in world.now ? world.now.parts : []
					}
				: {
						baseCommit: base,
						sourceCommit: source,
						headCommit: checked,
						rebased: true,
						worktree: '/checkout',
						files: ['src/plans.ts']
					},
		'dependency-graph:read': (request) =>
			request.query === 'reach'
				? (world.reach?.() ?? { reach: { u1: { parts: ['PlansPage'], pulls: [731] } } })
				: { units: world.units ?? ['u1'], parts: world.parts ?? ['PlansPage'] },
		'unit-engine:run': () =>
			world.engine?.() ?? {
				headCommit: checked,
				rows: world.rows ?? [{ id: 'u1', kind: 'code' }],
				baseline: world.baseline ?? [],
				cached: 4,
				elapsedMs: 1234
			},
		'pull-request:merge': () => world.merge?.() ?? { status: 'merged', mergeCommit: merge },
		'tracker:note': (request) => world.note?.() ?? { ok: true, item: request.item }
	};
	const family = (name: string): Call => {
		return async (action, request) => {
			const key = name + ':' + action;
			calls.push({ name: key, request });
			return replies[key]!(request);
		};
	};
	const names = ['github', 'git', 'dependency-graph', 'unit-engine', 'pull-request', 'tracker'];
	return { calls, deps: Object.fromEntries(names.map((name) => [name, family(name)])) };
}

async function land(request: Row, world: World = {}) {
	const { calls, deps } = outside(world);
	let state: Row = { mode: 'land', pr: '731', item: 'abc123', ...request };
	for (const id of ids) state = { ...state, ...(await line.get(id)!(state, deps)) };
	const receipt = state.receipt as Row;
	const names = calls.map((call) => call.name);
	return { receipt, calls, names, merged: names.includes('pull-request:merge') };
}

const visual = (match: number, more: Row = {}): Row => ({
	id: 'u1',
	kind: 'visual',
	part: 'PlansPage',
	match,
	designPassed: match >= 90,
	...more
});

describe('requests', () => {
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
			await expect(line.get('validate-request')!(input, deps)).rejects.toMatchObject({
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
		await expect(line.get('validate-request')!(input)).rejects.toMatchObject({
			code: 'INVALID_REQUEST'
		});
	});

	test.each([
		{ mode: 'direct', pr: 731 },
		{ mode: 'sweep', pr: undefined }
	])('tests are never skipped here, even with a name and a reason: %o', async (request) => {
		const { calls, deps } = outside({});
		const input = { ...request, skipTests: true, by: 'Lead', skipReason: 'Engine down' };
		await expect(line.get('validate-request')!(input, deps)).rejects.toMatchObject({
			code: 'INVALID_REQUEST'
		});
		expect(calls).toEqual([]);
	});

	test('defaults are filled in', async () => {
		expect(await line.get('validate-request')!({ mode: 'direct', pr: '#4096' })).toEqual({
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
});

describe('merging', () => {
	test('a clean change merges the checked commit once and records it', async () => {
		const { receipt, calls } = await land({});
		const request = calls.filter((call) => call.name === 'pull-request:merge');
		expect(request).toHaveLength(1);
		expect(request[0]!.request).toMatchObject({
			mode: 'land',
			pr: 731,
			method: 'squash',
			sourceCommit: source,
			headCommit: checked,
			baseCommit: base,
			baseBranch: 'main'
		});
		expect(receipt).toMatchObject({
			status: 'merged',
			pr: 731,
			mergeCommit: merge,
			unitsRun: 1,
			reused: 4,
			unitsMs: 1234,
			known: 0,
			blocking: [],
			noteRecorded: true
		});
		expect(calls.filter((call) => call.name === 'tracker:note')).toHaveLength(1);
	});

	test('base and head are read again after the units and directly before the merge', async () => {
		const { calls } = await land({});
		const names = calls.map((c) => c.name + ':' + String(c.request.query ?? ''));
		const at = names.indexOf('pull-request:merge:');
		expect(names.slice(at - 2, at).sort()).toEqual(['git:read:moved', 'github:read:head']);
		expect(at - 2).toBeGreaterThan(names.indexOf('unit-engine:run:'));
	});

	test.each(['land', 'direct'])('%s: a moved head is a retry', async (mode) => {
		const { receipt, merged } = await land({ mode }, { now: { head: moved } });
		expect(merged).toBe(false);
		expect(receipt).toMatchObject({ status: 'retry', mergeCommit: null, noteRecorded: true });
	});

	test('land: a moved base is a retry even when nothing overlaps', async () => {
		const now = { base: moved, files: ['docs/other.md'], parts: [] };
		const { receipt, merged } = await land({}, { now });
		expect(merged).toBe(false);
		expect(receipt).toMatchObject({ status: 'retry', baseCommit: moved });
	});

	test('direct: compares with the batch branch and merges when it moved elsewhere', async () => {
		const now = { base: moved, files: ['src/vault.ts'], parts: ['VaultPage'] };
		const { receipt, calls } = await land({ mode: 'direct' }, { now });
		const prepare = calls.find((c) => c.request.query === 'prepare');
		expect(prepare!.request.baseBranch).toBe('hub-finish-batch');
		expect(receipt.status).toBe('merged');
		const request = calls.find((c) => c.name === 'pull-request:merge')!.request;
		expect(request).toMatchObject({ method: 'squash', baseCommit: moved });
	});

	test.each([
		{ files: ['src/plans.ts'], parts: [] },
		{ files: ['src/shared.ts'], parts: ['PlansPage'] },
		{ files: undefined, parts: [] }
	])('direct: a batch move that overlaps or is unknown is a retry: %o', async (change) => {
		const { receipt, merged } = await land({ mode: 'direct' }, { now: { base: moved, ...change } });
		expect(merged).toBe(false);
		expect(receipt.status).toBe('retry');
	});

	test('a merge that lost the race is a retry, and a failed one is never called merged', async () => {
		const late = await land({}, { merge: () => ({ status: 'moved', mergeCommit: null }) });
		expect(late.receipt).toMatchObject({ status: 'retry', mergeCommit: null });
		const fail = () => {
			throw Error('GitHub is down');
		};
		const broken = await land({}, { merge: fail });
		expect(broken.receipt).toMatchObject({ status: 'blocked', mergeCommit: null });
		const odd = await land({}, { merge: () => ({ status: 'merged', mergeCommit: 'soon' }) });
		expect(odd.receipt).toMatchObject({ status: 'blocked', mergeCommit: null });
	});

	test('a sweep merges the batch with a merge commit', async () => {
		const { receipt, calls } = await land({ mode: 'sweep', pr: undefined });
		const request = calls.find((c) => c.name === 'pull-request:merge')!.request;
		expect(request).toMatchObject({ method: 'merge', baseBranch: 'main' });
		expect(receipt).toMatchObject({ status: 'merged', mode: 'sweep', pr: null });
	});
});

describe('what blocks', () => {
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
		expect((receipt.blocking as Row[]).map((b) => b.reason)).toEqual([
			'Targeted part was not measured'
		]);
	});

	test.each([undefined, null, {}, { status: 'odd', rows: [] }, { status: 'completed' }])(
		'a unit receipt that cannot be read is never clear: %o',
		async (receipt) => {
			const input = { change: { baseCommit: base }, 'unit-receipt': receipt };
			const { comparison } = await line.get('compare-with-main')!(input);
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
		const { comparison } = await line.get('compare-with-main')!(input);
		expect(comparison).toMatchObject({ status: 'blocked' });
	});

	test('the receipt names the parts and pull requests, also when the graph fails', async () => {
		const world = { rows: [{ id: 'u1', kind: 'code', error: 'expected 2' }] };
		const named = await land({}, world);
		expect(named.receipt.blocking).toMatchObject([
			{ id: 'u1', parts: ['PlansPage'], pulls: [731] }
		]);
		expect(named.receipt.note).toContain('PlansPage');
		const reach = () => {
			throw Error('Graph unavailable');
		};
		const blind = await land({}, { ...world, reach });
		expect(blind.receipt).toMatchObject({ status: 'blocked', blocking: [{ id: 'u1', parts: [] }] });
	});
});

describe('what does not block', () => {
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
});
