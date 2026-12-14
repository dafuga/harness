import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import * as tester from '../src/commands/development-tooling/factory-command/factoryRunUiPartTester';

afterEach(() => vi.restoreAllMocks());

function captureDuringRender(
	outDir: string,
	meta: { planSha256: string; codeSha256: string; buildId: string; projectId: string },
	missing?: string
) {
	vi.spyOn(tester, 'runBoundUiPartTester').mockImplementation(async (_, request) => {
		const proof = Reflect.get(request, Object.getOwnPropertySymbols(request)[0]) as {
			inputs: {
				state?: string;
				visualFixture?: { props: unknown };
				stateBatch?: Array<{ state: string; visualFixture: { props: unknown } }>;
			};
		};
		const items = proof.inputs.stateBatch?.length
			? proof.inputs.stateBatch
			: proof.inputs.state && proof.inputs.visualFixture
				? [{ state: proof.inputs.state, visualFixture: proof.inputs.visualFixture }]
				: [];
		expect(items.length).toBeGreaterThan(0);
		for (const item of items) {
			expect(item.visualFixture.props).toEqual({ state: item.state });
			if (item.state !== missing)
				captureStateShots(outDir, { target: page, part: 'Detail', ...meta, state: item.state });
		}
		return { ok: true, passed: true };
	});
}

import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_INDEX_PATH,
	UI_SCREENSHOT_VIEWPORTS,
	uiScreenshotBuildId,
	uiScreenshotProjectId
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { bindUiTestChild } from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import { runBoundUiTestFactory } from '../src/commands/development-tooling/factory-command/factoryRunUiTestFactory';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';

const page = 'packages/reports/src/built/pages/ProjectPageDetail.svelte';
const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const testFactorySteps = [
	'load-target',
	'prepare-env',
	'run-target-steps',
	'check-handoff-seams',
	'run-baseline-compare',
	'diagnose-failures',
	'render-result-sheet',
	'gate-exit'
];

function fakeChildReceipt(outDir: string, mode: 'mock' | 'live') {
	return {
		name: 'TestFactory',
		mode,
		flow: mode === 'mock' ? 'mock-test' : 'ai-test',
		status: 'passed',
		receiptPath: join(outDir, 'sub-factories', 'TestFactory', mode, 'run-receipt.json'),
		steps: testFactorySteps.map((stepId) => ({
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

function captureStateShots(
	outDir: string,
	meta: {
		target: string;
		part: string;
		planSha256: string;
		codeSha256: string;
		buildId: string;
		projectId: string;
		state: string;
		capturedAt?: string;
		capturedHost?: string;
	},
	viewports = UI_SCREENSHOT_VIEWPORTS
) {
	const shots = viewports.map((vp) => {
		const bytes = syntheticPng(vp.width, vp.height);
		const sha256 = digest(bytes);
		return {
			width: vp.width,
			height: vp.height,
			bytes,
			sha256,
			fullPage: { width: vp.width, height: vp.height, bytes, sha256 }
		};
	});
	return saveUiPart(outDir, shots, {
		...meta,
		capturedAt: meta.capturedAt ?? new Date().toISOString(),
		capturedHost: meta.capturedHost ?? UI_SCREENSHOT_HOST
	});
}

function plan() {
	const approvedPlan = {
		uiWiring: {
			states: [
				{
					name: 'populated',
					fixtureProps: { [page]: { state: 'populated' } },
					when: 'loaded',
					shows: 'gallery'
				},
				{
					name: 'empty',
					fixtureProps: { [page]: { state: 'empty' } },
					when: 'no captures',
					shows: 'empty notice'
				},
				{
					name: 'pending approval',
					fixtureProps: { [page]: { state: 'pending approval' } },
					when: 'waiting',
					shows: 'pending badge'
				},
				{ name: 'offline', notApplicable: 'local' }
			]
		}
	};
	return approvedPlan;
}
function liveRun(outDir: string, missing?: string) {
	const planCommit = 'c'.repeat(40);
	const planSha256 = 'a'.repeat(64);
	const code = JSON.stringify({
		files: [{ path: page, content: '<h1 data-part="Detail">Ok</h1>' }]
	});
	const codeSha256 = digest(code);
	const projectId = uiScreenshotProjectId(outDir, 'harness-test');
	const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
	const approvedPlan = plan();
	captureDuringRender(outDir, { planSha256, codeSha256, buildId, projectId }, missing);
	const bag = {
		planCommit,
		projectId,
		approvedPlan,
		'ui-part-code': code,
		'prepared-targets': [{ part: 'Detail', path: page, target: page, planSha256 }],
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
			paths: [page],
			parts: ['Detail']
		},
		'landed-parts': { target: page, paths: [page], parts: ['Detail'], codeSha256, planSha256 }
	};
	const child = {
		factory: 'TestFactory',
		status: 'passed',
		modes: ['mock', 'live'],
		receipts: {
			mock: fakeChildReceipt(outDir, 'mock'),
			live: fakeChildReceipt(outDir, 'live')
		}
	};
	const bound = bindUiTestChild(
		{ ...bag, target: page, modes: ['mock', 'live'], budgetUsd: 0.5 },
		child,
		bag
	);
	return { bound, codeSha256, buildId, projectId };
}
test('TestFactory live gate verifies every plan state at desktop/tablet/phone and publishes proof index', async () => {
	await withTempDir('ui-screenshot-proof-pass-', async (outDir) => {
		const { bound, codeSha256, buildId, projectId } = liveRun(outDir);
		const result = await runBoundUiTestFactory(outDir, bound, outDir);
		expect(result).toMatchObject({
			ok: true,
			passed: true,
			codeSha256,
			screenshots: { indexPath: UI_SCREENSHOT_INDEX_PATH, count: 9 }
		});
		const indexPath = join(outDir, UI_SCREENSHOT_INDEX_PATH);
		expect(existsSync(indexPath)).toBe(true);
		const index = JSON.parse(readFileSync(indexPath, 'utf8'));
		expect(index.schemaVersion).toBe(1);
		expect(index.buildId).toBe(buildId);
		expect(index.projectId).toBe(projectId);
		expect(index.entries).toHaveLength(9);
		for (const entry of index.entries) {
			const file = join(outDir, entry.path);
			expect(existsSync(file)).toBe(true);
			const bytes = readFileSync(file);
			expect(bytes.length).toBe(entry.bytes);
			expect(digest(bytes)).toBe(entry.sha256);
			expect(entry.capturedHost).toBe(UI_SCREENSHOT_HOST);
			expect(entry.targetKind).toBe('page');
		}
		expect(
			index.entries.some((e: { path: string }) => e.path.includes('/pending-approval/phone.png'))
		).toBe(true);
	});
});

test('TestFactory live gate fails closed when a required plan state is missing', async () => {
	await withTempDir('ui-screenshot-proof-missing-state-', async (outDir) => {
		const { bound } = liveRun(outDir, 'empty');
		await expect(runBoundUiTestFactory(outDir, bound, outDir)).rejects.toThrow(
			/TEST_FACTORY_FAILED: Missing screenshot proof for Detail empty desktop/
		);
		expect(existsSync(join(outDir, UI_SCREENSHOT_INDEX_PATH))).toBe(false);
	});
});
