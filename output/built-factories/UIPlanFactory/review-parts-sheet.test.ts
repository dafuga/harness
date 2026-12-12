import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import {
	loadRunStep,
	readRunSpec,
	stepFields
} from '../../../src/commands/development-tooling/factory-command/factoryRunLoad';
import { executeReviewPartsSheet } from './steps/review-parts-sheet/review-parts-sheet';
import inputs from './plan-ui-mock.inputs.json';
import cropSamples from './steps/review-crops/samples.json';

const id = 'review-parts-sheet';
const verdict = 'parts sheet review verdict';
const feedback = 'completeness and accuracy feedback';
const checked = 'vision-checked crops';
const part = {
	id: 'header',
	artboardId: 'desktop',
	batchId: 'batch-1',
	status: 'pass',
	issues: []
};
const crop = { category: 'WRONG_CROP', partId: part.id };
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const input = {
	'routing decision: normal, mock, or shared-only': 'normal',
	'generated parts sheet': { png },
	'plan.txt': 'Private plan',
	'plan.md': 'Private table',
	[checked]: [part]
};
const failure = (details: unknown) => ({ [verdict]: 'FAIL', [feedback]: JSON.stringify(details) });
const message = (issues: unknown[]) => JSON.stringify({ reason: 'PARTS_SHEET_REJECTED', issues });
function review(reply: Record<string, unknown>, crops: unknown[] = [part]) {
	return executeReviewPartsSheet(
		{ ...input, [checked]: crops },
		{
			'ai.call': async () => {
				throw Error('unexpected provider');
			},
			tools: {},
			model: async () => reply
		}
	);
}

test('the compiled reviewer requests categorized issues inside the existing string schema', async () => {
	const step = readRunSpec(process.cwd(), 'UIPlanFactory').steps.find((s) => s.id === id)!;
	const loaded = await loadRunStep('output/built-factories/UIPlanFactory/steps', step);
	const { schema } = stepFields(step.outputs!, 'synthetic', loaded.model?.reply);
	expect(schema.safeParse({ [verdict]: 'FAIL', [feedback]: [crop] }).success).toBe(false);
	let prompt = '';
	const result = loaded.fn(input, {
		model: async (request: { prompt: string; facts: Record<string, unknown> }) => {
			prompt = request.prompt;
			expect(request.facts[checked]).toEqual([part]);
			expect(request.facts['generated parts sheet']).toEqual({ png });
			return schema.parse(failure([crop]));
		}
	});
	await expect(result).rejects.toMatchObject({ code: 'AI_VALIDATION_FAILED' });
	for (const field of [
		'JSON',
		'category',
		'partId',
		'WRONG_CROP',
		'CLIPPED',
		'OVERLAP',
		'vision-checked crops'
	])
		expect(prompt).toContain(field);
});

test('the persisted failed receipt and rung retain only known issues and never publish', async () => {
	const outDir = mkdtempSync(join(tmpdir(), 'sheet-reasons-'));
	try {
		// The mock flow replays these checked crops, whose IDs differ across fixture revisions.
		const [known] = cropSamples['review-crops:ai-success'].$model.reply[checked];
		expect(known).toMatchObject({ status: 'pass', issues: [], id: expect.any(String) });
		const issue = { category: 'CLIPPED', partId: known.id };
		const reply = failure([
			{ ...issue, note: 'private feedback' },
			issue,
			{ category: 'private category', partId: known.id },
			{ category: 'OVERLAP', partId: 'private-id' }
		]);
		const receipt = await runFactory('UIPlanFactory', {
			mock: true,
			flow: 'plan-ui-mock',
			outDir,
			inputs,
			fixture: { [id]: { reply } },
			sleep: async () => {}
		});
		const disk = readFileSync(join(outDir, 'run-receipt.json'), 'utf8');
		expect(JSON.parse(disk)).toEqual(receipt);
		expect(disk).not.toMatch(/private feedback|private category|private-id/);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: id, paidCalls: 0 });
		expect(receipt.steps.find((s) => s.stepId === id)).toMatchObject({
			status: 'failed',
			errorCode: 'AI_VALIDATION_FAILED',
			outputs: [],
			attempts: 1,
			error: message([issue]),
			rungHistory: [{ status: 'failed', error: message([issue]) }]
		});
		expect(receipt.steps.find((s) => s.stepId === 'check-tables-and-pictures')?.status).toBe(
			'skipped'
		);
		expect(receipt.actions.some((a) => /^(git|tracker\.flag)/.test(a.action))).toBe(false);
	} finally {
		rmSync(outDir, { force: true, recursive: true });
	}
});

test('exact crop IDs and allowlisted categories only, capped at four distinct issues', async () => {
	const issues = ['WRONG_CROP', 'OVERLAP', 'LABEL_MISMATCH', 'LAYOUT_MISMATCH', 'MISSING'].map(
		(category) => ({ ...crop, category })
	);
	const details = [
		{ category: '__proto__', partId: 'header' },
		{ ...crop, partId: 'Header' },
		{ ...crop, partId: 'header\nprivate' },
		crop,
		...issues
	];
	await expect(review({ data: JSON.stringify(failure(details)) })).rejects.toMatchObject({
		code: 'AI_VALIDATION_FAILED',
		message: message(issues.slice(0, 4))
	});
});

test('sheet-wide issues can be identified without inventing a crop', async () => {
	const issue = { category: 'EXTRA', partId: null };
	await expect(review(failure([issue]))).rejects.toMatchObject({ message: message([issue]) });
});

test.each([
	'private raw feedback',
	'private {invalid}',
	'{}',
	'[]',
	JSON.stringify([{ ...crop, partId: 'unknown' }]),
	JSON.stringify([{ ...crop, category: 'private' }]),
	JSON.stringify([{ ...crop, partId: 'header/../../private' }]),
	JSON.stringify([{ ...crop, note: 'x'.repeat(4096) }])
])('invalid or oversized feedback stays a generic failure %#', async (text) => {
	await expect(
		review({ [verdict]: 'FAIL: private verdict', [feedback]: text })
	).rejects.toMatchObject({
		code: 'AI_VALIDATION_FAILED',
		message: 'Parts sheet did not pass review'
	});
});

test.each([
	{ ...part, status: 'fail' },
	{ ...part, issues: ['private'] },
	{ ...part, id: 'private/path' },
	{ ...part, id: 'x'.repeat(65) }
])('invalid or unverified crop identities never enter diagnostics %#', async (row) => {
	await expect(review(failure([{ ...crop, partId: row.id }]), [row])).rejects.toMatchObject({
		code: 'AI_VALIDATION_FAILED',
		message: 'Parts sheet did not pass review'
	});
});

test('refusals stay failures, clean positive feedback passes unchanged', async () => {
	const reply = { [verdict]: 'PASS - complete and accurate', [feedback]: 'Accurate.' };
	await expect(review({ ...reply, refused: true })).rejects.toMatchObject({
		code: 'AI_VALIDATION_FAILED'
	});
	await expect(review(reply)).resolves.toEqual(reply);
});

test('a positive verdict cannot override a structured rejection', async () => {
	await expect(review({ ...failure([crop]), [verdict]: 'PASS' })).rejects.toMatchObject({
		code: 'AI_VALIDATION_FAILED',
		message: message([crop])
	});
});

test('rejects unknown, empty and non-text verdict or feedback without exposing input', async () => {
	for (const bad of [
		{ [verdict]: '', [feedback]: 'private' },
		{ [verdict]: 'FAIL', [feedback]: [crop] },
		{ status: 'refused', error: 'private' }
	]) {
		await expect(review(bad)).rejects.toMatchObject({
			code: 'AI_VALIDATION_FAILED',
			message: expect.not.stringContaining('private')
		});
	}
});
