import { describe, expect, it, vi } from 'vitest';
import { checkReceiptGate } from '../scripts/merge-passing-parts/checkReceiptGate';
import { mergePartPr } from '../scripts/merge-passing-parts/mergePartPr';
import type {
	MergePartsDeps,
	PullRequestInfo
} from '../scripts/merge-passing-parts/mergeParts.types';

const headSha = 'a'.repeat(40);
const baseSha = 'b'.repeat(40);
const treeSha = 'c'.repeat(40);

function passingReceipt(overrides: Record<string, unknown> = {}) {
	return {
		schemaVersion: 1,
		mode: 'live',
		item: 'abc1234567',
		status: 'parts-built',
		taskBuild: {
			judge: { hash: 'judge-sha-1' },
			parts: [
				{
					name: 'SaveButton',
					component: 'SaveButton',
					target: 'packages/hub/src/components/shared-primitives/SaveButton.svelte',
					test: 'packages/hub/test/components/shared-primitives/save-button.test.ts',
					reused: false,
					landed: headSha,
					computer: 'dcnuc3',
					stages: [{ stage: 'tester', result: 'pass', computer: 'dcnuc3' }]
				}
			]
		},
		...overrides
	};
}

function makePr(overrides: Partial<PullRequestInfo> = {}): PullRequestInfo {
	return {
		number: 1250,
		title: 'feat: land SaveButton',
		headRefName: 'build/abc1234567',
		headRefOid: headSha,
		baseRefName: 'main',
		labels: [],
		state: 'OPEN',
		...overrides
	};
}

function makeDeps(overrides: Partial<MergePartsDeps> = {}): MergePartsDeps {
	return {
		readPr: vi.fn().mockResolvedValue(makePr()),
		readJudgingHost: vi.fn().mockResolvedValue('dcnuc3'),
		readReceipt: vi.fn().mockResolvedValue(passingReceipt()),
		rebaseOntoTarget: vi.fn().mockResolvedValue({
			ok: true,
			head: headSha,
			base: baseSha,
			tree: treeSha,
			changedFiles: ['packages/hub/src/components/shared-primitives/SaveButton.svelte']
		}),
		runFocusedChecks: vi.fn().mockResolvedValue({
			ok: true,
			output: JSON.stringify({
				schemaVersion: 1,
				status: 'passed',
				mode: 'focused',
				commit: headSha,
				base: baseSha,
				tree: treeSha,
				checks: [{ id: 'test/resource-scripts.test.ts' }]
			})
		}),
		runRulesCheck: vi.fn().mockResolvedValue({ ok: true }),
		hasRegressionLoopNotes: vi.fn().mockResolvedValue(false),
		mergePr: vi.fn().mockResolvedValue(undefined),
		openFailureItem: vi.fn().mockResolvedValue('trk9990001'),
		...overrides
	};
}

describe('merge-passing-parts (#912 / #915) merge strategies', () => {
	it('squash-merges an ordinary PR into main when all gates pass', async () => {
		const deps = makeDeps();
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567' }, deps);

		expect(outcome).toEqual({
			status: 'merged',
			pr: 1250,
			target: 'main',
			mode: 'squash',
			head: headSha
		});
		expect(deps.mergePr).toHaveBeenCalledWith(1250, 'squash', headSha);
		expect(deps.openFailureItem).not.toHaveBeenCalled();
	});

	it('uses a merge commit for a loop PR with regression notes or loop label', async () => {
		const deps = makeDeps({ hasRegressionLoopNotes: vi.fn().mockResolvedValue(true) });
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567' }, deps);

		expect(outcome.status).toBe('merged');
		expect(outcome.mode).toBe('merge');
		expect(deps.mergePr).toHaveBeenCalledWith(1250, 'merge', headSha);
	});
});

describe('merge-passing-parts (#912 / #915) gate refusals', () => {
	it('refuses a PR whose receipt was judged on the wrong host and opens one tracker item', async () => {
		const deps = makeDeps({
			readReceipt: vi.fn().mockResolvedValue(
				passingReceipt({
					taskBuild: {
						judge: { hash: 'judge-sha-1' },
						parts: [
							{
								name: 'SaveButton',
								component: 'SaveButton',
								target: 'packages/hub/src/components/shared-primitives/SaveButton.svelte',
								test: 'packages/hub/test/components/shared-primitives/save-button.test.ts',
								reused: false,
								landed: headSha,
								computer: 'daniel-primary-mbp',
								stages: [{ stage: 'tester', result: 'pass', computer: 'daniel-primary-mbp' }]
							}
						]
					}
				})
			)
		});
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567' }, deps);

		expect(outcome.status).toBe('refused');
		expect(outcome.gate).toBe('receipt');
		expect(outcome.trackerItem).toBe('trk9990001');
		expect(deps.mergePr).not.toHaveBeenCalled();
		expect(deps.openFailureItem).toHaveBeenCalledTimes(1);
	});

	it('refuses a PR on rebase conflict and opens one tracker item', async () => {
		const deps = makeDeps({
			rebaseOntoTarget: vi
				.fn()
				.mockResolvedValue({ ok: false, reason: 'conflict in SaveButton.svelte' })
		});
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567' }, deps);

		expect(outcome.status).toBe('refused');
		expect(outcome.gate).toBe('rebase');
		expect(outcome.trackerItem).toBe('trk9990001');
		expect(deps.mergePr).not.toHaveBeenCalled();
		expect(deps.openFailureItem).toHaveBeenCalledTimes(1);
	});

	it('refuses a PR when focused tests or rules check fail and opens one tracker item', async () => {
		const deps = makeDeps({
			runRulesCheck: vi.fn().mockResolvedValue({ ok: false, reason: 'harness units check failed' })
		});
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567' }, deps);

		expect(outcome.status).toBe('refused');
		expect(outcome.gate).toBe('rules');
		expect(outcome.trackerItem).toBe('trk9990001');
		expect(deps.mergePr).not.toHaveBeenCalled();
		expect(deps.openFailureItem).toHaveBeenCalledTimes(1);
	});
});

describe('checkReceiptGate', () => {
	it('rejects mock receipts and blocked receipts', () => {
		expect(checkReceiptGate(passingReceipt({ mode: 'mock' }), 'dcnuc3').ok).toBe(false);
		expect(checkReceiptGate(passingReceipt({ status: 'build-blocked' }), 'dcnuc3').ok).toBe(false);
		expect(checkReceiptGate(passingReceipt(), 'dcnuc3').ok).toBe(true);
	});
});
