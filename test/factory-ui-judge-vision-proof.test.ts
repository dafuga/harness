import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { paidStepModel } from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { museExecArgs } from '../src/commands/development-tooling/factory-command/factoryRunMuseReply';
import {
	buildJudgeVisionPromptSection,
	collectJudgeImagesFromFacts,
	extractJudgeImageProof,
	validateEyeReviewStepReceipt,
	verifyJudgeVisionProof
} from '../src/commands/development-tooling/factory-command/factoryRunUiJudgeImages';

// Minimal valid 1x1 PNG
const TINY_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);
const TINY_SHA = createHash('sha256').update(TINY_PNG).digest('hex');

function makePaidCtx(caller: (req: any) => Promise<any>) {
	return {
		spec: { name: 'UIBuildFactory' } as any,
		caller,
		ledger: { reserve: () => 0, settle: () => {}, release: () => {} } as any,
		tally: { paidCalls: 0, costUsd: 0, tokens: {} } as any
	};
}

describe('eye-review judge vision attachment and fail-closed proof', () => {
	it('fails closed (EYE_REVIEW_NO_IMAGES) when 0 screenshots are present', async () => {
		let called = false;
		const model = paidStepModel(
			makePaidCtx(async () => {
				called = true;
				return { model: 'muse-ember-1.1', costUsd: 0, data: { 'part-review-result': { passed: true } } };
			}),
			{ id: 'test-part-and-eye-review', outputs: ['part-review-result'], kind: 'ai' } as any,
			{ model: 'muse-ember-1.1', effort: 'medium' }
		);
		await expect(
			model({
				prompt: 'Judge the page.',
				facts: { 'part-tester-results': [{ part: 'HubSettingsPage', screenshots: [] }] }
			})
		).rejects.toThrow(/EYE_REVIEW_NO_IMAGES/);
		expect(called).toBe(false);
	});

	it('attaches fullPagePath images, passes --image args for muse, fails closed on blind reply, and records judgeImageProof on valid reply', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'judge-vision-test-'));
		try {
			const full1440 = join(dir, '1440-full.png');
			const vp1440 = join(dir, '1440.png');
			const vp390 = join(dir, '390.png');
			const full390 = join(dir, '390-full.png');
			writeFileSync(full1440, TINY_PNG);
			writeFileSync(vp1440, TINY_PNG);
			writeFileSync(vp390, TINY_PNG);
			writeFileSync(full390, TINY_PNG);

			const facts = {
				'part-tester-results': [
					{
						part: 'FeedbackWidget',
						domAudit: {
							visibleTexts: ['Send feedback', 'Screenshot attached'],
							layoutHints: ['Phone dialog hint at 390x844: required input <textarea#note> extends below visible area']
						},
						screenshots: [
							{ viewport: 'desktop', width: 1440, height: 900, path: vp1440, sha256: TINY_SHA, fullPagePath: full1440, fullPageSha256: TINY_SHA, fullPageHeight: 900 },
							{ viewport: 'phone', width: 390, height: 844, path: vp390, sha256: TINY_SHA, fullPagePath: full390, fullPageSha256: TINY_SHA, fullPageHeight: 1120 }
						]
					}
				]
			};

			// 1. museExecArgs includes repeatable --image flags
			const collected = collectJudgeImagesFromFacts(facts);
			expect(collected.imagePaths).toEqual([full1440, vp1440, full390, vp390]);
			const args = museExecArgs('muse-ember-1.1', 'medium', '/tmp/p.txt', collected.imagePaths);
			expect(args.filter((a) => a === '--image').length).toBe(4);

			// 2. Prompt includes layout hints and concrete fault examples
			const section = buildJudgeVisionPromptSection(collected.images, collected.layoutHints);
			expect(section).toContain('Phone dialog hint');
			expect(section).toContain('blank vertical void on phone');
			expect(section).toContain('visibleDetails');

			// 3. Blind judge (no visibleDetails or unrelated visibleDetails) FAILS CLOSED
			const blindModel = paidStepModel(
				makePaidCtx(async () => ({
					model: 'muse-ember-1.1',
					costUsd: 0,
					data: { 'part-review-result': { passed: true, visibleDetails: ['Unrelated banana rocket'] } }
				})),
				{ id: 'test-part-and-eye-review', outputs: ['part-review-result'], kind: 'ai' } as any,
				{ model: 'muse-ember-1.1', effort: 'medium' }
			);
			await expect(blindModel({ prompt: 'Judge.', facts })).rejects.toThrow(/EYE_REVIEW_BLIND_JUDGE/);

			// 4. Sighted judge receives imagePaths and gets judgeImageProof attached to part-review-result
			let receivedImagePaths: readonly string[] | undefined;
			const sightedModel = paidStepModel(
				makePaidCtx(async (req) => {
					receivedImagePaths = req.imagePaths;
					return {
						model: 'muse-ember-1.1',
						costUsd: 0,
						data: {
							'part-review-result': {
								passed: true,
								visibleDetails: ['Heading "Send feedback" and pill "Screenshot attached" visible']
							}
						}
					};
				}),
				{ id: 'test-part-and-eye-review', outputs: ['part-review-result'], kind: 'ai' } as any,
				{ model: 'muse-ember-1.1', effort: 'medium' }
			);
			const res = (await sightedModel({ prompt: 'Judge.', facts })) as any;
			expect(receivedImagePaths).toEqual([full1440, vp1440, full390, vp390]);
			expect(res['part-review-result'].judgeImageProof).toMatchObject({
				model: 'muse-ember-1.1',
				imageCount: 4
			});
			expect(res['part-review-result'].judgeImageProof.images[0].sha256).toBe(TINY_SHA);

			// Receipt validation: passed eye review without judgeImageProof = INVALID; with proof = VALID
			expect(
				validateEyeReviewStepReceipt({ stepId: 'test-part-and-eye-review', status: 'passed', outputs: ['part-review-result'] }).ok
			).toBe(false);
			const extracted = extractJudgeImageProof(res);
			expect(extracted?.visibleDetails.length).toBe(1);
			expect(
				validateEyeReviewStepReceipt({
					stepId: 'test-part-and-eye-review',
					status: 'passed',
					outputs: ['part-review-result'],
					judgeImageProof: extracted
				}).ok
			).toBe(true);

			// Direct unit test for verifyJudgeVisionProof empty visibleDetails
			expect(() =>
				verifyJudgeVisionProof({ model: 'gemini-4-hydrogen', images: collected.images, data: { passed: true }, knownTexts: ['feedback'] })
			).toThrow(/EYE_REVIEW_BLIND_JUDGE/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
