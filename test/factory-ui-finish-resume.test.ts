import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('finish-build reusedComponents partition and post-land --resume', () => {
	test('executeFinishBuild accepts reused catalog components cleanly while still rejecting missing/extra writable parts', async () => {
		const { executeFinishBuild } = await import(
			'../output/built-factories/UIBuildFactory/steps/finish-build/finish-build'
		);
		const git = async () => ({ ok: true, committed: true });
		const baseInitial = {
			item: 'rned1z',
			trackerItem: 'rned1z: HubTaskDetailPage',
			branch: 'build/rned1z',
			requestedBranch: 'build/rned1z',
			target: 'page',
			from: '995badcccc2adf06cc196f0d2a67e6b34ade866c'
		};
		const testOk = { ok: true, passed: true, status: 'passed' };

		// 1. Page without reused components (no repair rounds): passes
		const plain = await executeFinishBuild(
			{
				'initial-receipt': { ...baseInitial, parts: ['HubSimplePage'] },
				'landed-parts': { branch: 'build/rned1z', target: 'packages/reports/src/built/pages/HubSimplePage.svelte', parts: ['HubSimplePage'], updated: 1 },
				'test-factory-result': testOk
			},
			{ git }
		);
		expect((plain.receipt as Record<string, unknown>).status).toBe('completed');

		// 2. TaskDetail 003728 (3 repair rounds, PageHeading reused read-only): passes
		const withReused = await executeFinishBuild(
			{
				'initial-receipt': { ...baseInitial, parts: ['HubTaskDetailPage', 'PageHeading'] },
				'landed-parts': { branch: 'build/rned1z', target: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte', parts: ['HubTaskDetailPage'], updated: 1 },
				'test-factory-result': testOk,
				reusedComponents: [
					{
						part: 'PageHeading',
						path: 'packages/reports/src/built/components/PageHeading.svelte',
						componentName: 'PageHeading',
						commit: 'b880cd8af3739579521d007420d19b12399460f4'
					}
				]
			},
			{ git }
		);
		expect((withReused.receipt as Record<string, unknown>).status).toBe('completed');

		// 3. Missing a writable part (PlanCard) even though PageHeading is reused: MUST STILL FAIL
		await expect(
			executeFinishBuild(
				{
					'initial-receipt': { ...baseInitial, parts: ['HubPlansPage', 'PlanCard', 'PageHeading'] },
					'landed-parts': { branch: 'build/rned1z', target: 'packages/reports/src/built/pages/HubPlansPage.svelte', parts: ['HubPlansPage'], updated: 1 },
					'test-factory-result': testOk,
					reusedComponents: [
						{
							part: 'PageHeading',
							path: 'packages/reports/src/built/components/PageHeading.svelte',
							componentName: 'PageHeading',
							commit: 'b880cd8af3739579521d007420d19b12399460f4'
						}
					]
				},
				{ git }
			)
		).rejects.toThrow(/Landed parts differ from the requested parts/);
	});

	test('resume checkpoint supports run-test-factory and finish-build when plan, pin, and source hashes match, and rejects hash drift', async () => {
		const { saveLimitResumeState, loadLimitResumeState, isResumableStepFailure } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunResume'
		);
		const dir = mkdtempSync(join(tmpdir(), 'ui-resume-'));
		try {
			const flowSteps = [
				'validate-build-request',
				'code-part',
				'land-wave',
				'run-test-factory',
				'finish-build'
			];
			const code = JSON.stringify({ files: [{ path: 'HubTaskDetailPage.svelte', content: '<main/>' }] });
			const planSha256 = sha('plan-v1');
			const planCommit = '995badcccc2adf06cc196f0d2a67e6b34ade866c';
			const failedReceipt = {
				stepId: 'finish-build',
				status: 'failed' as const,
				attempts: 1,
				costUsd: 0,
				outputs: [],
				error: 'Landed parts differ from the requested parts'
			};
			expect(isResumableStepFailure('UIBuildFactory', failedReceipt)).toBe(true);
			expect(
				isResumableStepFailure('UIBuildFactory', { ...failedReceipt, stepId: 'code-part' })
			).toBe(true);
			expect(
				isResumableStepFailure('UIBuildFactory', { ...failedReceipt, stepId: 'validate-build-request' })
			).toBe(false);

			saveLimitResumeState(dir, {
				name: 'UIBuildFactory',
				flow: 'build-approved-ui-page',
				stoppedAt: 'finish-build',
				failedReceipt,
				priorReceipts: [
					{ stepId: 'validate-build-request', status: 'passed', attempts: 1, costUsd: 0, outputs: [] },
					{ stepId: 'code-part', status: 'passed', attempts: 1, costUsd: 0, outputs: [] },
					{ stepId: 'land-wave', status: 'passed', attempts: 1, costUsd: 0, outputs: [] },
					{ stepId: 'run-test-factory', status: 'passed', attempts: 1, costUsd: 0, outputs: [] }
				],
				bag: { planSha256, planCommit, 'ui-part-code': code }
			});

			// Same hashes -> succeeds
			const loaded = loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
				planSha256,
				planCommit
			});
			expect(loaded.stoppedAt).toBe('finish-build');
			expect(loaded.resumeReason).toContain('finish-build');

			// Different planSha256 -> refuses
			expect(() =>
				loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
					planSha256: sha('plan-v2'),
					planCommit
				})
			).toThrow(/hash|mismatch|differs/i);

			// Different planCommit -> refuses
			expect(() =>
				loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
					planSha256,
					planCommit: '0'.repeat(40)
				})
			).toThrow(/commit|pin|mismatch|differs/i);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('loadLimitResumeState can resume a finish-build run directly from run-receipt.json when hashes match (TaskDetail 003728)', async () => {
		const { loadLimitResumeState } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunResume'
		);
		const dir = mkdtempSync(join(tmpdir(), 'ui-resume-legacy-'));
		try {
			const flowSteps = [
				'validate-build-request',
				'write-initial-receipt',
				'prepare-targets-and-judge',
				'code-part',
				'run-module-unit-tests',
				'test-part-and-eye-review',
				'land-wave',
				'run-test-factory',
				'finish-build'
			];
			const code = JSON.stringify({ files: [{ path: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte', content: '<main/>' }] });
			const planCommit = '995badcccc2adf06cc196f0d2a67e6b34ade866c';
			writeFileSync(
				join(dir, 'run-receipt.json'),
				JSON.stringify({
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					status: 'failed',
					stoppedAt: 'finish-build',
					steps: flowSteps.map((s) => ({
						stepId: s,
						status: s === 'finish-build' ? 'failed' : 'passed',
						attempts: 1,
						costUsd: 0,
						outputs: []
					})),
					reusedComponents: [
						{ part: 'PageHeading', path: 'packages/reports/src/built/components/PageHeading.svelte', componentName: 'PageHeading', commit: 'b880cd8af3739579521d007420d19b12399460f4' }
					],
					actions: [
						{ stepId: 'validate-build-request', action: 'receipt:read', request: { item: 'rned1z', branch: planCommit } },
						{ stepId: 'prepare-targets-and-judge', action: 'target:prepare', request: { plan: { item: 'rned1z', trackerItem: 'rned1z', branch: 'build/rned1z', requestedBranch: 'build/rned1z', target: 'page', from: planCommit, parts: ['HubTaskDetailPage', 'PageHeading'] } } },
						{ stepId: 'run-module-unit-tests', action: 'module-tests:invoke', request: { part: code } },
						{ stepId: 'land-wave', action: 'registry:update', request: { parts: ['HubTaskDetailPage'] } }
					]
				})
			);
			const loaded = loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
				planCommit
			});
			expect(loaded.stoppedAt).toBe('finish-build');
			expect((loaded.bag['initial-receipt'] as Record<string, unknown>).item).toBe('rned1z');
			expect((loaded.bag['landed-parts'] as Record<string, unknown>).parts).toEqual(['HubTaskDetailPage']);
			expect((loaded.bag['test-factory-result'] as Record<string, unknown>).passed).toBe(true);
			expect(loaded.bag.reusedComponents).toHaveLength(1);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('loadLimitResumeState resumes 003732/Reminders from run-test-factory using a temp copy without carrying old pictures or touching original', async () => {
		const { loadLimitResumeState } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunResume'
		);
		const srcDir = join(process.cwd(), 'output/ember/opus/builds/003732/Reminders');
		if (!existsSync(join(srcDir, 'run-receipt.json'))) return;

		const dir = mkdtempSync(join(tmpdir(), 'ui-resume-003732-'));
		try {
			copyFileSync(join(srcDir, 'run-receipt.json'), join(dir, 'run-receipt.json'));
			copyFileSync(join(srcDir, 'summary.txt'), join(dir, 'summary.txt'));
			const flowSteps = [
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
			];
			const planCommit = 'b880cd8af3739579521d007420d19b12399460f4';
			const planSha256 = sha('reminders-plan-sha');

			const loaded = loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
				planCommit,
				planSha256
			});
			expect(loaded.stoppedAt).toBe('run-test-factory');
			expect(loaded.oldCommit).toBe('f7c113066fd3badbae80ef2443b536b1b6d0b331');
			expect(loaded.resumeReason).toContain('run-test-factory');
			expect(typeof loaded.bag['ui-part-code']).toBe('string');
			expect((loaded.bag['ui-part-code'] as string)).toContain('HubRemindersPage.svelte');
			expect((loaded.bag['ui-part-code'] as string)).toContain('ReminderCard.svelte');
			expect(loaded.bag['test-factory-result']).toBeUndefined();
			expect(loaded.bag['part-review-result']).toBeUndefined();
			expect((loaded.bag['landed-parts'] as Record<string, unknown>).parts).toEqual([
				'HubRemindersPage',
				'ReminderCard'
			]);
			expect(Array.isArray(loaded.bag['prepared-targets'])).toBe(true);
			expect((loaded.bag['prepared-targets'] as unknown[])).toHaveLength(2);
			expect((loaded.bag['module-test-result'] as Record<string, unknown>).codeSha256).toBe(
				sha(loaded.bag['ui-part-code'] as string)
			);

			// Pin mismatch -> refuses
			expect(() =>
				loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
					planCommit: '0'.repeat(40),
					planSha256
				})
			).toThrow(/mismatch/i);

			// Missing ui-part-code in record -> refuses
			const stripped = JSON.parse(readFileSync(join(dir, 'run-receipt.json'), 'utf8'));
			stripped.actions = stripped.actions.filter((a: { action: string }) => a.action !== 'module-tests:invoke');
			writeFileSync(join(dir, 'run-receipt.json'), JSON.stringify(stripped));
			expect(() =>
				loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps, {
					planCommit,
					planSha256
				})
			).toThrow(/Cannot resume/i);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('Plans 003730 & Tasks 003731: --resume picks the last source that passed test-part-and-eye-review AND land-wave, never a later failed repair', async () => {
		const { loadLimitResumeState } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunResume'
		);
		const flowSteps = [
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
		];

		// 1. Plans 003730: mod[4] (31b67ff6109d) failed eye review; MUST pick mod[3] (57981c6aa660, round 4)
		const plansSrc = join(process.cwd(), 'output/ember/opus/builds/003730/Plans');
		if (existsSync(join(plansSrc, 'run-receipt.json'))) {
			const dir = mkdtempSync(join(tmpdir(), 'ui-resume-plans-003730-'));
			try {
				copyFileSync(join(plansSrc, 'run-receipt.json'), join(dir, 'run-receipt.json'));
				if (existsSync(join(plansSrc, 'summary.txt'))) {
					copyFileSync(join(plansSrc, 'summary.txt'), join(dir, 'summary.txt'));
				}
				const loaded = loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps);
				expect(loaded.stoppedAt).toBe('run-test-factory');
				expect(loaded.hashes?.codeSha256?.startsWith('57981c6aa660')).toBe(true);
				expect(loaded.hashes?.codeSha256?.startsWith('31b67ff6109d')).toBe(false);
				expect(loaded.resumeReason).toContain('round 4');
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		}

		// 2. Tasks 003731: later code-part attempts failed; MUST pick mod[0] (the landed source)
		const tasksSrc = join(process.cwd(), 'output/ember/opus/builds/003731/Tasks');
		if (existsSync(join(tasksSrc, 'run-receipt.json'))) {
			const dir = mkdtempSync(join(tmpdir(), 'ui-resume-tasks-003731-'));
			try {
				copyFileSync(join(tasksSrc, 'run-receipt.json'), join(dir, 'run-receipt.json'));
				if (existsSync(join(tasksSrc, 'resume-state.json'))) {
					copyFileSync(join(tasksSrc, 'resume-state.json'), join(dir, 'resume-state.json'));
				}
				if (existsSync(join(tasksSrc, 'summary.txt'))) {
					copyFileSync(join(tasksSrc, 'summary.txt'), join(dir, 'summary.txt'));
				}
				const { uiTarget } = await import(
					'../src/commands/development-tooling/factory-command/factoryRunUiModuleTestsChecks'
				);
				const loaded = loadLimitResumeState(dir, 'UIBuildFactory', 'build-approved-ui-page', flowSteps);
				expect(loaded.stoppedAt).toBe('run-test-factory');
				expect(loaded.hashes?.codeSha256?.startsWith('8caec59fe3fb')).toBe(true);
				expect((loaded.bag['landed-parts'] as Record<string, unknown>).parts).toContain('HubTasksPage');
				// Must pass the REAL strict uiTarget() check used by run-test-factory!
				const verified = uiTarget(loaded.bag);
				expect(verified.codeSha256).toBe(loaded.hashes?.codeSha256);
				expect(Array.isArray((loaded.bag['landed-parts'] as Record<string, unknown>).paths)).toBe(true);
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		}
	});

	test('resumeOutputDir creates a dedicated <run>/resume-<HHMMSS> subfolder so original run-receipt.json is never overwritten', async () => {
		const { resumeOutputDir } = await import(
			'../src/commands/development-tooling/factory-command/factoryRunResume'
		);
		const dir = mkdtempSync(join(tmpdir(), 'ui-resume-dir-'));
		try {
			const out = resumeOutputDir(dir, new Date('2026-12-14T01:22:05Z'));
			expect(out).toBe(join(dir, 'resume-012205'));
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
