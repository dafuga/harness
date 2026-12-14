import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { archiveRejectedProofArtifacts } from '../src/commands/development-tooling/factory-command/factoryRunRunnerStateJudge';
import { planStateEntries, resolveCaptureStates } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapturePlan';
import { verifyPageOwnedSkipsCaptured } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { selectTargetStates } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCaptureReuse';
import { classifyVisualRepairFailure } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairClassify';
import { runPostTestFactoryStateJudge } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudge';
import {
	buildStateJudgeBatchPrompt,
	MAX_STATES_PER_JUDGE_CALL,
	planStateJudgeBatches
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';
import {
	classifyDuplicateAlias,
	detectMissingStateSignalPlanFault,
	isHostOwnedCloseOrExpectedReturn
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgeClassify';

const ROOT = process.cwd();

const CALIBRATION_BUILDS = {
	feedback: join(ROOT, 'output/ember/opus/builds/060811/FeedbackWidget/resume-062624'),
	chief: join(ROOT, 'output/ember/opus/builds/063828/ChiefOfStaffWidget'),
	settings: join(ROOT, 'output/ember/opus/builds/061315/Settings/resume-062329'),
	compDetail: join(ROOT, 'output/ember/opus/builds/064802/ProjectComponentDetail')
};

function loadPlan(dir: string) {
	const p = join(dir, 'ui-wiring.json');
	return existsSync(p) ? { uiWiring: JSON.parse(readFileSync(p, 'utf8')) } : undefined;
}

describe('post-run-test-factory multi-state eye judge', () => {
	it('plans <=4 states per call, deduplicates identical sha256s, and includes cropped & sent==populated alerts on stored builds', () => {
		if (!existsSync(join(CALIBRATION_BUILDS.feedback, 'proof-artifacts/index.json'))) return;

		// 1. FeedbackWidget resume-062624: 11 states total, populated already reviewed -> 10 states in 3 batches (4+4+2)
		const fbPlan = planStateJudgeBatches({
			outDir: CALIBRATION_BUILDS.feedback,
			alreadyReviewed: new Set(['FeedbackWidget::populated'])
		});
		expect(fbPlan.allCapturedStates).toHaveLength(11);
		expect(fbPlan.batches.map((b) => b.states.length)).toEqual([4, 4, 2]);
		expect(fbPlan.batches.every((b) => b.states.length <= MAX_STATES_PER_JUDGE_CALL)).toBe(true);
		const fbDups = fbPlan.batches.flatMap((b) => b.duplicateAliases);
		expect(fbDups.length).toBeGreaterThanOrEqual(6); // escapeCloses==closed (3) + reset==open (3)
		const croppedBatch = fbPlan.batches.find((b) => b.states.some((s) => s.state === 'cropped'));
		expect(croppedBatch).toBeDefined();
		expect(croppedBatch!.images.filter((i) => i.state === 'cropped').map((i) => i.viewport)).toEqual([
			'desktop',
			'tablet',
			'phone'
		]);

		// 2. ChiefOfStaffWidget 063828: surfaces sent == populated pixel-identical aliases right in the prompt
		const cosPlan = planStateJudgeBatches({
			outDir: CALIBRATION_BUILDS.chief,
			alreadyReviewed: new Set(['ChiefOfStaffWidget::populated'])
		});
		expect(cosPlan.batches.map((b) => b.states.length)).toEqual([4, 4, 2]);
		const cosSentBatch = cosPlan.batches.find((b) => b.states.some((s) => s.state === 'sent'));
		expect(cosSentBatch).toBeDefined();
		expect(
			cosSentBatch!.duplicateAliases.some(
				(d) => d.state === 'sent' && d.identicalTo.includes('ChiefOfStaffWidget/populated/')
			)
		).toBe(true);
		const cosPrompt = buildStateJudgeBatchPrompt({
			batch: cosSentBatch!,
			states: loadPlan(CALIBRATION_BUILDS.chief)?.uiWiring?.states,
			slotMaps: loadPlan(CALIBRATION_BUILDS.chief)?.uiWiring?.slotMaps
		});
		expect(cosPrompt).toContain('PIXEL-IDENTICAL SCREENSHOTS');
		expect(cosPrompt).toContain('state="sent"');
		expect(cosPrompt).toContain('ChiefOfStaffWidget/populated/');

		// 3. Settings & ProjectComponentDetail: 3 states total -> 1 single batch of 2 unreviewed states (6 images)
		const setPlan = planStateJudgeBatches({
			outDir: CALIBRATION_BUILDS.settings,
			alreadyReviewed: new Set(['HubSettingsPage::populated'])
		});
		expect(setPlan.batches).toHaveLength(1);
		expect(setPlan.batches[0].images).toHaveLength(6);

		const compPlan = planStateJudgeBatches({
			outDir: CALIBRATION_BUILDS.compDetail,
			alreadyReviewed: new Set(['ProjectComponentDetail::populated'])
		});
		expect(compPlan.batches).toHaveLength(1);
		expect(compPlan.batches[0].images).toHaveLength(6);
	});

	it('runs batches strictly sequentially, persists judgeImageProof per batch, and feeds failures with state+viewport into visual-repair', async () => {
		if (!existsSync(join(CALIBRATION_BUILDS.feedback, 'proof-artifacts/index.json'))) return;
		let active = 0;
		let maxActive = 0;
		const res = await runPostTestFactoryStateJudge({
			outDir: CALIBRATION_BUILDS.feedback,
			approvedPlan: loadPlan(CALIBRATION_BUILDS.feedback),
			priorReceipts: [
				{
					stepId: 'test-part-and-eye-review',
					status: 'passed',
					attempts: 1,
					costUsd: 0.01,
					outputs: [],
					judgeImageProof: {
						model: 'muse-ember-1.1',
						imageCount: 1,
						images: [
							{
								path: 'populated.png',
								sha256: 'a'.repeat(64),
								width: 1440,
								height: 900,
								viewport: 'desktop',
								kind: 'viewport',
								part: 'FeedbackWidget',
								state: 'populated'
							}
						],
						visibleDetails: ['Feedback']
					}
				}
			],
			callModel: async (_req, batch) => {
				active += 1;
				maxActive = Math.max(maxActive, active);
				await new Promise((r) => setTimeout(r, 5));
				active -= 1;
				const hasCropped = batch.states.some((s) => s.state === 'cropped');
				return {
					model: hasCropped ? 'gemini-4-hydrogen' : 'muse-ember-1.1',
					...(hasCropped ? { fallbackReason: 'Ember 503' } : {}),
					costUsd: 0.02,
					data: {
						eyeReviewPassed: !hasCropped,
						reviewedStates: batch.states.map((s) => s.state),
						visibleDetails: batch.images.map((i) => `${i.part} ${i.state} ${i.viewport}`),
						visualFailures: hasCropped
							? [
									{
										part: 'FeedbackWidget',
										state: 'cropped',
										viewport: 'phone',
										selector: '.shot img',
										kind: 'layout',
										detail: 'Cropped preview is cut off at phone width'
									}
								]
							: []
					}
				};
			}
		});
		expect(maxActive).toBe(1);
		expect(res.proofs).toHaveLength(3);
		expect(res.proofs.some((p) => p.fallbackReason === 'Ember 503')).toBe(true);
		expect(res.passed).toBe(false);
		expect(res.error).toContain('state="cropped", viewport=phone');
		expect(classifyVisualRepairFailure(res.error!).kind).toBe('visual-repair');
	});

	it('fails closed when any captured state is omitted from reviewedStates', async () => {
		if (!existsSync(join(CALIBRATION_BUILDS.settings, 'proof-artifacts/index.json'))) return;
		const res = await runPostTestFactoryStateJudge({
			outDir: CALIBRATION_BUILDS.settings,
			approvedPlan: loadPlan(CALIBRATION_BUILDS.settings),
			callModel: async (_req, batch) => ({
				model: 'muse-ember-1.1',
				costUsd: 0.01,
				data: {
					eyeReviewPassed: true,
					reviewedStates: [batch.states[0].state], // omits remaining states!
					visibleDetails: ['Settings page'],
					visualFailures: []
				}
			})
		});
		expect(res.passed).toBe(false);
		expect(res.error).toContain('did not review all states');
		expect(res.error).toContain('Unreviewed captured states remain');
	});

	it('distinguishes (a) host-owned close/expected return, (b) missing state-signal plan fault (non-blocking warning), and (c) builder fault (blocks)', async () => {
		if (!existsSync(join(CALIBRATION_BUILDS.chief, 'proof-artifacts/index.json'))) return;
		const cosPlan = loadPlan(CALIBRATION_BUILDS.chief)!;
		const fbPlan = loadPlan(CALIBRATION_BUILDS.feedback)!;

		// (a) Host-owned close (ChiefOfStaffWidget escapeCloses calls close() prop without expectClosedAfter) & FeedbackWidget reset==open -> expected-same
		const cosEsc = cosPlan.uiWiring.states.find((s: { name: string }) => s.name === 'escapeCloses');
		expect(isHostOwnedCloseOrExpectedReturn(cosEsc)).toMatch(/host-owned close/);
		expect(
			classifyDuplicateAlias(
				{ part: 'FeedbackWidget', state: 'reset', viewport: 'desktop', sha256: 'x', identicalTo: 'FeedbackWidget/open/desktop' },
				fbPlan.uiWiring.states
			).kind
		).toBe('expected-same');

		// (b) Plan fault (ChiefOfStaffWidget error has no error/errorMessage/status prop) -> plan-fault, non-blocking warning
		const cosErr = cosPlan.uiWiring.states.find((s: { name: string }) => s.name === 'error');
		expect(detectMissingStateSignalPlanFault(cosErr)).toMatch(/no error\/errorMessage/);

		// (c) Builder fault (ChiefOfStaffWidget sent ran fill+sendChiefMessage yet pixels equal populated) -> builder-fault
		expect(
			classifyDuplicateAlias(
				{ part: 'ChiefOfStaffWidget', state: 'sent', viewport: 'desktop', sha256: 'y', identicalTo: 'ChiefOfStaffWidget/populated/desktop' },
				cosPlan.uiWiring.states
			).kind
		).toBe('builder-fault');

		// End-to-end: if judge ONLY complains about (a) escapeCloses and (b) error, build PASSES with planWarnings (0 repair rounds);
		// if judge complains about (c) sent, build FAILS (blocks).
		const nonBlockingRes = await runPostTestFactoryStateJudge({
			outDir: CALIBRATION_BUILDS.chief,
			approvedPlan: cosPlan,
			priorReceipts: [],
			callModel: async (_req, batch) => {
				const vf: Array<{ part: string; state: string; viewport: string; selector: string; kind: 'wrong' | 'missing'; detail: string }> = [];
				if (batch.states.some((s) => s.state === 'escapeCloses')) {
					vf.push({ part: 'ChiefOfStaffWidget', state: 'escapeCloses', viewport: 'phone', selector: '.cos-widget', kind: 'wrong', detail: 'Still open' });
				}
				if (batch.states.some((s) => s.state === 'error')) {
					vf.push({ part: 'ChiefOfStaffWidget', state: 'error', viewport: 'desktop', selector: '.cos-messages', kind: 'missing', detail: 'No error text' });
				}
				return {
					model: 'muse-ember-1.1',
					costUsd: 0.01,
					data: {
						eyeReviewPassed: vf.length === 0,
						reviewedStates: batch.states.map((s) => s.state),
						visibleDetails: batch.images.map((i) => `${i.part} ${i.state}`),
						visualFailures: vf
					}
				};
			}
		});
		expect(nonBlockingRes.passed).toBe(true);
		expect(nonBlockingRes.failures).toEqual([]);
		expect(nonBlockingRes.planWarnings.some((w) => w.includes('state="error"'))).toBe(true);
		expect(nonBlockingRes.planWarnings.some((w) => w.includes('state="loading"'))).toBe(true);

		const blockingRes = await runPostTestFactoryStateJudge({
			outDir: CALIBRATION_BUILDS.chief,
			approvedPlan: cosPlan,
			priorReceipts: [],
			callModel: async (_req, batch) => {
				const hasSent = batch.states.some((s) => s.state === 'sent');
				return {
					model: 'muse-ember-1.1',
					costUsd: 0.01,
					data: {
						eyeReviewPassed: !hasSent,
						reviewedStates: batch.states.map((s) => s.state),
						visibleDetails: batch.images.map((i) => `${i.part} ${i.state}`),
						visualFailures: hasSent
							? [{ part: 'ChiefOfStaffWidget', state: 'sent', viewport: 'desktop', selector: '.cos-messages', kind: 'missing', detail: 'Silent success: identical to populated' }]
							: []
					}
				};
			}
		});
		expect(blockingRes.passed).toBe(false);
		expect(blockingRes.error).toContain('state="sent", viewport=desktop');
	});

	it('NeedsYouAnswer 070136/resume-073514 regression: skips page-owned/identical child states for AskAnswerForm and archives rejected proof-artifacts so retries publish cleanly', () => {
		const nyWiringPath = join(ROOT, 'output/ember/opus/builds/070136/NeedsYouAnswer/resume-073514/ui-wiring.json');
		if (existsSync(nyWiringPath)) {
			const plan = JSON.parse(readFileSync(nyWiringPath, 'utf8'));
			const targets = [
				{ part: 'HubNeedsYouAnswerPage', path: 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte' },
				{ part: 'AskAnswerForm', path: 'packages/reports/src/built/components/AskAnswerForm.svelte' }
			];
			const entries = planStateEntries(plan);
			const states = resolveCaptureStates({ targets, plan } as Parameters<typeof resolveCaptureStates>[0]);
			const { applicableByTarget, skippedStates } = selectTargetStates(
				{ targets, plan } as Parameters<typeof selectTargetStates>[0],
				{ outDir: '', codeSha256: '', planSha256: '', buildId: '', projectId: '', notBefore: new Date() },
				states,
				entries,
				new Set()
			);
			expect(applicableByTarget.get('HubNeedsYouAnswerPage')).toHaveLength(10);
			expect(applicableByTarget.get('AskAnswerForm')).toEqual(['populated']);
			expect(skippedStates.filter((s) => s.targetId === 'AskAnswerForm')).toHaveLength(9);
		}

		// Archiving rejected proof-artifacts clears the path for retry without touching passed proofs
		const dir = mkdtempSync(join(tmpdir(), 'harness-rejected-proof-'));
		try {
			const proofDir = join(dir, 'proof-artifacts');
			mkdirSync(proofDir, { recursive: true });
			writeFileSync(join(proofDir, 'index.json'), '{"buildId":"attempt-1"}\n');
			const arch1 = archiveRejectedProofArtifacts(dir);
			expect(arch1).toBe(join(dir, 'proof-artifacts-rejected-1'));
			expect(existsSync(proofDir)).toBe(false);
			expect(existsSync(join(arch1!, 'index.json'))).toBe(true);

			mkdirSync(proofDir, { recursive: true });
			writeFileSync(join(proofDir, 'index.json'), '{"buildId":"attempt-2"}\n');
			const arch2 = archiveRejectedProofArtifacts(dir);
			expect(arch2).toBe(join(dir, 'proof-artifacts-rejected-2'));
			expect(existsSync(join(arch2!, 'index.json'))).toBe(true);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}

		// Safeguard: skipping a child state as page-owned fails loudly if the page target did not capture all 3 viewports for that state
		const pagePath = 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
		const childPath = 'packages/reports/src/built/components/AskAnswerForm.svelte';
		const skipInput = {
			targets: [
				{ part: 'HubNeedsYouAnswerPage', path: pagePath },
				{ part: 'AskAnswerForm', path: childPath }
			]
		} as Parameters<typeof verifyPageOwnedSkipsCaptured>[0];
		const skipped = [
			{
				targetId: 'AskAnswerForm',
				target: childPath,
				state: 'sentDirect',
				reason: 'state owned by page (no child-distinct reach or fixtureProps)' as const
			}
		];
		const makeEntry = (viewport: string) => ({
			targetKind: 'page' as const,
			targetId: 'HubNeedsYouAnswerPage',
			target: pagePath,
			state: 'sentDirect',
			viewport,
			width: 1440,
			height: 900,
			path: `proof-artifacts/HubNeedsYouAnswerPage/sentDirect/${viewport}.png`,
			sha256: 'a'.repeat(64),
			bytes: 100,
			capturedAt: new Date().toISOString(),
			capturedHost: 'test-host',
			buildId: 'b1',
			projectId: 'p1',
			codeSha256: 'c'.repeat(64),
			planSha256: 'd'.repeat(64)
		});
		// Missing state on page -> fails loudly
		expect(() =>
			verifyPageOwnedSkipsCaptured(skipInput, { indexPath: 'proof-artifacts/index.json', entries: [] }, skipped)
		).toThrow(/Child AskAnswerForm skipped state "sentDirect" as page-owned, but no page target captured all 3 viewports/);
		// Partial viewports (2 of 3) on page -> fails loudly
		expect(() =>
			verifyPageOwnedSkipsCaptured(
				skipInput,
				{ indexPath: 'proof-artifacts/index.json', entries: [makeEntry('desktop'), makeEntry('tablet')] },
				skipped
			)
		).toThrow(/Child AskAnswerForm skipped state "sentDirect" as page-owned, but no page target captured all 3 viewports/);
		// All 3 viewports on page -> passes
		expect(() =>
			verifyPageOwnedSkipsCaptured(
				skipInput,
				{
					indexPath: 'proof-artifacts/index.json',
					entries: [makeEntry('desktop'), makeEntry('tablet'), makeEntry('phone')]
				},
				skipped
			)
		).not.toThrow();
	});
});
