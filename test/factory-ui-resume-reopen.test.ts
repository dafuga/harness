import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	RESUME_STATE_FILE,
	isResumableStepFailure,
	loadLimitResumeState,
	saveLimitResumeState
} from '../src/commands/development-tooling/factory-command/factoryRunResume';
import { withTempDir } from './support/temporary';

const FLOW_STEPS = [
	'validate-build-request',
	'resolve-tracker-item',
	'write-initial-receipt',
	'verify-plan-and-settle-parts',
	'prepare-targets-and-judge',
	'group-dependency-waves',
	'queue-wave-work',
	'code-part',
	'run-module-unit-tests',
	'test-part-and-eye-review',
	'land-wave',
	'run-test-factory',
	'finish-build'
] as const;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function stepReceipt(stepId: string, status: 'passed' | 'failed' = 'passed') {
	return {
		stepId,
		status,
		attempts: 1,
		startedAt: '2026-12-14T00:00:00.000Z',
		finishedAt: '2026-12-14T00:00:01.000Z',
		...(status === 'failed' ? { error: `${stepId} failed` } : {})
	};
}

describe('--resume --from <step> and pre-land failed build checkpoints', () => {
	it('marks failed UIBuildFactory code-part and test-part-and-eye-review runs as resumable and persists resume-state.json', async () => {
		expect(isResumableStepFailure('UIBuildFactory', stepReceipt('code-part', 'failed'))).toBe(true);
		expect(isResumableStepFailure('UIBuildFactory', stepReceipt('test-part-and-eye-review', 'failed'))).toBe(true);
		expect(isResumableStepFailure('UIBuildFactory', stepReceipt('run-test-factory', 'failed'))).toBe(true);
		expect(isResumableStepFailure('OtherFactory', stepReceipt('code-part', 'failed'))).toBe(false);

		await withTempDir('resume-preland-', async (outDir) => {
			const code = JSON.stringify({ files: [{ path: 'packages/hub/src/built/pages/HubHomePage.svelte', content: '<main />' }] });
			saveLimitResumeState(outDir, {
				name: 'UIBuildFactory',
				flow: 'build-approved-ui-page',
				stoppedAt: 'test-part-and-eye-review',
				failedReceipt: stepReceipt('test-part-and-eye-review', 'failed'),
				priorReceipts: FLOW_STEPS.slice(0, 9).map((id) => stepReceipt(id)),
				bag: {
					planSha256: 'a'.repeat(64),
					planCommit: 'b'.repeat(40),
					'ui-part-code': code
				}
			});
			expect(existsSync(join(outDir, RESUME_STATE_FILE))).toBe(true);
			const loaded = loadLimitResumeState(outDir, 'UIBuildFactory', 'build-approved-ui-page', FLOW_STEPS, {
				planSha256: 'a'.repeat(64),
				planCommit: 'b'.repeat(40)
			});
			expect(loaded.stoppedAt).toBe('test-part-and-eye-review');
			expect(loaded.hashes?.codeSha256).toBe(sha256(code));
		});
	});

	it('reopens a post-land checkpoint backwards at test-part-and-eye-review with coordinator review and refuses skipping forward', async () => {
		await withTempDir('resume-reopen-', async (outDir) => {
			const code = JSON.stringify({ files: [{ path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte', content: '<main />' }] });
			saveLimitResumeState(outDir, {
				name: 'UIBuildFactory',
				flow: 'build-approved-ui-page',
				stoppedAt: 'finish-build',
				failedReceipt: stepReceipt('finish-build', 'failed'),
				priorReceipts: FLOW_STEPS.slice(0, 12).map((id) => stepReceipt(id)),
				bag: {
					planSha256: 'c'.repeat(64),
					planCommit: 'd'.repeat(40),
					'ui-part-code': code
				}
			});

			const reopened = loadLimitResumeState(
				outDir,
				'UIBuildFactory',
				'build-approved-ui-page',
				FLOW_STEPS,
				{ planSha256: 'c'.repeat(64), planCommit: 'd'.repeat(40) },
				{
					resumeFrom: 'test-part-and-eye-review',
					coordinatorFindings: 'Busy button "Sending..." remains in sent/sentDirect'
				}
			);
			expect(reopened.stoppedAt).toBe('test-part-and-eye-review');
			expect(reopened.resumeReason).toContain('reopened at test-part-and-eye-review');
			expect(reopened.resumeReason).toContain('coordinator review');
			// Prior receipts kept strictly before test-part-and-eye-review; land-wave/run-test-factory/finish-build will run fresh.
			expect(reopened.receipts.map((r) => r.stepId)).toEqual(FLOW_STEPS.slice(0, 9));

			// Hash mismatch still fails closed.
			expect(() =>
				loadLimitResumeState(
					outDir,
					'UIBuildFactory',
					'build-approved-ui-page',
					FLOW_STEPS,
					{ planSha256: 'e'.repeat(64), planCommit: 'd'.repeat(40) },
					{ resumeFrom: 'test-part-and-eye-review' }
				)
			).toThrow(/planSha256 mismatch/);
		});

		// Cannot skip FORWARD past a step that has not passed.
		await withTempDir('resume-noforward-', async (outDir) => {
			const code = JSON.stringify({ files: [{ path: 'packages/hub/src/built/pages/HubHomePage.svelte', content: '<main />' }] });
			saveLimitResumeState(outDir, {
				name: 'UIBuildFactory',
				flow: 'build-approved-ui-page',
				stoppedAt: 'test-part-and-eye-review',
				failedReceipt: stepReceipt('test-part-and-eye-review', 'failed'),
				priorReceipts: FLOW_STEPS.slice(0, 9).map((id) => stepReceipt(id)),
				bag: { planSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40), 'ui-part-code': code }
			});
			expect(() =>
				loadLimitResumeState(
					outDir,
					'UIBuildFactory',
					'build-approved-ui-page',
					FLOW_STEPS,
					{ planSha256: 'a'.repeat(64), planCommit: 'b'.repeat(40) },
					{ resumeFrom: 'run-test-factory' }
				)
			).toThrow(/prior step test-part-and-eye-review has not passed \(cannot skip forward\)/);
		});
	});
});
