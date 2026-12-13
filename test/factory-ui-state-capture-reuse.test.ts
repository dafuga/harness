import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import {
	bindUiTestChild,
	runUiTestFactory
} from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_INDEX_PATH
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import {
	captureAndVerifyUiPlanStates,
	type UiStateRenderRequest
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const header = 'packages/reports/src/Panel.svelte';
const footer = 'src/Footer.svelte';
const planSha256 = 'a'.repeat(64);
const planCommit = 'b'.repeat(40);
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

const prepared = ['Header', 'Footer'].map((part, i) => ({
	part,
	target: i === 0 ? header : footer,
	path: i === 0 ? header : footer,
	planSha256,
	componentName: i === 0 ? 'Panel' : 'Footer',
	content: `${part} instructions`,
	sharedDependencies: []
}));
const code = JSON.stringify({
	files: [
		{ path: header, content: '<section data-part="Header">Ok</section>' },
		{ path: footer, content: '<footer data-part="Footer">Ok</footer>' }
	]
});
const codeSha256 = digest(code);

const approvedPlan = {
	uiWiring: {
		states: [
			{ name: 'populated', when: 'items loaded', shows: 'cards' },
			{ name: 'empty', when: 'no items', shows: 'empty notice' },
			{ name: 'offline', notApplicable: 'local only' }
		]
	}
};

function renderWithSave(req: UiStateRenderRequest, viewports = req.viewports) {
	const shots = viewports.map((vp) => {
		const bytes = syntheticPng(vp.width, vp.height);
		return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
	});
	return saveUiPart(req.outDir, shots, {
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

function renderWithReusedPng(req: UiStateRenderRequest, firstPngPath: string) {
	const shots = req.viewports.map((vp, idx) => {
		const bytes = idx === 0 ? readFileSync(firstPngPath) : syntheticPng(vp.width, vp.height);
		return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
	});
	const saved = saveUiPart(req.outDir, shots, {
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
	// Tamper sidecar to point at the earlier PNG path (simulating screenshot reuse).
	const sidecarPath = join(saved[0].path, '..', 'Panel.json');
	const sidecar = JSON.parse(readFileSync(sidecarPath, 'utf8'));
	sidecar.screenshots[0].path = firstPngPath;
	writeFileSync(sidecarPath, JSON.stringify(sidecar, null, 2));
}

function fakeChildReceipt(outDir: string, mode: 'mock' | 'live') {
	const steps =
		'load-target prepare-env run-target-steps check-handoff-seams run-baseline-compare diagnose-failures render-result-sheet gate-exit'.split(
			' '
		);
	return {
		name: 'TestFactory',
		mode,
		flow: mode === 'mock' ? 'mock-test' : 'ai-test',
		status: 'passed',
		receiptPath: join(outDir, 'sub-factories', 'TestFactory', mode, 'run-receipt.json'),
		steps: steps.map((stepId) => ({
			stepId,
			status: 'passed',
			attempts: 1,
			costUsd: 0,
			outputs: []
		})),
		costUsd: 0,
		paidCalls: 0,
		modelCalls: 0,
		actions: []
	};
}

function makeStateCaptureBag() {
	return {
		planCommit,
		projectId: 'harness-test',
		approvedPlan,
		visualFixture: { visualFixtureSha256: 'd'.repeat(64) },
		'ui-part-code': code,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'module-test-result': {
			ok: true,
			passed: true,
			status: 'passed',
			factory: 'ModuleUnitTestFactory',
			modes: ['mock'],
			costUsd: 0,
			paidCalls: 0,
			codeSha256,
			planSha256,
			paths: [header, footer],
			parts: ['Header', 'Footer']
		},
		'landed-parts': { target: header, paths: [header, footer], parts: ['Header', 'Footer'] }
	};
}

function makeChildResult(outDir: string, modes: ('mock' | 'live')[]) {
	return {
		factory: 'TestFactory',
		status: 'passed',
		modes,
		receipts: Object.fromEntries(modes.map((m) => [m, fakeChildReceipt(outDir, m)]))
	};
}

test('fails closed when a screenshot file is reused across states', async () => {
	await withTempDir('ui-state-capture-reuse-', async (outDir) => {
		let firstPngPath = '';
		await expect(
			captureAndVerifyUiPlanStates(
				{
					root: outDir,
					outDir,
					targets: [{ part: 'Header', path: header }],
					codeSha256,
					planSha256,
					planStates: ['empty', 'populated']
				},
				{
					renderState(req) {
						if (req.state === 'empty') {
							firstPngPath = renderWithSave(req)[0].path;
							return;
						}
						renderWithReusedPng(req, firstPngPath);
					}
				}
			)
		).rejects.toThrow(/TEST_FACTORY_FAILED:/);
	});
});

test('runUiTestFactory invokes live render callback per plan state and skips rendering in mock mode', async () => {
	await withTempDir('ui-test-factory-states-', async (outDir) => {
		const bag = makeStateCaptureBag();
		const mockRender = vi.fn();
		const mockBound = bindUiTestChild(
			{ ...bag, target: header, modes: ['mock'], budgetUsd: 0 },
			makeChildResult(outDir, ['mock']),
			bag
		);
		await expect(
			runUiTestFactory(outDir, mockBound, outDir, { renderState: mockRender })
		).resolves.toMatchObject({ ok: true, passed: true });
		expect(mockRender).not.toHaveBeenCalled();

		const liveBound = bindUiTestChild(
			{ ...bag, target: header, modes: ['mock', 'live'], budgetUsd: 0.5 },
			makeChildResult(outDir, ['mock', 'live']),
			bag
		);
		const seen: UiStateRenderRequest[] = [];
		const result = await runUiTestFactory(outDir, liveBound, outDir, {
			renderState(req) {
				seen.push(req);
				renderWithSave(req);
			}
		});
		expect(seen.map((s) => [s.target.part, s.state])).toEqual([
			['Header', 'empty'],
			['Header', 'populated'],
			['Footer', 'empty'],
			['Footer', 'populated']
		]);
		expect(seen[0].inputs).toMatchObject({
			planCommit,
			planSha256,
			projectId: 'harness-test'
		});
		expect(result).toMatchObject({
			ok: true,
			passed: true,
			screenshots: { indexPath: UI_SCREENSHOT_INDEX_PATH, count: 12 }
		});
	});
});
