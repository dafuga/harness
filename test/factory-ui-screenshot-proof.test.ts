import { createHash } from 'node:crypto';
import { existsSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_INDEX_PATH,
	UI_SCREENSHOT_VIEWPORTS,
	publishUiScreenshotIndex,
	uiScreenshotBuildId,
	uiScreenshotPlanStates,
	uiScreenshotProjectId,
	verifyUiScreenshotProofs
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
		return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
	});
	return saveUiPart(outDir, shots, {
		...meta,
		capturedAt: meta.capturedAt ?? new Date().toISOString(),
		capturedHost: meta.capturedHost ?? UI_SCREENSHOT_HOST
	});
}

test('uiScreenshotPlanStates extracts applicable plan states and excludes notApplicable', () => {
	const states = uiScreenshotPlanStates({
		uiWiring: {
			states: [
				{ name: 'populated', when: 'items loaded', shows: 'cards' },
				{ name: 'empty', when: 'no items', shows: 'empty state' },
				{ name: 'pending approval', when: 'awaiting signoff', shows: 'approval banner' },
				{ name: 'offline', notApplicable: 'local only' }
			]
		}
	});
	expect(states).toEqual(['empty', 'pending approval', 'populated']);
	expect(uiScreenshotPlanStates({})).toBeUndefined();
});

test('TestFactory live gate verifies every plan state at desktop/tablet/phone and publishes proof index', async () => {
	await withTempDir('ui-screenshot-proof-pass-', async (outDir) => {
		const planCommit = 'c'.repeat(40);
		const planSha256 = 'a'.repeat(64);
		const code = JSON.stringify({ files: [{ path: page, content: '<h1 data-part="Detail">Ok</h1>' }] });
		const codeSha256 = digest(code);
		const projectId = uiScreenshotProjectId(outDir, 'harness-test');
		const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
		const approvedPlan = {
			uiWiring: {
				states: [
					{ name: 'populated', when: 'loaded', shows: 'gallery' },
					{ name: 'empty', when: 'no captures', shows: 'empty notice' },
					{ name: 'pending approval', when: 'waiting', shows: 'pending badge' },
					{ name: 'offline', notApplicable: 'local' }
				]
			}
		};
		for (const state of ['populated', 'empty', 'pending approval']) {
			captureStateShots(outDir, {
				target: page,
				part: 'Detail',
				planSha256,
				codeSha256,
				buildId,
				projectId,
				state
			});
		}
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
		expect(index.entries.some((e: { path: string }) => e.path.includes('/pending-approval/phone.png'))).toBe(true);
	});
});

test('TestFactory live gate fails closed when a required plan state is missing', async () => {
	await withTempDir('ui-screenshot-proof-missing-state-', async (outDir) => {
		const planCommit = 'd'.repeat(40);
		const planSha256 = 'b'.repeat(64);
		const code = JSON.stringify({ files: [{ path: page, content: '<h1 data-part="Detail">Ok</h1>' }] });
		const codeSha256 = digest(code);
		const projectId = 'harness-test';
		const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
		captureStateShots(outDir, {
			target: page,
			part: 'Detail',
			planSha256,
			codeSha256,
			buildId,
			projectId,
			state: 'populated'
		});
		const bag = {
			planCommit,
			projectId,
			approvedPlan: {
				uiWiring: {
					states: [
						{ name: 'populated', when: 'loaded', shows: 'gallery' },
						{ name: 'empty', when: 'none', shows: 'empty state' }
					]
				}
			},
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
		await expect(runBoundUiTestFactory(outDir, bound, outDir)).rejects.toThrow(
			/TEST_FACTORY_FAILED: Missing screenshot proof for Detail empty desktop/
		);
		expect(existsSync(join(outDir, UI_SCREENSHOT_INDEX_PATH))).toBe(false);
	});
});

test('verifyUiScreenshotProofs rejects missing viewport, wrong host, stale, symlink and immutable drift', async () => {
	await withTempDir('ui-screenshot-proof-rejects-', async (outDir) => {
		const planSha256 = 'e'.repeat(64);
		const codeSha256 = 'f'.repeat(64);
		const buildId = uiScreenshotBuildId({ planSha256, codeSha256 });
		const projectId = 'harness-test';
		const expected = [
			{
				targetId: 'Detail',
				target: page,
				codeSha256,
				planSha256,
				buildId,
				projectId,
				states: ['populated']
			}
		];
		// Missing tablet viewport
		captureStateShots(
			outDir,
			{ target: page, part: 'Detail', planSha256, codeSha256, buildId, projectId, state: 'populated' },
			[UI_SCREENSHOT_VIEWPORTS[0], UI_SCREENSHOT_VIEWPORTS[2]]
		);
		expect(() => verifyUiScreenshotProofs({ outDir, expected })).toThrow(
			/Missing screenshot proof for Detail populated tablet/
		);

		// Wrong host fails closed
		await withTempDir('ui-screenshot-proof-host-', async (hostDir) => {
			captureStateShots(hostDir, {
				target: page,
				part: 'Detail',
				planSha256,
				codeSha256,
				buildId,
				projectId,
				state: 'populated',
				capturedHost: 'primary-mac'
			});
			expect(() => verifyUiScreenshotProofs({ outDir: hostDir, expected })).toThrow(
				/Mismatched screenshot proof for Detail populated desktop/
			);
		});

		// Stale timestamp fails closed
		await withTempDir('ui-screenshot-proof-stale-', async (staleDir) => {
			const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
			captureStateShots(staleDir, {
				target: page,
				part: 'Detail',
				planSha256,
				codeSha256,
				buildId,
				projectId,
				state: 'populated',
				capturedAt: oldTime
			});
			expect(() => verifyUiScreenshotProofs({ outDir: staleDir, expected })).toThrow(
				/Stale screenshot proof for Detail populated desktop/
			);
		});

		// Symlinked PNG fails closed
		await withTempDir('ui-screenshot-proof-symlink-', async (symDir) => {
			const shots = captureStateShots(symDir, {
				target: page,
				part: 'Detail',
				planSha256,
				codeSha256,
				buildId,
				projectId,
				state: 'populated'
			});
			const realCopy = join(symDir, 'outside.png');
			writeFileSync(realCopy, readFileSync(shots[0].path));
			unlinkSync(shots[0].path);
			symlinkSync(realCopy, shots[0].path);
			expect(() => verifyUiScreenshotProofs({ outDir: symDir, expected })).toThrow(
				/Missing screenshot proof for Detail populated desktop/
			);
		});

		// Immutable artifact index rejects differing re-publish
		await withTempDir('ui-screenshot-proof-immutable-', async (immDir) => {
			captureStateShots(immDir, {
				target: page,
				part: 'Detail',
				planSha256,
				codeSha256,
				buildId,
				projectId,
				state: 'populated'
			});
			const records = verifyUiScreenshotProofs({ outDir: immDir, expected });
			publishUiScreenshotIndex({ outDir: immDir, records, buildId, projectId });
			expect(() =>
				publishUiScreenshotIndex({ outDir: immDir, records, buildId: buildId + ':2', projectId })
			).toThrow(/already published differently/);
		});
	});
});
