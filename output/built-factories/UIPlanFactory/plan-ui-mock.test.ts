import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { FactoryRunOptions } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import inputs from './plan-ui-mock.inputs.json';

const checkStep = 'check-tables-and-pictures';
const write = 'filesystem.write-plan:write-plan';

async function replay(overrides: Partial<FactoryRunOptions> = {}) {
	const outDir = mkdtempSync(join(tmpdir(), 'plan-ui-mock-'));
	const values: Record<string, unknown> = {};
	try {
		const receipt = await runFactory('UIPlanFactory', {
			inputs,
			sleep: async () => {},
			...overrides,
			outDir,
			mock: true,
			flow: 'plan-ui-mock',
			onStepOutput: (_, output) => Object.assign(values, output)
		});
		const disk = JSON.parse(readFileSync(join(outDir, 'run-receipt.json'), 'utf8'));
		expect(disk).toEqual(receipt);
		expect(receipt).toMatchObject({ mode: 'mock', paidCalls: 0, costUsd: 0 });
		expect(receipt.actions.every((a) => a.mock && !/^(git|tracker\.flag)/.test(a.action))).toBe(
			true
		);
		const writes = receipt.actions.filter((a) => a.action === write).map((a) => a.request);
		return { receipt, values, writes };
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
}

test('plan-ui-mock carries actual capture and plan outputs into all five recorded files', async () => {
	const { receipt, values, writes } = await replay();
	expect(receipt.status, 'mock plan must finish').toBe('passed');
	expect(receipt.steps.filter((s) => s.status === 'passed')).toHaveLength(12);
	const files = ['plan.txt', 'plan.md', 'plan.json', 'check.json', 'run.json'];
	expect(writes.map((r) => r.path)).toEqual(
		files.map((f) => 'output/build-plans/synthetic/run-1/' + f)
	);
	const plan = JSON.parse(String(writes[2].content));
	expect(plan.name).toBe('synthetic');
	expect(plan).not.toHaveProperty('item');
	const sections = values['plan-sections output: page main sections'] as { id: string }[];
	expect(plan.sections).toEqual(
		sections.map((section) => ({ ...section, name: section.id, sharedDependencies: [] }))
	);
	expect(writes.map((r) => r.content)).toEqual(
		files.map((f) => (f === 'plan.json' ? JSON.stringify(plan) : values[f]))
	);
	expect(values['plan.md']).toContain('Build Plan: synthetic');
	expect(JSON.parse(String(values['check.json']))).toMatchObject({ status: 'passed' });
	expect(JSON.parse(String(values['run.json']))).toMatchObject({
		status: 'completed',
		check: 'passed',
		inputsHash: expect.stringMatching(/^[a-f0-9]{64}$/),
		outputs: files,
		costUsd: 0
	});
});

test.each([
	['missing manifest', { manifestPath: '' }, 'load-and-capture', 'INVALID_INPUT'],
	[
		'rejected design',
		{ designManifest: { path: 'draft.json', approved: false } },
		'load-and-capture',
		'DESIGN_NOT_APPROVED'
	],
	['missing comparison', { 'earlier approved board': null }, 'plan-change-fit', 'INVALID_INPUT'],
	[
		'rejected comparison',
		{ 'earlier approved board': { approved: false } },
		'plan-change-fit',
		'DESIGN_NOT_APPROVED'
	],
	[
		'failed render',
		{ 'rendered artboard': { captureStatus: 'failed' } },
		'select-and-crop',
		'CAPTURE_FAILED'
	]
] as const)('plan-ui-mock stops on %s', async (_, patch, stoppedAt, errorCode) => {
	const { receipt, writes } = await replay({ inputs: { ...inputs, ...patch } });
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt });
	expect(receipt.steps.find((s) => s.stepId === stoppedAt)).toMatchObject({ errorCode });
	expect(writes).toHaveLength(0);
});

test.each(['FAIL - parts missing', 'inconclusive', 'not approved'])(
	'refuses sheet verdict %s',
	async (verdict) => {
		const reply = {
			'parts sheet review verdict': verdict,
			'completeness and accuracy feedback': 'Missing row'
		};
		const { receipt, writes } = await replay({ fixture: { 'review-parts-sheet': { reply } } });
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'review-parts-sheet' });
		expect(receipt.steps.find((s) => s.stepId === checkStep)?.status).toBe('skipped');
		expect(writes).toHaveLength(3);
	}
);

test.each([
	['invalid JSON', 'oops', '{"status":"completed","check":"passed"}'],
	['failed check', '{"status":"failed"}', '{"status":"completed","check":"passed"}'],
	[
		'contradictory check',
		'{"status":"passed","ok":false}',
		'{"status":"completed","check":"passed"}'
	],
	['refused run', '{"status":"passed"}', '{"status":"refused"}']
])('refuses %s before writing check and run', async (_, check, run) => {
	const reply = { 'check.json': check, 'run.json': run };
	const { receipt, writes } = await replay({ fixture: { [checkStep]: { reply } } });
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: checkStep });
	expect(writes).toHaveLength(3);
});

test('a refused record write fails the run and stops subsequent writes', async () => {
	const { receipt, writes } = await replay({
		testActions: new Set([write]),
		outsideAdapter: async (_family, _action, request) => ({
			ok: !String(request.path).endsWith('/check.json')
		})
	});
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: checkStep });
	expect(receipt.steps.find((s) => s.stepId === checkStep)?.errorCode).toBe('SAVE_FAILED');
	expect(writes.map((r) => r.path)).toEqual(
		['plan.txt', 'plan.md', 'plan.json', 'check.json'].map(
			(f) => 'output/build-plans/synthetic/run-1/' + f
		)
	);
});
