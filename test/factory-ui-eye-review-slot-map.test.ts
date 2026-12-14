import { expect, test } from 'vitest';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import { buildPaidStepBasePrompt } from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactoryRunStepSpec } from '../src/commands/development-tooling/factory-command/factoryRun.types';

const VAULT_SLOT_MAPS = [
	{
		component: 'packages/reports/src/built/components/VaultRequestCard.svelte',
		containerSelector: 'li.ny-card',
		slots: [
			{ selector: 'span.ny-agent', kind: 'label', source: 'request.agent' },
			{ selector: 'span.ny-badge', kind: 'badge', source: 'request.status', formatter: 'capitalize' },
			{ selector: 'h2.ny-card-title', kind: 'title', source: 'request.taskLabel' },
			{
				selector: 'p.ny-card-scope',
				kind: 'body',
				droppedReason: 'VaultRequestSummary has no description field; scope is shown in .ny-scope-chip'
			},
			{ selector: 'span.ny-scope-chip', kind: 'chip', source: 'request.scope' }
		]
	}
];

const JUDGE_ROWS = [
	{
		part: 'VaultRequestCard',
		target: 'packages/reports/src/built/components/VaultRequestCard.svelte'
	},
	{
		part: 'HubVaultPage',
		target: 'packages/reports/src/built/pages/HubVaultPage.svelte'
	}
];

const STEP_SPEC: FactoryRunStepSpec = {
	id: 'test-part-and-eye-review',
	kind: 'ai',
	outputs: ['part-review-result']
};

const BASE_INPUT = {
	'module-test-result': { ok: true, passed: true, codeSha256: 'a'.repeat(64), planSha256: 'b'.repeat(64) },
	'ui-part-code': '{"files":[]}',
	'judge-rows': JUDGE_ROWS,
	approvedPlan: {
		uiWiring: {
			slotMaps: VAULT_SLOT_MAPS,
			design: [{ viewport: 'desktop', html: '<main><h1>Vault</h1><p class="ny-card-scope">Desc</p></main>' }]
		}
	}
};

test('final judge prompt includes slotMaps with OMIT precedence rule (tested on full paidStepModel prompt, not helper)', async () => {
	let finalPrompt = '';
	const res = await executeTestPartAndEyeReview(BASE_INPUT, {
		'part-tester': async (_action, req) => ({
			ok: true,
			passed: true,
			screenshots: [{ width: 1440, height: 900, sha256: 'c'.repeat(64), path: `part-1/${req.part}.png` }]
		}),
		model: async (req) => {
			finalPrompt = buildPaidStepBasePrompt('UIBuildFactory', STEP_SPEC, req, 'muse-ember-1.1');
			return {
				'part-review-result': {
					ok: true,
					passed: true,
					visualFailures: [],
					results: JUDGE_ROWS.map((r) => ({ ...r, testerPassed: true, eyeReviewPassed: true, passed: true }))
				}
			};
		}
	});
	expect((res['part-review-result'] as { ok?: boolean }).ok).toBe(true);
	expect(finalPrompt).toContain('Precedence rule: the Component Slot Map outranks the approved design picture');
	expect(finalPrompt).toContain(
		'p.ny-card-scope [body]: OMIT (VaultRequestSummary has no description field; scope is shown in .ny-scope-chip)'
	);
	expect(finalPrompt).toContain('"slot-maps"');
	expect(finalPrompt).toContain('"omitted-slots"');
});

test('023020/Vault replay: judge findings ONLY about OMIT slot p.ny-card-scope are waived by plan; non-OMIT defects still fail', async () => {
	let testerCalls = 0;
	const storedTesterResults = JUDGE_ROWS.map((r) => ({
		...r,
		ok: true,
		passed: true,
		screenshots: [{ width: 1440, height: 900, sha256: 'd'.repeat(64), path: `part-stored/${r.part}.png` }]
	}));

	// Case A: 023020/Vault round 0 & 2 judge output — ONLY complains about omitted p.ny-card-scope -> PASSES with waivedFindings + judgeRepeatedFromStoredPictures
	const waivedRun = await executeTestPartAndEyeReview(
		{ ...BASE_INPUT, 'stored-part-tester-results': storedTesterResults },
		{
			'part-tester': async () => {
				testerCalls += 1;
				return { ok: true, passed: true };
			},
			model: async () => ({
				'part-review-result': {
					ok: false,
					passed: false,
					visualFailures: [
						{
							selector: 'p.ny-card-scope',
							reason: 'VaultRequestCard desktop/tablet/phone: missing ny-card-scope description paragraph present in approved design'
						},
						'HubVaultPage desktop/tablet/phone: card grid lacks scope descriptions under each title, unlike approved design'
					],
					results: [
						{
							...JUDGE_ROWS[0],
							testerPassed: true,
							eyeReviewPassed: false,
							passed: false,
							visualFailures: ['missing p.ny-card-scope paragraph']
						},
						{
							...JUDGE_ROWS[1],
							testerPassed: true,
							eyeReviewPassed: false,
							passed: false,
							visualFailures: ['HubVaultPage rendered cards missing approved ny-card-scope section']
						}
					]
				}
			})
		}
	);
	expect(testerCalls).toBe(0);
	const review = waivedRun['part-review-result'] as Record<string, unknown>;
	expect(review.ok).toBe(true);
	expect(review.passed).toBe(true);
	expect(review.judgeRepeatedFromStoredPictures).toBe(true);
	const waived = review.waivedFindings as Array<{ status: string; selector: string; reason: string }>;
	expect(waived.length).toBeGreaterThanOrEqual(2);
	expect(waived.every((w) => w.status === 'waived by plan')).toBe(true);
	expect(waived.every((w) => w.selector === 'p.ny-card-scope')).toBe(true);
	expect(waived[0].reason).toContain('VaultRequestSummary has no description field');

	// Case B: 023020/Vault round 1 judge output — has BOTH omitted ny-card-scope AND real overflow-y:auto defect -> MUST STILL FAIL
	await expect(
		executeTestPartAndEyeReview(
			{ ...BASE_INPUT, 'stored-part-tester-results': storedTesterResults },
			{
				'part-tester': async () => ({ ok: true, passed: true }),
				model: async () => ({
					'part-review-result': {
						ok: false,
						passed: false,
						visualFailures: [
							'VaultRequestCard: missing ny-card-scope paragraph',
							'HubVaultPage: ny-grid overflow-y:auto and max-height calc(100dvh - 200px) can clip content below the fold'
						],
						results: [
							{ ...JUDGE_ROWS[0], testerPassed: true, eyeReviewPassed: false, passed: false, visualFailures: ['missing ny-card-scope'] },
							{
								...JUDGE_ROWS[1],
								testerPassed: true,
								eyeReviewPassed: false,
								passed: false,
								visualFailures: ['ny-grid overflow-y:auto and max-height calc(100dvh - 200px) can clip content below the fold']
							}
						]
					}
				})
			}
		)
	).rejects.toThrow(/overflow-y:auto/);
});
