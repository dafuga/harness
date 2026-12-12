import { expect, test, vi } from 'vitest';
import { executeTestPartAndEyeReview as review } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import { runFactoryRunStep } from '../src/commands/development-tooling/factory-command/factoryRunStep';

const privateText = 'PRIVATE/path/to/file.png';
const rows = ['one', 'two'].map((part) => ({ part, target: privateText + part }));
const results = rows.map((row) => ({ ...row, testerPassed: true, eyeReviewPassed: true }));
const passing = { passed: true, results, visualFailures: [] };
const input = {
	'module-test-result': { ok: true },
	'ui-part-code': privateText,
	'judge-rows': rows
};
const wrap = (value: unknown) => ({ 'part-review-result': value });
const prefix = 'Eye review did not pass: ';
const layout = { checkId: 'R1.layout', reason: 'clipped' };
const color = { checkId: 'R2.color', reason: 'incorrect' };

async function run(reply: unknown, tester = true) {
	const tally = { costUsd: 0, paidCalls: 0, modelCalls: 0, actions: [] };
	const sleep = vi.fn(async () => {});
	const result = await runFactoryRunStep({
		input,
		sleep,
		loaded: {
			fn: review as Parameters<typeof runFactoryRunStep>[0]['loaded']['fn'],
			model: { reply },
			actions: { 'part-tester:run': { reply: { ok: tester } } }
		},
		deps: {
			step: {
				id: 'test-part-and-eye-review',
				kind: 'ai',
				outsideActions: ['part-tester:run'],
				retries: { maxAttempts: 3 },
				ai: {
					modelLadder: [
						{ model: 'first', effort: 'medium' },
						{ model: 'second', effort: 'medium' }
					]
				}
			},
			mock: true,
			tally,
			paidModel: async () => {
				throw new Error('unexpected provider');
			},
			outsideAdapter: async () => {
				throw new Error('unexpected tester');
			}
		}
	});
	expect(sleep).not.toHaveBeenCalled();
	expect(tally.modelCalls).toBe(tester ? 1 : 0);
	expect(tally.actions).toHaveLength(tester ? 2 : 1);
	return result;
}

async function refused(reply: unknown, detail: string) {
	const { receipt, outputs } = await run(reply);
	const error = prefix + detail;
	expect(outputs).toEqual({});
	expect(receipt).toMatchObject({
		status: 'failed',
		attempts: 1,
		outputs: [],
		errorCode: 'PART_REVIEW_FAILED',
		error,
		rungHistory: [{ status: 'failed', rungIndex: 0, error }]
	});
	expect(JSON.stringify(receipt)).not.toMatch(/PRIVATE|\.png|data:image/);
	expect(error.length).toBeLessThan(512);
}

test('retains the requested row order on both step and rung, independent of result order', async () => {
	const failed = { ...passing, passed: false, issues: [] };
	await refused(
		wrap({ ...failed, results: [{ ...results[1], eyeReviewPassed: false }, results[0]] }),
		'review_failed, R2'
	);
	await refused(
		wrap({ ...failed, visualFailures: [privateText, 'R2.structure', 'R1.layout', 'R3.color'] }),
		'review_failed, R1.layout, R2.structure'
	);
	await refused(
		wrap({
			...passing,
			passed: false,
			results: [...results].reverse(),
			issues: [color, layout],
			summary: privateText,
			visualFailures: [privateText]
		}),
		'R1.layout=clipped, R2.color=incorrect'
	);
});

test('missing results retain validated issues without supplying a verdict', async () => {
	await refused(wrap({ passed: false, issues: [layout] }), 'missing_results, R1.layout=clipped');
});

test('a positive overall and row verdict cannot override a reported failure', async () => {
	await refused(wrap({ ...passing, issues: [layout] }), 'R1.layout=clipped');
});

test.each([
	['missing_review', {}],
	['invalid_review', wrap('PRIVATE')],
	['refused', { refused: true, reason: privateText }],
	['refused', wrap({ ...passing, refused: true, reason: privateText })],
	['missing_results', wrap({ ok: false })],
	['missing_results', wrap({ passed: true, results: [] })],
	['invalid_results', wrap({ ...passing, results: privateText })],
	['invalid_results', wrap({ ...passing, results: [null] })],
	['invalid_coverage', wrap({ ...passing, results: [results[0], results[0]] })],
	[
		'invalid_coverage',
		wrap({ ...passing, results: [results[0], { ...results[1], part: privateText }] })
	],
	['invalid_coverage', wrap({ ...passing, results: results.slice(0, 1) })],
	['visual_failures', wrap({ ...passing, visualFailures: [privateText] })],
	['invalid_review', wrap({ ...passing, visualFailures: privateText })],
	['review_failed', wrap({ ...passing, ok: false })],
	['review_failed', wrap({ ...passing, passed: false, issues: [] })]
] as const)('preserves terminal %s without inventing a check %#', async (category, reply) => {
	await refused(reply, category);
});

test.each([
	{ testerPassed: false },
	{ eyeReviewPassed: false },
	{ eyeReviewPassed: undefined },
	{ passed: false },
	{ ok: false },
	{ refused: true }
])('never promotes a nonpassing row %#', async (patch) => {
	await refused(
		wrap({ ...passing, results: [{ ...results[1], ...patch }, results[0]] }),
		'row_failed, R2'
	);
});

test.each(
	[
		null,
		privateText,
		[null],
		[{}],
		[{ ...layout, extra: privateText }],
		[{ ...layout, checkId: 'R01.layout' }],
		[{ ...layout, checkId: 'R3.layout' }],
		[{ ...layout, checkId: 'R1.app' }],
		[{ ...layout, checkId: 'R1.layout\n' }],
		[{ ...layout, checkId: privateText.repeat(5000) }],
		[{ ...layout, reason: 'data:image/png;base64,PRIVATE' }],
		[{ ...layout, reason: 'missing\n' }],
		[{ ...layout, reason: ['missing'] }],
		Array(17).fill(layout)
	].map((issues) => ({ issues }))
)('rejects invalid issues without copying them %#', async ({ issues }) => {
	await refused(wrap({ ...passing, issues }), 'invalid_issues');
});

test('one unknown issue cannot erase a second verified issue', async () => {
	await refused(
		wrap({ ...passing, issues: [{ ...color, reason: privateText }, layout] }),
		'invalid_issues, R1.layout=clipped'
	);
});

test('allows all sixteen fixed checks and six reasons within the receipt bound', async () => {
	const labels = 'layout content typography color spacing visibility actions structure'.split(' ');
	const reasons = 'missing incorrect clipped overlap duplicate unexpected'.split(' ');
	const issues = rows.flatMap((_, i) =>
		labels.map((label, j) => ({ checkId: 'R' + (i + 1) + '.' + label, reason: reasons[j % 6] }))
	);
	await refused(
		wrap({ ...passing, issues }),
		issues.map(({ checkId, reason }) => checkId + '=' + reason).join(', ')
	);
});

test('preserves ordinary success, legacy output and explicit mock substitution', async () => {
	for (const review of [passing, { ...passing, issues: [] }])
		expect((await run(wrap(review))).outputs).toEqual(wrap(review));
	const template = { ...results[0], part: '{{part}}', target: '{{target}}' };
	const model = async () => wrap({ ...passing, results: [template], eyeReview: {} });
	const deps = { model, 'part-tester': async () => ({ ok: true }) };
	await expect(review(input, deps)).rejects.toMatchObject({ code: 'PART_REVIEW_FAILED' });
	const expanded = await review({ ...input, 'validated-request': { mock: true } }, deps);
	expect(expanded).toMatchObject(wrap({ results }));
});

test('a failed tester stops before the reviewer', async () => {
	const { receipt } = await run(wrap(passing), false);
	expect(receipt).toMatchObject({ status: 'failed', errorCode: 'PART_REVIEW_FAILED', attempts: 1 });
});

test('explicit refusal retains only independently verified checks', async () => {
	await refused(
		{ refused: true, reason: privateText, ...wrap({ issues: [color] }) },
		'refused, R2.color=incorrect'
	);
});

test('missing or malformed evidence never becomes a passing mock', async () => {
	const deps = {
		model: vi.fn(async () =>
			wrap({
				...passing,
				issues: [layout],
				results: [{ ...results[0], part: '{{part}}', target: '{{target}}' }],
				eyeReview: {}
			})
		),
		'part-tester': vi.fn(async () => ({ ok: true }))
	};
	await expect(
		review({ ...input, 'module-test-result': { passed: false } }, deps)
	).rejects.toMatchObject({ code: 'MODULE_UNIT_TESTS_FAILED' });
	expect(deps['part-tester']).not.toHaveBeenCalled();
	expect(deps.model).not.toHaveBeenCalled();
	await expect(
		review({ ...input, 'validated-request': { mock: true } }, deps)
	).rejects.toMatchObject({ code: 'PART_REVIEW_FAILED', message: prefix + 'R1.layout=clipped' });
	expect(deps.model).toHaveBeenCalledTimes(1);
});
