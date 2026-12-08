import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { eyeReviewKey } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeCache';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import type { EyeReviewer } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, pictured, real, scripted, strictRows, tierOne, tooStrict } from './partEyeFixture';

const sonnet = { model: 'claude-sonnet-5-5', effort: 'high' };
const pair = () => ({
	design: syntheticPng(42, 21),
	built: syntheticPng(40, 20),
	rows: strictRows()
});

describe('the key a review is kept under', () => {
	test('the same pictures, rows and model give the same key', () => {
		expect(eyeReviewKey(pair(), sonnet)).toBe(eyeReviewKey(pair(), { ...sonnet }));
		expect(eyeReviewKey(pair(), sonnet)).toMatch(/^[0-9a-f]{64}$/);
	});

	test.each([
		['another built picture', { ...pair(), built: syntheticPng(40, 21) }, sonnet],
		['another design crop', { ...pair(), design: syntheticPng(43, 21) }, sonnet],
		['another failed row', { ...pair(), rows: [...strictRows(), failed('style')] }, sonnet],
		['a row seen differently', { ...pair(), rows: [failed('look'), strictRows()[1]] }, sonnet],
		['another model', pair(), { ...sonnet, model: 'claude-opus-5-5' }],
		['another effort', pair(), { ...sonnet, effort: 'medium' }],
		['a reviewer that is shown the rows', pair(), { ...sonnet, rows: true }]
	])('%s gives another key', (_name, shown, model) => {
		expect(eyeReviewKey(shown, model)).not.toBe(eyeReviewKey(pair(), sonnet));
	});

	test('bytes that move between the two pictures give another key', () => {
		const [one, other] = [Buffer.from('abc'), Buffer.from('def')];
		const joined = { design: Buffer.concat([one, other]), built: Buffer.alloc(0), rows: [] };
		expect(eyeReviewKey({ design: one, built: other, rows: [] }, sonnet)).not.toBe(
			eyeReviewKey(joined, sonnet)
		);
	});
});

/** Judge the same tier-1 fail again, as a re-judge does, against one cache folder. */
const twice = (second: { built?: Buffer; reviewer?: Partial<EyeReviewer> } = {}) =>
	withTempDir('part-eye-cache-', async (folder) => {
		const cache = join(folder, 'eye-review');
		const first = scripted(tooStrict, { costUsd: 0.02 });
		const report = await pictured(folder, tierOne());
		await eyeTier(report, { reviewer: () => first.reviewer, cache });
		const again = scripted(real(1), { costUsd: 0.03, ...second.reviewer });
		const next = await pictured(folder, tierOne(), second.built);
		const outcome = await eyeTier(next, { reviewer: () => again.reviewer, cache });
		return { report, next, outcome, paid: first.calls.length + again.calls.length };
	});

describe('a kept review', () => {
	test('a re-judge of the same pictures and rows never pays twice', async () => {
		const { report, next, outcome, paid } = await twice();
		expect(paid).toBe(1);
		expect(outcome).toBe('too-strict');
		expect(report.eyeReview).toMatchObject({ costUsd: 0.02 });
		expect(report.eyeReview?.cached).toBeUndefined();
		expect(next.eyeReview).toMatchObject({ cached: true, costUsd: 0, reason: tooStrict.reason });
		expect(next.eyeReview?.key).toBe(report.eyeReview?.key);
		expect(next).toMatchObject({ verdict: 'pass', failures: [], tolerated: strictRows() });
	});

	test('a paid answer is kept with how long it ran and how much it thought, beside its cost', () =>
		withTempDir('part-eye-cache-', async (folder) => {
			// #1444: the kept answer held the cost alone, so no report could say how long reviews take.
			const cache = join(folder, 'eye-review');
			const spent = { costUsd: 0.02, seconds: 187.4, thoughtTokens: 38200 };
			const paid = scripted(tooStrict, spent);
			const report = await pictured(folder, tierOne());
			await eyeTier(report, { reviewer: () => paid.reviewer, cache });
			expect(report.eyeReview).toMatchObject(spent);
			const [kept] = await readdir(cache);
			const file = JSON.parse(await readFile(join(cache, kept), 'utf8'));
			expect(file).toMatchObject(spent);
			// An answer kept before these were is still read, and nothing is made up for it.
			const older = { ...file, seconds: undefined, thoughtTokens: undefined };
			await writeFile(join(cache, kept), JSON.stringify(older));
			const again = scripted(real(1));
			const next = await pictured(folder, tierOne());
			expect(await eyeTier(next, { reviewer: () => again.reviewer, cache })).toBe('too-strict');
			expect(again.calls).toHaveLength(0);
			expect(next.eyeReview).toMatchObject({ cached: true, costUsd: 0 });
			expect(next.eyeReview).not.toHaveProperty('seconds');
			expect(next.eyeReview).not.toHaveProperty('thoughtTokens');
		}));

	test('a different built picture is reviewed again: no stale verdict is reused', async () => {
		const { next, outcome, paid } = await twice({ built: syntheticPng(40, 35) });
		expect(paid).toBe(2);
		expect(outcome).toBe('real');
		expect(next.eyeReview?.cached).toBeUndefined();
		// A blind reviewer numbers no row: its REAL keeps every tier-1 row.
		expect(next).toMatchObject({ verdict: 'fail', failures: strictRows() });
	});

	test('another model reviews again: a disputed review is its own', async () => {
		const { outcome, paid } = await twice({ reviewer: { model: 'claude-opus-5-5' } });
		expect([paid, outcome]).toEqual([2, 'real']);
	});
});

describe('what is never kept', () => {
	test('a review that did not run is never kept', () =>
		withTempDir('part-eye-cache-', async (folder) => {
			const cache = join(folder, 'eye-review');
			const down = scripted(new Error('provider limit'));
			const report = await pictured(folder, tierOne());
			expect(await eyeTier(report, { reviewer: () => down.reviewer, cache })).toBe('not-run');
			const up = scripted(tooStrict);
			const next = await pictured(folder, tierOne());
			expect(await eyeTier(next, { reviewer: () => up.reviewer, cache })).toBe('too-strict');
			expect(up.calls).toHaveLength(1);
		}));

	test('a kept file that cannot be read is reviewed again and replaced', () =>
		withTempDir('part-eye-cache-', async (folder) => {
			const cache = join(folder, 'eye-review');
			const first = scripted(tooStrict);
			await eyeTier(await pictured(folder, tierOne()), { reviewer: () => first.reviewer, cache });
			const [kept] = await readdir(cache);
			await writeFile(join(cache, kept), '{ "verdict": ');
			const again = scripted(real(2));
			const next = await pictured(folder, tierOne());
			expect(await eyeTier(next, { reviewer: () => again.reviewer, cache })).toBe('real');
			expect(again.calls).toHaveLength(1);
			const third = scripted(tooStrict);
			const last = await pictured(folder, tierOne());
			expect(await eyeTier(last, { reviewer: () => third.reviewer, cache })).toBe('real');
			expect(third.calls).toHaveLength(0);
		}));
});
