import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	RESUME_STATE_FILE,
	isResumableStepFailure,
	loadLimitResumeState,
	resumeOutputDir,
	saveLimitResumeState
} from '../src/commands/development-tooling/factory-command/factoryRunResume';
import {
	buildVisualRepairPrompt,
	checkCoordinatorForbiddenLiterals,
	extractForbiddenFindingsLiterals,
	extractVisualFindings,
	runUiVisualRepairLoop
} from '../src/commands/development-tooling/factory-command/factoryRunUiRepairLoop';
import { collectMissingPageContent } from '../src/commands/development-tooling/factory-command/factoryRunUiPageProof';
import { auditRenderedDomIssues, type RenderedDomSnapshot } from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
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
		costUsd: 0,
		outputs: [] as string[],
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

	it('rebuilds full request fields and requires fresh module-tests when resuming from run-receipt.json without resume-state.json', async () => {
		await withTempDir('resume-from-receipt-', async (outDir) => {
			const planCommit = 'ca58272d2b237a3ea98fd908070c7cf4aaa757b2';
			const planSha256 = '14140b438a3a624cdde5dc7e09010ebf93bd964fff978e69441b932bb42fcd53';
			const round0Code = JSON.stringify({
				files: [{ path: 'packages/reports/src/built/pages/HubHomePage.svelte', content: '<main>v0</main>' }]
			});
			const round3Code = JSON.stringify({
				files: [{ path: 'packages/reports/src/built/pages/HubHomePage.svelte', content: '<main>v3 margin:28px</main>' }]
			});
			writeFileSync(
				join(outDir, 'run-receipt.json'),
				JSON.stringify({
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					status: 'failed',
					stoppedAt: 'test-part-and-eye-review',
					steps: [...FLOW_STEPS.slice(0, 9).map((id) => stepReceipt(id)), stepReceipt('test-part-and-eye-review', 'failed')],
					actions: [
						{ stepId: 'validate-build-request', action: 'receipt:read', request: { item: 'jtkcra', branch: planCommit } },
						{
							stepId: 'prepare-targets-and-judge',
							action: 'target:prepare',
							request: {
								plan: { item: 'jtkcra', name: 'HubHomePage', branch: 'build/jtkcra', from: planCommit, target: 'page' }
							}
						},
						{ stepId: 'run-module-unit-tests', action: 'module-tests:invoke', request: { part: round0Code } },
						{ stepId: 'run-module-unit-tests', action: 'module-tests:invoke', request: { part: round3Code } }
					]
				})
			);
			const loaded = loadLimitResumeState(
				outDir,
				'UIBuildFactory',
				'build-approved-ui-page',
				FLOW_STEPS,
				{ planSha256, planCommit, approvedPlan: { name: 'HubHomePage', kind: 'page' } },
				{ resumeFrom: 'test-part-and-eye-review', coordinatorFindings: 'Fix Primary Mac,Studio Mac spacing' }
			);
			expect(loaded.stoppedAt).toBe('test-part-and-eye-review');
			expect(loaded.needsFreshModuleTests).toBe(true);
			expect(loaded.bag['module-test-result']).toBeUndefined();
			expect(loaded.bag['ui-part-code']).toBe(round3Code);
			expect(loaded.bag.name).toBe('HubHomePage');
			expect(loaded.bag.buildName).toBe('HubHomePage');
			expect(loaded.bag.item).toBe('jtkcra');
			expect(loaded.bag.target).toBe('page');
			expect(loaded.bag['settled-plan']).toBeTruthy();
			expect(loaded.bag['wave-work']).toBeTruthy();
		});
	});

	it('tests every paid repair round including the final round and records post-repair resultError', async () => {
		const calls: string[] = [];
		const bag: Record<string, unknown> = {
			'ui-part-code': JSON.stringify({ files: [{ path: 'HubHomePage.svelte', content: '<main/>' }] })
		};
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: 'Eye review hard check failed (state="populated", part="HubHomePage"): gap=0px',
			bag,
			runStep: async (stepId) => {
				calls.push(stepId);
				if (stepId === 'test-part-and-eye-review') {
					return { failed: true, error: `Eye review failed after ${calls.filter((c) => c === 'code-part').length}` };
				}
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(false);
		expect(res.rounds).toHaveLength(3);
		const codeCount = calls.filter((c) => c === 'code-part').length;
		const modCount = calls.filter((c) => c === 'run-module-unit-tests').length;
		const testCount = calls.filter((c) => c === 'test-part-and-eye-review').length;
		expect(codeCount).toBe(3);
		expect(modCount).toBe(3);
		expect(testCount).toBe(3);
		expect(res.rounds[2].resultError).toContain('Eye review failed after 3');
	});

	it('collectMissingPageContent reports all missing required texts at once', () => {
		const missing = collectMissingPageContent('Home · 2 linked computers', {
			computers: [
				{ id: 'c1', name: 'Primary Mac' },
				{ id: 'c2', name: 'Studio Mac' }
			]
		});
		expect(missing).toEqual(['"Primary Mac"', '"Studio Mac"']);
	});

	it('auditRenderedDomIssues flags comma+letter missing space with Svelte fix hint and allows numbers like 1,234', () => {
		const box = { left: 24, top: 24, right: 224, bottom: 56, width: 200, height: 32 };
		const baseSnap: RenderedDomSnapshot = {
			isShell: false,
			viewport: { width: 1440, height: 900 },
			rootText: 'Home 2 linked computers',
			rootRect: { left: 0, top: 0, right: 1200, bottom: 600, width: 1200, height: 600 },
			firstContentTop: 80,
			h1s: [{ text: 'Home', visible: true }],
			headings: [{ tag: 'h1', text: 'Home', visible: true }],
			cards: [],
			looseIconsOrButtons: 0,
			clippedTexts: [],
			countLabels: [],
			visibleItemCount: 4,
			sectionTexts: [],
			h1Rect: box,
			firstContentRect: { left: 24, top: 80, right: 1124, bottom: 280, width: 1100, height: 200 },
			titleToContentGap: 24
		};
		const bad = auditRenderedDomIssues({
			...baseSnap,
			commaGluedTexts: [{ el: '<span.status-computers>', text: 'Mac,Studio' }]
		});
		expect(bad.some((i) => i.includes('Missing space after comma') && i.includes('Svelte trims whitespace'))).toBe(true);
		const good = auditRenderedDomIssues({ ...baseSnap, commaGluedTexts: [] });
		expect(good.some((i) => i.includes('Missing space after comma'))).toBe(false);
		expect('1,234'.match(/[A-Za-z0-9]+,[A-Za-z][A-Za-z0-9]*/g)).toBeNull();
		expect('Primary Mac,Studio Mac'.match(/[A-Za-z0-9]+,[A-Za-z][A-Za-z0-9]*/g)).toEqual(['Mac,Studio']);
	});

	it('preserves coordinatorFindings across all repair rounds even when stderr= is present and checks forbidden quoted literals before test trip', async () => {
		const findings = [
			'2. Show status once. "built" is green.',
			'4. "to produce the task list" must not appear anywhere.',
			'6. Without a preview picture show no "No screenshot yet".'
		].join('\n');
		const combined = `Coordinator review:\n${findings}\n\nFresh test-part-and-eye-review findings:\nPART_REVIEW_FAILED (step=run-remote exit=1 stderr=UI part remote failed: Missing space after comma)`;
		const extracted = extractVisualFindings(combined);
		expect(extracted).toContain('Coordinator review:');
		expect(extracted).toContain('no "No screenshot yet"');
		expect(extracted).toContain('Missing space after comma');

		expect(extractForbiddenFindingsLiterals(findings)).toEqual([
			'to produce the task list',
			'No screenshot yet'
		]);

		const badCode = JSON.stringify({
			files: [{ path: 'src/pages/ProjectFactoryDetail.svelte', content: '<p>No screenshot yet</p>' }]
		});
		const goodCode = JSON.stringify({
			files: [{ path: 'src/pages/ProjectFactoryDetail.svelte', content: '<p>What runs, in order.</p>' }]
		});
		expect(checkCoordinatorForbiddenLiterals(findings, badCode)[0]).toContain('No screenshot yet');
		expect(checkCoordinatorForbiddenLiterals(findings, goodCode)).toEqual([]);

		// Verify coordinatorFindings persists in EVERY round and forbidden literal stops BEFORE test-part-and-eye-review
		const promptsSeen: string[] = [];
		const stepsCalled: string[] = [];
		const bag: Record<string, unknown> = { 'ui-part-code': badCode };
		const res = await runUiVisualRepairLoop({
			triggerStep: 'test-part-and-eye-review',
			initialError: combined,
			coordinatorFindings: findings,
			bag,
			runStep: async (stepId) => {
				stepsCalled.push(stepId);
				if (stepId === 'code-part') {
					const brief = bag._uiVisualRepair as Parameters<typeof buildVisualRepairPrompt>[0];
					promptsSeen.push(buildVisualRepairPrompt(brief));
					// Round 1 still leaves forbidden literal; Round 2 fixes it
					bag['ui-part-code'] = promptsSeen.length === 1 ? badCode : goodCode;
					return { failed: false };
				}
				return { failed: false };
			}
		});
		expect(res.recovered).toBe(true);
		expect(promptsSeen).toHaveLength(2);
		expect(promptsSeen[0]).toContain('Coordinator review findings (MANDATORY');
		expect(promptsSeen[0]).toContain('no "No screenshot yet"');
		expect(promptsSeen[1]).toContain('Coordinator review findings (MANDATORY');
		expect(promptsSeen[1]).toContain('no "No screenshot yet"');
		// Round 1 was stopped locally right after code-part, BEFORE run-module-unit-tests or test-part-and-eye-review!
		expect(stepsCalled).toEqual(['code-part', 'code-part', 'run-module-unit-tests', 'test-part-and-eye-review']);
	});

	it('passed -> resume -> passed -> resume loads latest run code from nested run-receipt.json, verifies proof hash, and creates sibling output dir', () => {
		const rootDir = mkdtempSync(join(tmpdir(), 'nested-passed-resume-'));
		try {
			const v1Code = JSON.stringify({ files: [{ path: 'packages/reports/src/built/pages/HubRemindersPage.svelte', content: '<main>v1</main>' }] });
			const v2Code = JSON.stringify({ files: [{ path: 'packages/reports/src/built/pages/HubRemindersPage.svelte', content: '<main>v2</main>' }] });
			const v2Sha = createHash('sha256').update(v2Code).digest('hex');
			const planCommit = 'b484985645000000000000000000000000000000';
			const planSha256 = 'a'.repeat(64);

			writeFileSync(
				join(rootDir, 'run-receipt.json'),
				JSON.stringify({
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					status: 'passed',
					steps: FLOW_STEPS.map((id) => stepReceipt(id)),
					actions: [
						{ stepId: 'validate-build-request', action: 'git:verify', request: { branch: planCommit } },
						{
							stepId: 'prepare-targets-and-judge',
							action: 'plan:load',
							request: { plan: { item: 'p840cn', name: 'Reminders', target: 'page', from: planCommit, branch: 'build/p840cn' } }
						},
						{ stepId: 'run-module-unit-tests', action: 'module-tests:invoke', request: { part: v1Code } },
						{ stepId: 'land-wave', action: 'registry:update', request: { parts: ['HubRemindersPage'] } }
					]
				})
			);

			const nestedDir = join(rootDir, 'resume-065839');
			mkdirSync(join(nestedDir, 'proof-artifacts'), { recursive: true });
			writeFileSync(
				join(nestedDir, 'proof-artifacts', 'index.json'),
				JSON.stringify({ entries: [{ codeSha256: v2Sha }] })
			);
			writeFileSync(
				join(nestedDir, 'run-receipt.json'),
				JSON.stringify({
					name: 'UIBuildFactory',
					flow: 'build-approved-ui-page',
					status: 'passed',
					steps: FLOW_STEPS.map((id) => stepReceipt(id)),
					actions: [
						{ stepId: 'run-module-unit-tests', action: 'module-tests:invoke', request: { part: v2Code } },
						{ stepId: 'land-wave', action: 'git:push-branch', request: { branch: 'build/p840cn' } },
						{ stepId: 'land-wave', action: 'registry:update', request: { parts: ['HubRemindersPage'] } }
					]
				})
			);

			const saved = loadLimitResumeState(
				nestedDir,
				'UIBuildFactory',
				'build-approved-ui-page',
				FLOW_STEPS,
				{ planCommit, planSha256 },
				{ resumeFrom: 'test-part-and-eye-review', coordinatorFindings: 'tighten spacing' }
			);
			expect(saved.bag['ui-part-code']).toBe(v2Code);
			expect(saved.hashes?.codeSha256).toBe(v2Sha);
			expect(saved.hashes?.planCommit).toBe(planCommit);
			expect(saved.bag.item).toBe('p840cn');
			expect(saved.stoppedAt).toBe('test-part-and-eye-review');
			expect(saved.resumeReason).toContain('coordinator review');

			const nextDir = resumeOutputDir(nestedDir, new Date('2026-12-14T07:15:00Z'));
			expect(dirname(nextDir)).toBe(rootDir);
			expect(nextDir).toBe(join(rootDir, 'resume-071500'));

			writeFileSync(
				join(nestedDir, 'proof-artifacts', 'index.json'),
				JSON.stringify({ entries: [{ codeSha256: 'f'.repeat(64) }] })
			);
			expect(() =>
				loadLimitResumeState(
					nestedDir,
					'UIBuildFactory',
					'build-approved-ui-page',
					FLOW_STEPS,
					{ planCommit, planSha256 },
					{ resumeFrom: 'test-part-and-eye-review' }
				)
			).toThrow(/does not match receipt proof/);
		} finally {
			rmSync(rootDir, { recursive: true, force: true });
		}
	});
});
