import { expect, test } from 'vitest';
import { commits, land } from './support/landFactoryLine';

const { base, source, checked, moved, merge } = commits;

test('a clean change merges the checked commit once and records it', async () => {
	const { receipt, calls } = await land({});
	const request = calls.filter((call) => call.name === 'pull-request:merge');
	expect(request).toHaveLength(1);
	expect(request[0].request).toMatchObject({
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
