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

const STORED_TESTER_RESULTS = JUDGE_ROWS.map((r) => ({
	...r,
	ok: true,
	passed: true,
	screenshots: [{ width: 1440, height: 900, sha256: 'd'.repeat(64), path: `part-stored/${r.part}.png` }]
}));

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

test('final judge prompt includes slotMaps with OMIT precedence and structured entry rule', async () => {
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
	expect(finalPrompt).toContain('{ selector, kind: "missing" | "wrong" | "layout" | "text", detail }');
	expect(finalPrompt).toContain('"slot-maps"');
	expect(finalPrompt).toContain('"omitted-slots"');
});

test('023020/Vault passes through structured OMIT entries on repeated judge call with stored pictures', async () => {
	let testerCalls = 0;
	const waivedRun = await executeTestPartAndEyeReview(
		{ ...BASE_INPUT, 'stored-part-tester-results': STORED_TESTER_RESULTS },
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
							kind: 'missing',
							component: 'VaultRequestCard',
							detail: 'missing ny-card-scope description paragraph at desktop/tablet/phone'
						}
					],
					results: [
						{
							...JUDGE_ROWS[0],
							testerPassed: true,
							eyeReviewPassed: false,
							passed: false,
							visualFailures: [
								{
									selector: 'p.ny-card-scope',
									kind: 'missing',
									detail: 'missing p.ny-card-scope paragraph'
								}
							]
						},
						{
							...JUDGE_ROWS[1],
							testerPassed: true,
							eyeReviewPassed: true,
							passed: true,
							visualFailures: []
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
	expect(waived).toHaveLength(2);
	expect(waived.every((w) => w.status === 'waived by plan' && w.selector === 'p.ny-card-scope')).toBe(true);
});

test('strict waiver bad cases: mixed sentence, OMIT layout overlap, wrong component, reason-only retry, and reply.refused all fail', async () => {
	const runWithReply = (replyFactory: () => Record<string, unknown>) => {
		let calls = 0;
		const promise = executeTestPartAndEyeReview(
			{ ...BASE_INPUT, 'stored-part-tester-results': STORED_TESTER_RESULTS },
			{
				'part-tester': async () => ({ ok: true, passed: true }),
				model: async () => {
					calls += 1;
					return replyFactory();
				}
			}
		);
		return { promise, getCalls: () => calls };
	};

	// Bad case 1: mixed free-text sentence mentioning ny-card-scope AND another fault -> NEVER waived
	const mixed = runWithReply(() => ({
		'part-review-result': {
			ok: false,
			passed: false,
			visualFailures: ['p.ny-card-scope missing, Review button also gone'],
			results: [
				{
					...JUDGE_ROWS[0],
					testerPassed: true,
					eyeReviewPassed: false,
					passed: false,
					visualFailures: ['p.ny-card-scope missing, Review button also gone']
				},
				{ ...JUDGE_ROWS[1], testerPassed: true, eyeReviewPassed: true, passed: true }
			]
		}
	}));
	await expect(mixed.promise).rejects.toThrow(/Review button also gone/);
	expect(mixed.getCalls()).toBe(2); // retried once asking for structured entries

	// Bad case 2: OMIT element is present but overlaps (kind: 'layout', not 'missing') -> NEVER waived
	const overlap = runWithReply(() => ({
		'part-review-result': {
			ok: false,
			passed: false,
			visualFailures: [
				{
					selector: 'p.ny-card-scope',
					kind: 'layout',
					component: 'VaultRequestCard',
					detail: 'p.ny-card-scope overlaps badge'
				}
			],
			results: [
				{
					...JUDGE_ROWS[0],
					testerPassed: true,
					eyeReviewPassed: false,
					passed: false,
					visualFailures: [{ selector: 'p.ny-card-scope', kind: 'layout', detail: 'p.ny-card-scope overlaps badge' }]
				},
				{ ...JUDGE_ROWS[1], testerPassed: true, eyeReviewPassed: true, passed: true }
			]
		}
	}));
	await expect(overlap.promise).rejects.toThrow(/overlaps badge/);
	expect(overlap.getCalls()).toBe(1);

	// Bad case 3: right selector (p.ny-card-scope) in ANOTHER component (HubVaultPage, not VaultRequestCard) -> NEVER waived
	const wrongComp = runWithReply(() => ({
		'part-review-result': {
			ok: false,
			passed: false,
			visualFailures: [
				{
					selector: 'p.ny-card-scope',
					kind: 'missing',
					component: 'HubVaultPage',
					detail: 'missing on HubVaultPage'
				}
			],
			results: [
				{ ...JUDGE_ROWS[0], testerPassed: true, eyeReviewPassed: true, passed: true },
				{
					...JUDGE_ROWS[1],
					testerPassed: true,
					eyeReviewPassed: false,
					passed: false,
					visualFailures: [{ selector: 'p.ny-card-scope', kind: 'missing', detail: 'missing on HubVaultPage' }]
				}
			]
		}
	}));
	await expect(wrongComp.promise).rejects.toThrow(/missing on HubVaultPage/);

	// Bad case 4: failed with reason only (no structured entries) -> retries judge once, still fails
	const reasonOnly = runWithReply(() => ({
		'part-review-result': {
			ok: false,
			passed: false,
			reason: 'missing p.ny-card-scope',
			results: [
				{ ...JUDGE_ROWS[0], testerPassed: true, eyeReviewPassed: false, passed: false, reason: 'missing p.ny-card-scope' },
				{ ...JUDGE_ROWS[1], testerPassed: true, eyeReviewPassed: true, passed: true }
			]
		}
	}));
	await expect(reasonOnly.promise).rejects.toThrow(/missing p\.ny-card-scope/);
	expect(reasonOnly.getCalls()).toBe(2);

	// Bad case 5: reply.refused === true ALWAYS stays a refusal even with a structured OMIT entry
	const refused = runWithReply(() => ({
		refused: true,
		'part-review-result': {
			ok: false,
			passed: false,
			visualFailures: [
				{ selector: 'p.ny-card-scope', kind: 'missing', component: 'VaultRequestCard', detail: 'omitted' }
			],
			results: [
				{
					...JUDGE_ROWS[0],
					testerPassed: true,
					eyeReviewPassed: false,
					passed: false,
					visualFailures: [{ selector: 'p.ny-card-scope', kind: 'missing', detail: 'omitted' }]
				},
				{ ...JUDGE_ROWS[1], testerPassed: true, eyeReviewPassed: true, passed: true }
			]
		}
	}));
	await expect(refused.promise).rejects.toThrow(/Eye review refused/);
});
