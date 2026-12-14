import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { classifyVisualRepairFailure } from '../src/commands/development-tooling/factory-command/factoryRunUiRepairClassify';
import { runPostTestFactoryStateJudge } from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudge';
import {
	buildStateJudgeBatchPrompt,
	MAX_STATES_PER_JUDGE_CALL,
	planStateJudgeBatches
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateJudgePlan';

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
});
