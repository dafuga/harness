import { describe, expect, it, vi } from 'vitest';
import {
	pickMergeMode,
	verifyFocusedReceipt
} from '../scripts/merge-passing-parts/checkMergeStrategy';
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
		hasRegressionLoopNotes: vi.fn().mockResolvedValue(false),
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
				testedCommit: headSha,
				base: baseSha,
				tree: treeSha,
				checks: [{ id: 'test/resource-scripts.test.ts' }]
			})
		}),
		runRulesCheck: vi.fn().mockResolvedValue({ ok: true }),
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

	it('uses a merge commit for a loop PR checked before rebase and honors dry-run', async () => {
		const order: string[] = [];
		const deps = makeDeps({
			hasRegressionLoopNotes: vi.fn().mockImplementation(async () => {
				order.push('notes');
				return true;
			}),
			rebaseOntoTarget: vi.fn().mockImplementation(async (_pr, _target, dryRun) => {
				order.push(`rebase:${String(dryRun)}`);
				return { ok: true, head: headSha, base: baseSha, tree: treeSha, changedFiles: [] };
			})
		});
		const outcome = await mergePartPr({ pr: 1250, item: 'abc1234567', dryRun: true }, deps);

		expect(order).toEqual(['notes', 'rebase:true']);
		expect(outcome).toEqual({
			status: 'dry-run-pass',
			pr: 1250,
			target: 'main',
			mode: 'merge',
			head: headSha
		});
		expect(deps.mergePr).not.toHaveBeenCalled();
	});
});

describe('merge-passing-parts (#912 / #915) gate refusals', () => {
	it('refuses draft PRs and wrong-host receipts with one tracker item', async () => {
		const draftDeps = makeDeps({ readPr: vi.fn().mockResolvedValue(makePr({ isDraft: true })) });
		const draftOut = await mergePartPr({ pr: 1250, item: 'abc1234567' }, draftDeps);
		expect(draftOut.status).toBe('refused');
		expect(draftOut.gate).toBe('pr');

		const wrongHost = passingReceipt({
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
						stages: [{ stage: 'tester', result: 'pass', computer: 'dcnuc3' }]
					}
				]
			}
		});
		const hostDeps = makeDeps({ readReceipt: vi.fn().mockResolvedValue(wrongHost) });
		const hostOut = await mergePartPr({ pr: 1250, item: 'abc1234567' }, hostDeps);
		expect(hostOut.status).toBe('refused');
		expect(hostOut.gate).toBe('receipt');
		expect(hostDeps.openFailureItem).toHaveBeenCalledTimes(1);
	});

	it('refuses on rebase conflict or failed rules check with one tracker item', async () => {
		const conflictDeps = makeDeps({
			rebaseOntoTarget: vi
				.fn()
				.mockResolvedValue({ ok: false, reason: 'conflict in SaveButton.svelte' })
		});
		expect((await mergePartPr({ pr: 1250, item: 'abc1234567' }, conflictDeps)).gate).toBe('rebase');

		const rulesDeps = makeDeps({
			runRulesCheck: vi.fn().mockResolvedValue({ ok: false, reason: 'harness units check failed' })
		});
		const rulesOut = await mergePartPr({ pr: 1250, item: 'abc1234567' }, rulesDeps);
		expect(rulesOut.status).toBe('refused');
		expect(rulesOut.gate).toBe('rules');
		expect(rulesDeps.mergePr).not.toHaveBeenCalled();
	});
});

describe('checkReceiptGate and checkMergeStrategy', () => {
	it('validates receipt mode, status, item match, focused receipt, and loop labels', () => {
		expect(checkReceiptGate(passingReceipt({ mode: 'mock' }), 'dcnuc3').ok).toBe(false);
		expect(checkReceiptGate(passingReceipt({ status: 'build-blocked' }), 'dcnuc3').ok).toBe(false);
		expect(checkReceiptGate(passingReceipt(), 'dcnuc3', 'other-item').ok).toBe(false);
		expect(checkReceiptGate(passingReceipt(), 'dcnuc3', 'abc1234567').ok).toBe(true);
		expect(pickMergeMode(makePr({ labels: ['harness:loop'] }), false)).toBe('merge');
		expect(
			verifyFocusedReceipt(
				JSON.stringify({
					schemaVersion: 1,
					status: 'passed',
					mode: 'focused',
					commit: headSha,
					testedCommit: baseSha,
					base: baseSha,
					tree: treeSha,
					checks: [{ id: 'test/resource-scripts.test.ts' }]
				}),
				{ head: headSha, base: baseSha, tree: treeSha }
			).ok
		).toBe(false);
	});
});
