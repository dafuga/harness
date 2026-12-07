import { describe, expect, test, vi } from 'vitest';
import { eyeReviewKey } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeCache';
import { eyeReviewLine } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeLines';
import { mockEyeReviewer } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { eyePairPrompt } from '../../../src/commands/development-tooling/build-command/part-tester/partEyePrompt';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import type { EyePair } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { pictured, real, scripted, tierOne, tooStrict } from './partEyeFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

/** A part tier 1 passed, with its picture pair on disk, looked at by one scripted reviewer. */
const looked = (reply: unknown, pass: { left: number } | false = { left: 1 }, more = {}) =>
	withTempDir('part-eye-pass-', async (folder) => {
		const report = await pictured(folder, tierOne([]));
		const { reviewer, calls } = scripted(reply, more);
		const outcome = await eyeTier(report, { reviewer: () => reviewer, ...(pass ? { pass } : {}) });
		return { report, outcome, calls, pass };
	});

describe('the blind look at a part tier 1 passed', () => {
	test('is off unless the check allows looks: a pass asks no reviewer', async () => {
		const { report, outcome, calls } = await looked(real(), false);
		expect([outcome, calls.length, report.verdict]).toEqual(['pass', 0, 'pass']);
		expect(report.eyeReview).toBeUndefined();
	});

	test('shows the reviewer both pictures, with no rows, marked as a look at a pass', async () => {
		const { calls } = await looked(tooStrict);
		expect(calls).toHaveLength(1);
		expect(calls[0]).toMatchObject({ rows: [], look: 'pass' });
		expect(calls[0].design.subarray(1, 4).toString()).toBe('PNG');
		expect(calls[0].built.readUInt32BE(16)).toBe(40);
	});

	test('a look that finds the part right leaves the pass and keeps who looked and what it cost', async () => {
		const { report, outcome, pass } = await looked(tooStrict, { left: 1 }, { costUsd: 0.01 });
		expect(outcome).toBe('pass');
		expect(report).toMatchObject({ verdict: 'pass', failures: [], notes: [] });
		expect(report.eyeReview).toMatchObject({ verdict: 'too-strict', look: 'pass', costUsd: 0.01 });
		expect(report.eyeReview && eyeReviewLine(report.eyeReview)).toMatch(
			/^eye review LOOKS RIGHT \(claude-sonnet-5-5 high\): /
		);
		expect(pass).toEqual({ left: 0 });
	});

	test('a look that finds the part wrong fails it on one eye row that carries the reason', async () => {
		const { report, outcome } = await looked(real());
		expect(outcome).toBe('real');
		expect(report.verdict).toBe('fail');
		expect(report.failures).toHaveLength(1);
		expect(report.failures[0]).toMatchObject({ check: 'eye', viewport: '40x20' });
		expect(report.failures[0].seen).toContain('The header text "Review request" is missing');
		expect(report.eyeReview).toMatchObject({ verdict: 'real', look: 'pass' });
		expect(report.tolerated).toBeUndefined();
	});
});

describe('the blind look at a part tier 1 passed: its cap and fallbacks', () => {
	test('is capped: the looks left are counted down and none is taken at zero', async () => {
		const pass = { left: 1 };
		const first = await looked(tooStrict, pass);
		const second = await looked(real(), pass);
		expect([first.calls.length, second.calls.length, second.outcome]).toEqual([1, 0, 'pass']);
		expect(pass.left).toBe(0);
	});

	test('fails open: a reviewer that is down leaves the pass, with a note that says so', async () => {
		const { report, outcome } = await looked(new Error('the Claude CLI timed out\nmore'));
		expect(outcome).toBe('pass');
		expect(report).toMatchObject({ verdict: 'pass', failures: [] });
		expect(report.notes).toEqual([
			'eye pass look did not run: the Claude CLI timed out; the tier-1 pass stands.'
		]);
	});

	test('fails open without a picture pair, and asks nobody', async () => {
		const report = tierOne([]);
		const { reviewer, calls } = scripted(real());
		const outcome = await eyeTier(report, { reviewer: () => reviewer, pass: { left: 1 } });
		expect([outcome, calls.length, report.verdict]).toEqual(['pass', 0, 'pass']);
		expect(report.notes).toHaveLength(1);
		expect(report.notes[0]).toMatch(
			/^eye pass look did not run: no picture pair: .*tier-1 pass stands/
		);
	});

	test('a failed part is never given a look: its own review runs as before', async () => {
		await withTempDir('part-eye-pass-', async (folder) => {
			const report = await pictured(folder, tierOne());
			const { reviewer, calls } = scripted(tooStrict);
			const pass = { left: 3 };
			await eyeTier(report, { reviewer: () => reviewer, pass });
			expect(calls).toHaveLength(1);
			expect(calls[0].look).toBeUndefined();
			expect(pass.left).toBe(3);
		});
	});
});

describe('what the reviewer is told and what is kept', () => {
	const pair = (look?: 'pass'): EyePair => ({
		...{ design: syntheticPng(42, 21), built: syntheticPng(40, 20), rows: [] },
		...(look ? { look } : {})
	});

	test('a look is told the checks passed and that only a clear difference is real', () => {
		const told = eyePairPrompt(pair('pass'));
		expect(told).toContain('passed the pixel and geometry checks');
		expect(told).toMatch(/only when .*clear/i);
		expect(told).not.toContain('Failed rows:');
		expect(told).not.toBe(eyePairPrompt(pair()));
	});

	test('a kept look never answers a review of a failed part on the same pictures', () => {
		const model = { model: 'claude-haiku-5-5', effort: 'max' };
		expect(eyeReviewKey(pair('pass'), model)).not.toBe(eyeReviewKey(pair(), model));
		expect(eyeReviewKey(pair('pass'), model)).toBe(eyeReviewKey(pair('pass'), model));
	});

	test('the fake reviewer answers a look as it answers a review, at no cost', async () => {
		const wrong = await mockEyeReviewer('real').review(pair('pass'));
		const right = await mockEyeReviewer('too-strict').review(pair('pass'));
		expect(wrong).toMatchObject({ data: { verdict: 'real' }, costUsd: 0 });
		expect(right).toMatchObject({ data: { verdict: 'too-strict' }, costUsd: 0 });
		expect(runner.call).not.toHaveBeenCalled();
	});
});
