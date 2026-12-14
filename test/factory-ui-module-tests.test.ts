import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { UI_SCREENSHOT_HOST } from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';
import type * as UiAdapters from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import type { UiStateRenderRequest } from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import type { FactoryRunOptions } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { syntheticPng } from './support/syntheticPng';
import { createTempDirectory } from './support/temporary';

const header = 'packages/reports/src/Panel.svelte';
const footer = 'src/Footer.svelte';
const planSha256 = 'a'.repeat(64);
const prepared = ['Header', 'Title', 'Footer'].map((part, i) => ({
	part,
	target: i === 2 ? footer : header,
	path: i === 2 ? footer : header,
	planSha256,
	componentName: i === 2 ? 'Footer' : 'Panel',
	content: 'Design instructions',
	sharedDependencies: []
}));
const files = [
	{
		path: header,
		content: '<section data-part="Header"><h2 data-part="Title">Welcome</h2></section>'
	},
	{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
];
const code = ' ' + JSON.stringify({ files }) + '\n';
const codeSha256 = createHash('sha256').update(code).digest('hex');
const inputs = {
	'ui-part-code': code,
	'prepared-targets': prepared,
	'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
	'landed-parts': {
		target: header,
		paths: [header, footer],
		branch: 'build/demo',
		commit: 'b'.repeat(40),
		parts: prepared.map((row) => row.part)
	}
};
const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

async function workspace(child = true) {
	const root = await createTempDirectory('ui-module-');
	roots.push(root);
	for (const name of child ? ['UIBuildFactory', 'TestFactory'] : ['UIBuildFactory']) {
		for (const layer of ['designs/factories', 'output/built-factories']) {
			const folder = join(layer, name);
			cpSync(folder, join(root, folder), { recursive: true });
		}
	}
	const path = join(root, 'designs/factories/UIBuildFactory/factory.json');
	const spec = JSON.parse(readFileSync(path, 'utf8'));
	spec.flows = [{ name: 'tests', steps: ['run-module-unit-tests', 'run-test-factory'] }];
	writeFileSync(path, JSON.stringify(spec));
	return root;
}

async function adapters() {
	const path = '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests.ts';
	return import(path) as Promise<typeof UiAdapters>;
}

function saveRenderedShots(req: UiStateRenderRequest) {
	const shots = req.viewports.map((vp) => {
		const bytes = syntheticPng(vp.width, vp.height);
		return {
			width: vp.width,
			height: vp.height,
			bytes,
			sha256: createHash('sha256').update(bytes).digest('hex')
		};
	});
	saveUiPart(req.outDir, shots, {
		part: req.target.part,
		target: req.target.path,
		planSha256: req.planSha256,
		codeSha256: req.codeSha256,
		state: req.state,
		buildId: req.buildId,
		projectId: req.projectId,
		capturedAt: new Date().toISOString(),
		capturedHost: UI_SCREENSHOT_HOST
	});
}

async function build(
	root: string,
	overrides: Partial<FactoryRunOptions> = {},
	renderState: (req: UiStateRenderRequest) => void = saveRenderedShots
) {
	const { runUiModuleTests, runUiTestFactory } = await adapters();
	const outDir = join(root, 'out');
	const outputs: Record<string, unknown> = {};
	const trace: string[] = [];
	const rendered: UiStateRenderRequest[] = [];
	const receipt = await runFactory('UIBuildFactory', {
		root,
		outDir,
		inputs,
		env: {},
		sleep: async () => {},
		onStepOutput(id, result) {
			trace.push(id);
			Object.assign(outputs, result);
		},
		outsideAdapter: async (family, action, request) => {
			const enriched = { ...request, ...inputs, ...outputs, planSha256 };
			if (family === 'module-tests' && action === 'invoke')
				return runUiModuleTests(root, enriched, outDir);
			if (family === 'test-factory' && action === 'invoke')
				return runUiTestFactory(root, enriched, outDir, {
					renderState(req) {
						rendered.push(req);
						renderState(req);
					}
				});
			throw Error('unexpected host action ' + family);
		},
		modelCaller: async ({ prompt, model }) => {
			expect(prompt).toContain('childChecks');
			expect(prompt).not.toContain('run-receipt.json');
			trace.push('review');
			return { model, costUsd: 0, data: { 'test-factory-result': { ok: true, passed: true } } };
		},
		stateJudgeCaller: async ({ model }, batch) => ({
			model,
			costUsd: 0,
			data: {
				eyeReviewPassed: true,
				reviewedStates: batch.states.map((s) => s.state),
				visibleDetails: batch.images.map((img) => `${img.part} ${img.state} ${img.viewport}`),
				visualFailures: []
			}
		}),
		...overrides
	});
	return { receipt, outputs, trace, rendered };
}

test('the generated steps consume both real child gates once and retain each receipt', async () => {
	const root = await workspace();
	const { receipt, outputs, trace, rendered } = await build(root);
	expect(receipt.steps.filter((s) => s.status === 'failed')).toEqual([]);
	expect(receipt.status).toBe('passed');
	expect(trace).toEqual(['run-module-unit-tests', 'review', 'run-test-factory']);
	expect(rendered.map((r) => [r.target.part, r.state])).toEqual(
		prepared.map((row) => [row.part, 'default'])
	);
	expect(outputs['module-test-result']).toMatchObject({ ok: true, passed: true, codeSha256 });
	const result = outputs['test-factory-result'] as Record<string, unknown>;
	expect(result).toMatchObject({ ok: true, passed: true, codeSha256 });
	for (const mode of ['mock', 'live']) {
		const path = join(root, 'out/sub-factories/TestFactory', mode, 'run-receipt.json');
		const child = JSON.parse(readFileSync(path, 'utf8'));
		expect(child).toMatchObject({
			name: 'TestFactory',
			mode,
			status: 'passed',
			paidCalls: 0,
			modelCalls: 0
		});
		expect(child.steps.filter((step: { status: string }) => step.status === 'passed')).toHaveLength(
			8
		);
		expect(
			child.actions.filter((a: { action: string }) => a.action === 'run-target-factory:run')
		).toHaveLength(1);
		expect(JSON.stringify(child.actions)).toContain(codeSha256);
		expect(result.receipts).toMatchObject({ [mode]: { receiptPath: path, status: 'passed' } });
	}
	// 1. Missing TestFactory spec = tool/tester fault: repeat step as transport retry, then stop with 0 code-part calls.
	const failed = await build(await workspace(false));
	expect(failed.receipt.stoppedAt).toBe('run-test-factory');
	expect(failed.trace).not.toContain('code-part');
	expect(failed.trace).not.toContain('review');
	expect(failed.trace).toEqual([
		'run-module-unit-tests',
		'run-test-factory',
		'run-test-factory',
		'run-test-factory'
	]);
	expect(failed.outputs['test-factory-result']).toBeUndefined();

	// 2. TestFactory RAN and reported a real page finding: MUST trigger code-part recode (unlike missing TestFactory above).
	const recodeRoot = await workspace();
	const recodeSpecPath = join(recodeRoot, 'designs/factories/UIBuildFactory/factory.json');
	const recodeSpec = JSON.parse(readFileSync(recodeSpecPath, 'utf8'));
	recodeSpec.steps = recodeSpec.steps.filter((s: { id: string }) =>
		['code-part', 'run-module-unit-tests', 'run-test-factory'].includes(s.id)
	);
	writeFileSync(recodeSpecPath, JSON.stringify(recodeSpec));
	const fixedCode =
		' ' +
		JSON.stringify({
			files: [
				{
					path: header,
					content: '<section data-part="Header"><h1 data-part="Title">Welcome</h1></section>'
				},
				{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
			]
		}) +
		'\n';
	let renderCalls = 0;
	const recoded = await build(
		recodeRoot,
		{
			modelCaller: async ({ prompt, model }) => {
				if (prompt.includes('childChecks')) {
					return { model, costUsd: 0, data: { 'test-factory-result': { ok: true, passed: true } } };
				}
				return { model, costUsd: 0, data: { 'ui-part-code': fixedCode } };
			}
		},
		(req) => {
			renderCalls += 1;
			if (renderCalls === 1) {
				throw Object.assign(
					new Error(
						'Eye review hard check failed (state="default", part="Header", viewport=1440x900): Missing <h1>'
					),
					{ code: 'PART_REVIEW_FAILED' }
				);
			}
			saveRenderedShots(req);
		}
	);
	expect(recoded.trace).toContain('code-part');
	expect(recoded.receipt.visualRepairRounds?.some((r) => r.kind === 'visual-repair')).toBe(true);
}, 20_000);

test('a model reply or invented child summary cannot replace the current run', async () => {
	const passed = { status: 'passed', paidCalls: 0, costUsd: 0 };
	const run = await build(await workspace(), {
		callFactory: async (req) =>
			req.factory === 'TestFactory'
				? { ...passed, factory: 'TestFactory', receipts: { mock: passed, live: passed } }
				: runModuleUnitTestFactory(req, ['mock'])
	});
	expect(run.receipt.stoppedAt).toBe('run-test-factory');
	expect(run.outputs['test-factory-result']).toBeUndefined();
});
