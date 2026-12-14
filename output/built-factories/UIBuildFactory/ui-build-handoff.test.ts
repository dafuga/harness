import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { withTempDir } from '../../../test/support/temporary';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { FactoryRunOptions } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import scripts from './steps/code-part/samples.json';

const request = {
	name: 'Widget',
	from: 'main',
	parts: ['base', 'widget'],
	target: 'component',
	item: 'mock42',
	concurrency: 1,
	mode: 'create'
};
const review = 'test-part-and-eye-review';
const gate = 'run-test-factory';

async function build(options: Partial<FactoryRunOptions> = {}) {
	return withTempDir('ui-build-mock-', async (outDir) => {
		const outputs: Record<string, unknown> = {};
		const unexpected = vi.fn(async () => {
			throw Error('Unexpected live call');
		});
		const run = await runFactory('UIBuildFactory', {
			outDir,
			flow: 'build-approved-ui-page',
			modelCaller: unexpected,
			outsideAdapter: unexpected,
			...options,
			inputs: { ...request, ...options.inputs },
			env: {},
			mock: true,
			onStepOutput: (_, values) => Object.assign(outputs, values)
		});
		expect(unexpected).not.toHaveBeenCalled();
		expect(run).toMatchObject({ mode: 'mock', paidCalls: 0, costUsd: 0 });
		expect(run.actions.every((a) => a.mock)).toBe(true);
		expect(JSON.parse(readFileSync(run.receiptPath, 'utf8'))).toEqual(run);
		const child = join(outDir, 'sub-factories', 'TestFactory', 'mock', 'run-receipt.json');
		if (run.status === 'passed') {
			expect(JSON.parse(readFileSync(child, 'utf8'))).toMatchObject({
				name: 'TestFactory',
				status: 'passed',
				mode: 'mock',
				paidCalls: 0
			});
		}
		return { run, outputs };
	});
}

test.each(['mock42', 'UI-1042'])(
	'finish-build:flow-replay binds both outputs to %s',
	async (item) => {
		const { run, outputs } = await build({ inputs: { item } });
		expect(run.status, 'expected a complete request-bound mock build').toBe('passed');
		expect(run.steps).toHaveLength(13);
		expect(run.steps.every((s) => s.status === 'passed')).toBe(true);
		const branch = 'build/' + item;
		const identity = { ...request, item, branch, mock: true };
		expect(outputs['initial-receipt']).toMatchObject({ ...identity, status: 'initial' });
		expect(outputs['prepared-targets']).toEqual([request.target]);
		expect(outputs['landed-parts']).toMatchObject({
			parts: request.parts,
			target: request.target,
			updated: 2
		});
		expect(outputs.receipt).toMatchObject({
			...identity,
			file: 'build.json',
			status: 'completed',
			pushedBranch: branch
		});
		expect(outputs['build-sheet']).toMatchObject({
			...identity,
			outcome: 'completed',
			waves: [['base'], ['widget']],
			'test-results': {
				module: { passed: true },
				review: { passed: true },
				factory: { passed: true }
			}
		});
		expect(
			run.actions.filter((a) => a.action === 'git:push-branch').map((a) => a.request.branch)
		).toEqual([branch, branch, branch]);
		expect(run.actions.find((a) => a.action === 'test-factory:invoke')?.request).toMatchObject({
			modes: ['mock'],
			budgetUsd: 0
		});
	}
);

test('single-part command handoff keeps the supplied origin', async () => {
	const inputs = {
		name: 'Fixture',
		item: 'testitem',
		from: 'HEAD',
		parts: ['Fixture'],
		target: 'page'
	};
	const { run, outputs } = await build({ inputs });
	expect(run.status).toBe('passed');
	expect(outputs.receipt).toMatchObject({
		...inputs,
		mock: true,
		branch: 'build/testitem',
		updated: 1
	});
	expect(outputs['build-sheet']).toMatchObject({ ...inputs, waves: [['Fixture']] });
});

function action(name: string, reply: Record<string, unknown>) {
	return { testActions: new Set([name]), outsideAdapter: async () => reply };
}

const failures: [string, string, Partial<FactoryRunOptions>][] = [
	['validate-build-request', 'INVALID_BUILD_REQUEST', { inputs: { parts: [] } }],
	[
		'validate-build-request',
		'BUILD_CANCELLED',
		action('receipt:read', { ok: true, receipt: { status: 'cancelled' } })
	],
	['validate-build-request', 'RECEIPT_NOT_FOUND', action('receipt:read', { ok: false })],
	[
		'validate-build-request',
		'RECEIPT_NOT_FOUND',
		action('receipt:read', { ok: true, receipt: { item: 'other', status: 'continue' } })
	],
	[
		'resolve-tracker-item',
		'TRACKER_ITEM_NOT_FOUND',
		action('tracker:read', { content: 'mock420: mismatched' })
	],
	['write-initial-receipt', 'BUILD_CANCELLED', action('git:push-branch', { ok: false })],
	[
		'code-part',
		'BUDGET_CAP_EXCEEDED',
		{ fixture: { 'code-part': scripts['code-part:ai-refused'].$model } }
	],
	[
		'code-part',
		'INVALID_BUILD_REQUEST',
		{ fixture: { 'code-part': { reply: { refused: true, 'ui-part-code': 'ignored' } } } }
	],
	[
		'run-module-unit-tests',
		'MODULE_UNIT_TESTS_FAILED',
		action('module-tests:invoke', { ok: false })
	],
	[review, 'PART_REVIEW_FAILED', action('part-tester:run', { ok: true, passed: false })],
	[review, 'PART_REVIEW_FAILED', { fixture: { [review]: { reply: { refused: true } } } }],
	[
		review,
		'PART_REVIEW_FAILED',
		{
			fixture: {
				[review]: {
					reply: {
						'part-review-result': {
							passed: true,
							results: [
								{ part: 'foreign', target: 'other', testerPassed: true, eyeReviewPassed: true }
							]
						}
					}
				}
			}
		}
	],
	['land-wave', 'BUILD_CANCELLED', action('registry:update', { ok: false })],
	[gate, 'TEST_FACTORY_FAILED', { fixture: { [gate]: { reply: { refused: true } } } }],
	[gate, 'TEST_FACTORY_FAILED', { fixture: { [gate]: { reply: {} } } }],
	[gate, 'TEST_FACTORY_FAILED', action('test-factory:invoke', { passed: false })],
	[gate, 'BUDGET_CAP_EXCEEDED', { fixture: { [gate]: { error: 'BUDGET_CAP_EXCEEDED' } } }]
];

test.each(failures)('flow-replay stops at %s on %s (%#)', async (stoppedAt, errorCode, options) => {
	const { run, outputs } = await build({
		...options,
		inputs: { item: stoppedAt === 'resolve-tracker-item' ? 'mock42' : 'UI-1042', ...options.inputs }
	});
	expect(run).toMatchObject({ status: 'failed', stoppedAt });
	const index = run.steps.findIndex((s) => s.stepId === stoppedAt);
	expect(run.steps[index]).toMatchObject({ status: 'failed', errorCode });
	expect(run.steps.slice(index + 1).every((s) => s.status === 'skipped')).toBe(true);
	expect(outputs).not.toHaveProperty('receipt');
	expect(outputs).not.toHaveProperty('build-sheet');
});
