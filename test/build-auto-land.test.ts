import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	canAutoLandBuild,
	finalizeBuildLanding
} from '../src/commands/development-tooling/factory-command/factoryRunUiBuildLand';
import { persistDesignMatchReports } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignMatchStore';
import type { FactoryRunReceipt } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { readDesignMatchReports } from '../packages/hub/src/lib/explorer/readDesignMatchStore';
import { withTempDir } from './support/temporary';

function sampleReceipt(
	status: 'passed' | 'failed',
	matchStatus: 'matched' | 'max-rounds-reached'
): FactoryRunReceipt {
	const pct = matchStatus === 'matched' ? 92.4 : 81.2;
	return {
		name: 'UIBuildFactory',
		flow: 'build-approved-ui-page',
		mode: 'live',
		status,
		stoppedAt: status === 'failed' ? 'run-module-unit-tests' : undefined,
		steps: [],
		costUsd: 0,
		paidCalls: 0,
		modelCalls: 2,
		actions: [],
		receiptPath: '/tmp/run-receipt.json',
		designMatch: [
			{
				part: 'TasksPage',
				target: 'packages/hub/src/components/projects-sessions/TasksPage.svelte',
				model: 'gemini-4-neon',
				targetPercent: 90,
				maxRounds: 5,
				status: matchStatus,
				finalMatchPercent: pct,
				totalElapsedMs: 4200,
				recordedAt: '2026-12-21T10:00:00.000Z',
				rounds: [
					{
						round: 1,
						model: 'gemini-4-neon',
						matchPercent: pct,
						targetPercent: 90,
						targetMet: matchStatus === 'matched',
						elapsedMs: 1200,
						startedAt: '2026-12-21T10:00:00.000Z',
						completedAt: '2026-12-21T10:00:01.200Z',
						summary: matchStatus === 'matched' ? 'Target met' : 'Spacing differs by 12px',
						codeSha256: 'a'.repeat(64),
						renderedVia: 'warm-pool',
						crops: []
					}
				]
			}
		]
	};
}

test('auto-lands via harness land when all parts meet design-match target and unit tests pass', async () => {
	await withTempDir('auto-land-', async (root) => {
		const receipt = sampleReceipt('passed', 'matched');
		persistDesignMatchReports(root, join(root, 'out'), receipt.designMatch ?? []);
		expect(canAutoLandBuild(receipt).ok).toBe(true);
		const landedCalls: Array<{ pr: number; item?: string }> = [];
		const result = finalizeBuildLanding({
			root,
			name: 'TasksPage',
			item: 'j4c5rt',
			mock: false,
			receipt,
			deps: {
				ensurePr: () => ({ number: 2901, url: 'https://github.com/dafuga/harness/pull/2901' }),
				runHarnessLand: (pr, item) => {
					landedCalls.push({ pr, item });
					return { ok: true, output: '{"status":"landed"}' };
				}
			}
		});
		expect(result.status).toBe('landed');
		expect(result.needsReview).toBe(false);
		expect(landedCalls).toEqual([{ pr: 2901, item: 'j4c5rt' }]);
		expect(readDesignMatchReports(root).get('TasksPage')?.needsReview).toBe(false);
	});
});

test('leaves PR open, posts review summary, and marks needs review when below target or tests fail', async () => {
	await withTempDir('needs-review-', async (root) => {
		const receipt = sampleReceipt('passed', 'max-rounds-reached');
		persistDesignMatchReports(root, join(root, 'out'), receipt.designMatch ?? []);
		let landCalled = false;
		const notes: string[] = [];
		const marked: string[] = [];
		const result = finalizeBuildLanding({
			root,
			name: 'TasksPage',
			item: 'j4c5rt',
			mock: false,
			receipt,
			deps: {
				ensurePr: () => ({ number: 2902, url: 'https://github.com/dafuga/harness/pull/2902' }),
				runHarnessLand: () => {
					landCalled = true;
					return { ok: true, output: '' };
				},
				postTrackerNote: (_id, text) => Boolean(notes.push(text)),
				markTrackerNeedsReview: (id) => Boolean(marked.push(id))
			}
		});
		expect(landCalled).toBe(false);
		expect(result.status).toBe('needs-review');
		expect(result.needsReview).toBe(true);
		expect(result.prNumber).toBe(2902);
		expect(result.manualLandCommand).toContain('harness land 2902 --item j4c5rt');
		expect(notes[0]).toContain('TasksPage [gemini-4-neon]: 81.2%');
		expect(marked).toEqual(['j4c5rt']);
		const stored = readDesignMatchReports(root).get('TasksPage');
		expect(stored?.needsReview).toBe(true);
		expect(stored?.manualLandCommand).toContain('harness land 2902');
	});
});
