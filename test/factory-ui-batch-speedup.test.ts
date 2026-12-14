import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { runUiPartOverTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { runUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemote';
import { verifyUiPartProof } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import {
	captureAndVerifyUiPlanStates,
	type UiStatesBatchRenderRequest
} from '../src/commands/development-tooling/factory-command/factoryRunUiStateCapture';
import { syntheticPng } from './support/syntheticPng';
import { withTempDir } from './support/temporary';
import { transportFixture } from './support/uiPartTransportFixture';

const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

test('verifyUiPartProof binds stateBatchSha256 and rejects malformed or duplicate stateBatch', () => {
	const batch = [
		{ state: 'empty', visualFixture: { state: 'empty', props: { items: [] } } },
		{ state: 'populated', visualFixture: { state: 'populated', props: { items: ['a'] } } }
	];
	const input = { ...transportFixture(), stateBatch: batch };
	const manifest = verifyUiPartProof(input);
	expect(manifest.stateBatchSha256).toBe(digest(JSON.stringify(batch)));

	expect(() => verifyUiPartProof({ ...transportFixture(), stateBatch: [] })).toThrow(
		/Invalid stateBatch/
	);
	expect(() =>
		verifyUiPartProof({
			...transportFixture(),
			stateBatch: [
				{ state: 'empty', visualFixture: { a: 1 } },
				{ state: 'empty', visualFixture: { a: 2 } }
			]
		})
	).toThrow(/Invalid stateBatch/);
	expect(() =>
		verifyUiPartProof({
			...transportFixture(),
			stateBatch: [{ state: 'empty', visualFixture: { token: 'sk-1234567890abcdef1234' } }]
		})
	).toThrow(/Credential-shaped stateBatch refused/);
});

test('captureAndVerifyUiPlanStates batches all states into one renderStates call per target', async () => {
	await withTempDir('ui-state-batch-', async (outDir) => {
		const calls: UiStatesBatchRenderRequest[] = [];
		const planSha256 = 'a'.repeat(64);
		const planCommit = 'b'.repeat(40);
		const codeSha256 = 'c'.repeat(64);
		const targets = [
			{ part: 'Card', path: 'packages/hub/src/Card.svelte' },
			{ part: 'Page', path: 'packages/hub/src/Page.svelte' }
		];
		const plan = {
			uiWiring: {
				states: [
					{ name: 'empty', when: 'no items', shows: 'empty' },
					{ name: 'error', when: 'failed', shows: 'retry' },
					{ name: 'populated', when: 'loaded', shows: 'cards' }
				]
			}
		};
		const index = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets,
				codeSha256,
				planSha256,
				planCommit,
				projectId: 'harness-test',
				plan
			},
			{
				async renderStates(req) {
					calls.push(req);
					for (const { state } of req.states) {
						const shots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
							const bytes = syntheticPng(vp.width, vp.height);
							return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
						});
						saveUiPart(req.outDir, shots, {
							part: req.target.part,
							target: req.target.path,
							planSha256: req.planSha256,
							codeSha256: req.codeSha256,
							state,
							buildId: req.buildId,
							projectId: req.projectId,
							capturedAt: new Date().toISOString(),
							capturedHost: UI_SCREENSHOT_HOST
						});
					}
				}
			}
		);
		expect(calls).toHaveLength(2);
		expect(calls.map((c) => c.target.part).sort()).toEqual(['Card', 'Page']);
		expect(calls[0].states.map((s) => s.state)).toEqual(['empty', 'error', 'populated']);
		expect(index.entries).toHaveLength(2 * 3 * 3);
	});
});

test('runUiPartOverTransport + runUiPartRemoteStage round-trip multi-state stateBatch in one transport', async () => {
	await withTempDir('ui-batch-wire-', async (root) => {
		const outDir = join(root, 'out');
		const remoteHome = join(root, 'remote-home');
		const remoteRepo = join(remoteHome, 'projects/harness');
		mkdirSync(remoteRepo, { recursive: true });
		const stateBatch = [
			{ state: 'empty', visualFixture: { state: 'empty', props: { items: [] } } },
			{ state: 'populated', visualFixture: { state: 'populated', props: { items: ['one'] } } }
		];
		const input = { ...transportFixture(), stateBatch, projectId: 'proj-batch' };
		const manifest = verifyUiPartProof(input);
		let remoteStageDir = '';
		const runner = vi.fn(async (argv: string[]) => {
			const tail = argv.at(-1) ?? '';
			if (tail.startsWith('mkdir -p ')) {
				const match = tail.match(/\$HOME\/([^"]+)/);
				remoteStageDir = join(remoteHome, match![1]);
				mkdirSync(remoteStageDir, { recursive: true });
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (argv.includes('push')) {
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (argv.includes('scp') && tail.includes('harbor-mbp-2:')) {
				// push-bundle: copy staged files passed as positional args before destination
				for (const arg of argv) {
					if (arg.endsWith('/bundle.json') || arg.endsWith('/manifest.json') || arg.endsWith('/request.json')) {
						const base = arg.split('/').at(-1)!;
						writeFileSync(join(remoteStageDir, base), readFileSync(arg));
					}
				}
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (tail.includes('factoryRunUiPartRemote.ts')) {
				const attemptMatch = tail.match(/--attempt-id '([^']+)'/);
				await runUiPartRemoteStage({
					stageDir: remoteStageDir,
					repoRoot: remoteRepo,
					planCommit: input.planCommit,
					part: input.part,
					target: input.target,
					attemptId: attemptMatch?.[1],
					isTesterHost: () => true,
					env: {},
					tester: async (_repoRoot, req, stageOut) => {
						const batch = req.stateBatch as typeof stateBatch;
						const screenshots = batch.flatMap(({ state }) => {
							const shots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
								const bytes = syntheticPng(vp.width, vp.height);
								return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
							});
							return saveUiPart(stageOut, shots, {
								part: manifest.part,
								target: manifest.target,
								planSha256: manifest.planSha256,
								codeSha256: manifest.codeSha256,
								rowSha256: manifest.rowSha256,
								state,
								buildId: 'build-1',
								projectId: 'proj-batch',
								capturedAt: new Date().toISOString(),
								capturedHost: UI_SCREENSHOT_HOST
							});
						});
						return {
							ok: true,
							passed: true,
							part: manifest.part,
							target: manifest.target,
							planSha256: manifest.planSha256,
							codeSha256: manifest.codeSha256,
							rowSha256: manifest.rowSha256,
							screenshots
						};
					}
				});
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			if (argv.includes('rsync') && argv[argv.length - 2].includes('harbor-mbp-2:')) {
				// fetch-result: copy remoteStageDir/out to local returned dir
				const localDest = argv[argv.length - 1].replace(/\/$/, '');
				mkdirSync(localDest, { recursive: true });
				const remoteOut = join(remoteStageDir, 'out');
				const { cpSync } = await import('node:fs');
				cpSync(remoteOut, localDest, { recursive: true });
				return { exitCode: 0, stdout: '', stderr: '' };
			}
			return { exitCode: 0, stdout: '', stderr: '' };
		});

		const outcome = await runUiPartOverTransport(input, {
			outDir,
			localRepoRoot: root,
			runner,
			env: {}
		});
		expect(outcome.ok).toBe(true);
		expect(outcome.stateBatchSha256).toBe(manifest.stateBatchSha256);
		const shots = outcome.screenshots as Array<{ path: string; state: string }>;
		expect(shots).toHaveLength(6);
		expect(new Set(shots.map((s) => s.state))).toEqual(new Set(['empty', 'populated']));
		expect(new Set(shots.map((s) => s.path)).size).toBe(6);
		for (const shot of shots) expect(existsSync(shot.path)).toBe(true);
	});
});

test('executeTestPartAndEyeReview caches passing judge verdict for identical screenshots and plan', async () => {
	const planSha256 = 'd'.repeat(64);
	const codeSha256 = 'e'.repeat(64);
	const shotHash1 = '1'.repeat(64);
	const shotHash2 = '2'.repeat(64);
	const baseInput = {
		'module-test-result': { ok: true, passed: true, codeSha256, planSha256 },
		'ui-part-code': '{"files":[]}',
		'judge-rows': [{ part: 'Card', target: 'packages/hub/src/Card.svelte' }]
	};
	const model = vi.fn(async () => ({
		'part-review-result': {
			ok: true,
			passed: true,
			results: [
				{
					part: 'Card',
					target: 'packages/hub/src/Card.svelte',
					testerPassed: true,
					eyeReviewPassed: true
				}
			]
		}
	}));

	const tester1 = vi.fn(async () => ({
		ok: true,
		passed: true,
		screenshots: [{ state: 'populated', viewport: 'desktop', sha256: shotHash1 }]
	}));
	await executeTestPartAndEyeReview(baseInput, { 'part-tester': tester1, model });
	expect(model).toHaveBeenCalledTimes(1);

	// Exact same screenshots + plan + code -> cache hit, no second judge call
	await executeTestPartAndEyeReview(baseInput, { 'part-tester': tester1, model });
	expect(model).toHaveBeenCalledTimes(1);

	// Different screenshot hash -> cache miss, judge is called again
	const tester2 = vi.fn(async () => ({
		ok: true,
		passed: true,
		screenshots: [{ state: 'populated', viewport: 'desktop', sha256: shotHash2 }]
	}));
	await executeTestPartAndEyeReview(baseInput, { 'part-tester': tester2, model });
	expect(model).toHaveBeenCalledTimes(2);
});

test('skips child component not rendered in empty state (null props) while still testing page empty state and ignoring pre-existing stale populated captures', async () => {
	await withTempDir('ui-child-skip-stale-', async (outDir) => {
		const planSha256 = 'a'.repeat(64);
		const planCommit = 'b'.repeat(40);
		const codeSha256 = 'c'.repeat(64);
		const pagePath = 'packages/reports/src/built/pages/HubRemindersPage.svelte';
		const cardPath = 'packages/reports/src/built/components/ReminderCard.svelte';
		const targets = [
			{ part: 'HubRemindersPage', path: pagePath },
			{ part: 'ReminderCard', path: cardPath }
		];
		const plan = {
			uiWiring: {
				states: [
					{
						name: 'empty',
						when: 'no reminders',
						shows: 'empty notice',
						fixtureProps: {
							[pagePath]: { liveReminders: [] },
							[cardPath]: { reminder: null }
						}
					},
					{
						name: 'populated',
						when: 'reminders loaded',
						shows: 'reminder cards',
						fixtureProps: {
							[pagePath]: { liveReminders: [{ id: '1', title: 'Check build' }] },
							[cardPath]: { reminder: { id: '1', title: 'Check build' } }
						}
					}
				]
			}
		};

		// Simulate an earlier test-part-and-eye-review populated capture BEFORE run-test-factory notBefore
		const staleCapturedAt = new Date(Date.now() - 180_000).toISOString();
		const staleShots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
			const bytes = syntheticPng(vp.width, vp.height);
			return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
		});
		saveUiPart(outDir, staleShots, {
			part: 'HubRemindersPage',
			target: pagePath,
			planSha256,
			codeSha256,
			state: 'populated',
			buildId: 'stale-build',
			projectId: 'harness-test',
			capturedAt: staleCapturedAt,
			capturedHost: UI_SCREENSHOT_HOST
		});

		const calls: Array<[string, string[]]> = [];
		const index = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets,
				codeSha256,
				planSha256,
				planCommit,
				projectId: 'harness-test',
				plan,
				notBefore: new Date()
			},
			{
				async renderStates(req) {
					calls.push([req.target.part, req.states.map((s) => s.state)]);
					for (const { state } of req.states) {
						const shots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
							const bytes = syntheticPng(vp.width, vp.height);
							return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
						});
						saveUiPart(req.outDir, shots, {
							part: req.target.part,
							target: req.target.path,
							planSha256: req.planSha256,
							codeSha256: req.codeSha256,
							state,
							buildId: req.buildId,
							projectId: req.projectId,
							capturedAt: new Date().toISOString(),
							capturedHost: UI_SCREENSHOT_HOST
						});
					}
				}
			}
		);

		expect(calls.sort((a, b) => a[0].localeCompare(b[0]))).toEqual([
			['HubRemindersPage', ['empty', 'populated']],
			['ReminderCard', ['populated']]
		]);
		expect(index.skippedStates).toEqual([
			{
				targetId: 'ReminderCard',
				target: cardPath,
				state: 'empty',
				reason: 'not rendered in this state'
			}
		]);
		// 2 page states (6 PNGs) + 1 card state (3 PNGs) = 9 PNGs
		expect(index.entries).toHaveLength(9);
	});
});
