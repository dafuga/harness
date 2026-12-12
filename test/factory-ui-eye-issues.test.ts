import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { subscriptionData } from '../src/commands/development-tooling/factory-command/factoryRunOutput';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';

const catalog = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/commands/development-tooling/factory-command/factoryUiVisualCatalog', () => ({
	reviewedVisualCatalog: catalog
}));

function image(width: number, height: number) {
	const png = new PNG({ width, height });
	png.data.fill(255);
	png.data[0] = 0;
	const bytes = PNG.sync.write(png);
	return {
		png: bytes.toString('base64'),
		sha256: createHash('sha256').update(bytes).digest('hex')
	};
}
const sheet = image(4, 4);
const responsive = image(5, 5);
const pin = {
	item: 'report',
	name: 'Reports',
	planCommit: 'c'.repeat(40),
	planSha256: 'a'.repeat(64),
	sheetSha256: sheet.sha256,
	responsiveSheetSha256: responsive.sha256
};
const rows = ['summary', 'detail'].map((part) => ({ part, target: 'src/Report.svelte' }));
catalog.push({
	...pin,
	rows: rows.map((row) => ({
		...row,
		componentChecks: ['Keep ' + row.part + ' visible.'],
		appChecks: ['Verify live shell.']
	}))
});
const shots = [1440, 390].map((width) => ({
	width,
	height: 844,
	state: 'unpopulated',
	...image(width, 844)
}));
const trusted = {
	'approved design': {
		...pin,
		png: sheet.png,
		responsivePng: responsive.png,
		instructions: ['Retain the shell.']
	},
	'judge-rows': [...rows].reverse(),
	'part-tester-results': rows.map((row) => ({ ...row, ok: true, passed: true })),
	'module-test-result': { ok: true, passed: true },
	'ui-part-code': 'generated',
	'tested screenshots': rows.flatMap((row) => shots.map((shot) => ({ ...shot, ...row }))),
	'review checks': ['R9.forged']
};
const id = 'test-part-and-eye-review';
const key = 'part-review-result';
const samples = JSON.parse(
	readFileSync('output/built-factories/UIBuildFactory/steps/' + id + '/samples.json', 'utf8')
);
const sample = samples[id + ':ai-success'].$model.reply;
const issues = [
	{ checkId: 'R1.layout', reason: 'clipped' },
	{ checkId: 'R2.color', reason: 'incorrect' }
];
const rejection = {
	ok: false,
	passed: false,
	summary: 'fail',
	issues,
	visualFailures: [],
	eyeReview: { reviewedParts: 2, visualFailures: 2, conclusion: 'fail' },
	results: rows.map((row) => ({
		...row,
		testerPassed: true,
		eyeReviewPassed: false,
		notes: 'unobserved'
	}))
};

function setup(bound = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === id)!;
	const caller = vi.fn(async (request: FactorySubscriptionRequest) => ({
		model: request.model,
		costUsd: 0,
		data: subscriptionData(request, JSON.stringify({ [key]: rejection }))
	}));
	const call = paidStepModel(
		{
			spec,
			caller,
			ledger: runLedger(spec),
			uiEyeFacts: bound ? () => trusted : undefined,
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] }
		},
		step,
		undefined,
		sample
	);
	return {
		caller,
		run: () => call({ prompt: 'legacy review', facts: { 'review checks': ['R8.forged'] } })
	};
}

test('assigns exact component check IDs in verified judge order, excluding app-only checks', async () => {
	const { caller, run } = setup();
	await run();
	const { prompt } = caller.mock.calls[0][0];
	const facts = JSON.parse(prompt.split('\n\nFacts:\n')[1]);
	const suffixes = [
		'layout',
		'content',
		'typography',
		'color',
		'spacing',
		'visibility',
		'actions',
		'structure'
	];
	expect(facts['review checks']).toEqual(
		[...rows]
			.reverse()
			.map((row, i) => ({ ...row, checkIds: suffixes.map((s) => 'R' + (i + 1) + '.' + s) }))
	);
	expect(facts['visual checklist'].rows[0].componentChecks).toEqual(['Keep detail visible.']);
	expect(facts['visual checklist'].appAcceptance).toBe('unobserved');
	expect(prompt).not.toContain('forged');
});

test('replaces only the bound success hint with the bounded negative wire instructions', async () => {
	const { caller, run } = setup();
	await run();
	const { prompt } = caller.mock.calls[0][0];
	expect(prompt).not.toContain('Expected output JSON shape');
	expect(prompt).toContain('part-review-result.issues');
	expect(prompt).toContain('16');
	expect(prompt).toContain('checkId');
	expect(prompt).toContain('missing|incorrect|clipped|overlap|duplicate|unexpected');
	expect(prompt).toContain('appChecks');
	const legacy = setup(false);
	await legacy.run();
	expect(legacy.caller.mock.calls[0][0].prompt).toContain('Expected output JSON shape');
	expect(legacy.caller.mock.calls[0][0].prompt).not.toContain('R8.forged');
});

test('the loaded subscription schema retains issues on rejection and rejects absent or malformed results', async () => {
	const { caller, run } = setup();
	await expect(run()).resolves.toEqual({ [key]: rejection });
	for (const results of [undefined, {}, [{}]]) {
		const parse = () =>
			subscriptionData(
				caller.mock.calls[0][0],
				JSON.stringify({ [key]: { ...rejection, results } })
			);
		expect(parse).toThrow(/E_MODEL_OUTPUT/);
	}
});
