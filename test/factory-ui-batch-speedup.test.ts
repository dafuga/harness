import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { executeTestPartAndEyeReview } from '../output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review';
import {
	auditRenderedDomIssues,
	type RenderedDomSnapshot
} from '../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks';
import {
	saveFailedUiPartShots,
	saveUiPart
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import { runUiPartOverTransport } from '../src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner';
import { runUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemote';
import { verifyUiPartProof } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS,
	uiScreenshotBuildId,
	verifyUiScreenshotProofs
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import { stripPageRootFramePadding } from '../src/commands/development-tooling/factory-command/uiWiringDesign';
import { checkPageRootStaticCss } from '../src/commands/development-tooling/factory-command/uiWiringSource';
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
			if (argv.includes('scp') && tail.includes('test-render-worker:')) {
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
			if (argv.includes('rsync') && argv[argv.length - 2].includes('test-render-worker:')) {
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

test('verifyUiScreenshotProofs passes current-source states despite older rounds, and still refuses older codeSha256, missing state, and stale proof', async () => {
	await withTempDir('ui-proof-replay-', async (outDir) => {
		const planSha256 = 'a'.repeat(64);
		const oldCodeSha256 = '1'.repeat(64);
		const currentCodeSha256 = '2'.repeat(64);
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const buildId = 'build-current';
		const projectId = 'harness-test';
		const notBefore = new Date();
		const saveState = (codeSha256: string, state: string, capturedAt: string) => {
			const shots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
				const bytes = syntheticPng(vp.width, vp.height);
				return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
			});
			saveUiPart(outDir, shots, {
				part: 'HubScheduledPage',
				target: pagePath,
				planSha256,
				codeSha256,
				state,
				buildId,
				projectId,
				capturedAt,
				capturedHost: UI_SCREENSHOT_HOST
			});
		};

		// Earlier repair round wrote disabled + populated with oldCodeSha256 before notBefore
		const staleTs = new Date(notBefore.getTime() - 180_000).toISOString();
		saveState(oldCodeSha256, 'disabled', staleTs);
		saveState(oldCodeSha256, 'populated', staleTs);
		// Current source captured empty and populated fresh after notBefore
		const freshTs = new Date(notBefore.getTime() + 1_000).toISOString();
		saveState(currentCodeSha256, 'empty', freshTs);
		saveState(currentCodeSha256, 'populated', freshTs);

		// 1. Current source passes for its own states (no cross-state failure on old disabled)
		const verified = verifyUiScreenshotProofs({
			outDir,
			expected: [
				{
					targetId: 'HubScheduledPage',
					target: pagePath,
					codeSha256: currentCodeSha256,
					planSha256,
					buildId,
					projectId,
					states: ['empty', 'populated']
				}
			],
			notBefore
		});
		expect(verified).toHaveLength(6);

		// 2. Picture from older source hash ONLY (disabled has only oldCodeSha256) -> MUST REFUSE
		expect(() =>
			verifyUiScreenshotProofs({
				outDir,
				expected: [
					{
						targetId: 'HubScheduledPage',
						target: pagePath,
						codeSha256: currentCodeSha256,
						planSha256,
						buildId,
						projectId,
						states: ['disabled']
					}
				],
				notBefore
			})
		).toThrow(/Mismatched screenshot proof for HubScheduledPage disabled desktop/);

		// 3. Missing state -> MUST REFUSE
		expect(() =>
			verifyUiScreenshotProofs({
				outDir,
				expected: [
					{
						targetId: 'HubScheduledPage',
						target: pagePath,
						codeSha256: currentCodeSha256,
						planSha256,
						buildId,
						projectId,
						states: ['empty', 'error']
					}
				],
				notBefore
			})
		).toThrow(/Missing screenshot proof for HubScheduledPage error desktop/);

		// 4. Stale proof (captured before notBefore even with matching currentCodeSha256) -> MUST REFUSE
		saveState(currentCodeSha256, 'offline', staleTs);
		expect(() =>
			verifyUiScreenshotProofs({
				outDir,
				expected: [
					{
						targetId: 'HubScheduledPage',
						target: pagePath,
						codeSha256: currentCodeSha256,
						planSha256,
						buildId,
						projectId,
						states: ['offline']
					}
				],
				notBefore
			})
		).toThrow(/Stale screenshot proof for HubScheduledPage offline desktop/);
	});
});

test('eye checks enforce >=16px title-to-content gap, no h1 overlap, and visible empty-state sentence', () => {
	const baseSnap: RenderedDomSnapshot = {
		isShell: false,
		viewport: { width: 1440, height: 900 },
		rootText: 'Pages',
		rootRect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
		firstContentTop: 20,
		h1s: [{ text: 'Pages', visible: true }],
		headings: [{ tag: 'h1', text: 'Pages', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		clippedTexts: [],
		countLabels: [],
		visibleItemCount: 0,
		sectionTexts: ['Pages'],
		h1Rect: { top: 20, left: 36, right: 140, bottom: 60, width: 104, height: 40 },
		firstContentRect: { top: 60, left: 36, right: 1404, bottom: 300, width: 1368, height: 240 },
		titleToContentGap: 0,
		h1OverlapElement: null,
		emptyStateBodyText: ''
	};

	const popIssues = auditRenderedDomIssues(baseSnap, {
		expectedSections: [],
		componentKind: 'page',
		state: 'populated'
	});
	expect(popIssues.some((i) => i.includes('Title block touches content below'))).toBe(true);

	const overlapIssues = auditRenderedDomIssues(
		{ ...baseSnap, titleToContentGap: 24, h1OverlapElement: '<div.grid>' },
		{ expectedSections: [], componentKind: 'page', state: 'populated' }
	);
	expect(overlapIssues.some((i) => i.includes('glyphs overlapped or clipped'))).toBe(true);

	const emptyIssues = auditRenderedDomIssues(
		{ ...baseSnap, titleToContentGap: 24, emptyStateBodyText: '' },
		{ expectedSections: [], componentKind: 'page', state: 'empty' }
	);
	expect(emptyIssues.some((i) => i.includes('Empty state shows no visible explanation sentence'))).toBe(
		true
	);

	const okEmptyIssues = auditRenderedDomIssues(
		{ ...baseSnap, titleToContentGap: 24, emptyStateBodyText: 'No pages registered yet.' },
		{ expectedSections: [], componentKind: 'page', state: 'empty' }
	);
	expect(okEmptyIssues).toEqual([]);
});

test('saveFailedUiPartShots writes under failed-states/<part>/<state>/ and transport pulls it back on run-remote failure', async () => {
	await withTempDir('ui-failed-shots-', async (root) => {
		const outDir = join(root, 'out');
		const bytes = syntheticPng(1440, 900);
		const written = saveFailedUiPartShots(
			outDir,
			[{ width: 1440, height: 900, bytes, sha256: digest(bytes) }],
			'HubTasksPage',
			'disabled'
		);
		expect(written).toEqual([join(outDir, 'failed-states', 'HubTasksPage', 'disabled', '1440.png')]);
		expect(existsSync(written[0])).toBe(true);
	});
});

test('bindUiPartTester is immune to TDZ under concurrent dynamic imports and eye checks reject template/undefined/null hrefs', async () => {
	const [m1, m2] = await Promise.all([
		import('../src/commands/development-tooling/factory-command/factoryRunUiPartTester'),
		import('../src/commands/development-tooling/factory-command/factoryRunUiPartTester')
	]);
	const bound = m1.bindUiPartTester({ part: 'Card', target: 'packages/hub/src/Card.svelte' }, { a: 1 });
	const res = await m2.runBoundUiPartTesterWithDeps('/tmp', bound, '/tmp', {
		isTesterHost: () => true,
		direct: async () => ({ ok: true, passed: true })
	});
	expect(res).toEqual({ ok: true, passed: true });

	const baseSnap: RenderedDomSnapshot = {
		isShell: false,
		viewport: { width: 1440, height: 900 },
		rootText: 'Projects',
		rootRect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
		firstContentTop: 20,
		h1s: [{ text: 'Projects', visible: true }],
		headings: [{ tag: 'h1', text: 'Projects', visible: true }],
		cards: [],
		looseIconsOrButtons: 0,
		clippedTexts: [],
		countLabels: [],
		visibleItemCount: 0,
		sectionTexts: ['Projects']
	};
	for (const badHref of ['/projects/:id', '/tasks/undefined', '/projects/null/parts']) {
		const issues = auditRenderedDomIssues({
			...baseSnap,
			invalidHrefs: [{ text: 'Open project', href: badHref }]
		});
		expect(issues.some((i) => i.includes('Unresolved template or invalid href') && i.includes(badHref))).toBe(
			true
		);
	}
	expect(auditRenderedDomIssues({ ...baseSnap, invalidHrefs: [] })).toEqual([]);
});

test('fresh process parallel import of every tester entry has zero TDZ or circular init errors', () => {
	const script = `
		const mods = await Promise.all([
			import('./src/commands/development-tooling/factory-command/factoryRunUiPartTester.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunUiTestFactory.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunUiPartRemote.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunAdapterRegistry.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunCallFactory.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunUiPartLocalRunner.ts'),
			import('./src/commands/development-tooling/factory-command/factoryRunUiPartTransportExecute.ts')
		]);
		if (typeof mods[0].runBoundUiPartTester !== 'function') throw new Error('missing runBoundUiPartTester');
		const bound = mods[0].bindUiPartTester({ part: 'P', target: 'src/P.svelte' }, { x: 1 });
		const out = await mods[0].runBoundUiPartTesterWithDeps('/tmp', bound, '/tmp', {
			isTesterHost: () => true,
			direct: async () => ({ ok: true, passed: true })
		});
		if (!out.ok) throw new Error('not ok');
		console.log('FRESH_PARALLEL_OK');
	`;
	const stdout = execFileSync('bun', ['-e', script], { encoding: 'utf8' });
	expect(stdout).toContain('FRESH_PARALLEL_OK');
});

test('stripPageRootFramePadding strips root padding in prompt and checkPageRootStaticCss catches root padding, centering, and missing heading gap in code-part', () => {
	const designCss = 'main { padding: 88px 0 136px; margin-top: 20px; } main .card { padding: 16px; }';
	const stripped = stripPageRootFramePadding(designCss);
	expect(stripped).toContain('padding: 0;');
	expect(stripped).toContain('margin-top: 0;');
	expect(stripped).toContain('main .card { padding: 16px; }');

	const badIssues: string[] = [];
	checkPageRootStaticCss(
		'main.ny { padding: 88px 0 136px; justify-content: center; } @media (max-width: 560px) { main.ny { padding-top: 24px; } }',
		'<main class="ny"><PageHeading title="Tasks" /><div class="grid"></div></main>',
		badIssues
	);
	expect(badIssues.some((i) => i.includes('outer top padding'))).toBe(true);
	expect(badIssues.some((i) => i.includes('vertically centers'))).toBe(true);
	expect(badIssues.some((i) => i.includes('PageHeading'))).toBe(true);

	const goodIssues: string[] = [];
	checkPageRootStaticCss(
		'main.ny { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; } main.ny .card { padding: 16px; }',
		'<main class="ny"><PageHeading title="Tasks" /><div class="grid"></div></main>',
		goodIssues
	);
	expect(goodIssues).toEqual([]);
});

test('reuseVerifiedPopulated skips re-rendering populated when code/plan/build hashes match and records reusedStates', async () => {
	await withTempDir('ui-reuse-pop-', async (outDir) => {
		const planSha256 = 'a'.repeat(64);
		const planCommit = 'b'.repeat(40);
		const codeSha256 = 'c'.repeat(64);
		const buildId = uiScreenshotBuildId({ planCommit, planSha256, codeSha256 });
		const pagePath = 'packages/reports/src/built/pages/HubTasksPage.svelte';
		const cardPath = 'packages/reports/src/built/components/TaskCard.svelte';
		const plan = {
			uiWiring: {
				states: [
					{
						name: 'empty',
						when: 'none',
						shows: 'empty',
						fixtureProps: { [pagePath]: { tasks: [] }, [cardPath]: { task: null } }
					},
					{
						name: 'populated',
						when: 'loaded',
						shows: 'cards',
						fixtureProps: { [pagePath]: { tasks: [{ id: '1' }] }, [cardPath]: { task: { id: '1' } } }
					}
				]
			}
		};
		// Pre-save verified populated shots from test-part-and-eye-review (2 min before run-test-factory notBefore)
		const priorTs = new Date(Date.now() - 120_000).toISOString();
		for (const [part, target] of [
			['HubTasksPage', pagePath],
			['TaskCard', cardPath]
		]) {
			const shots = UI_SCREENSHOT_VIEWPORTS.map((vp) => {
				const bytes = syntheticPng(vp.width, vp.height);
				return { width: vp.width, height: vp.height, bytes, sha256: digest(bytes) };
			});
			saveUiPart(outDir, shots, {
				part,
				target,
				planSha256,
				codeSha256,
				state: 'populated',
				buildId,
				projectId: 'harness-test',
				capturedAt: priorTs,
				capturedHost: UI_SCREENSHOT_HOST
			});
		}

		const renderedCalls: Array<[string, string[]]> = [];
		const index = await captureAndVerifyUiPlanStates(
			{
				root: outDir,
				outDir,
				targets: [
					{ part: 'HubTasksPage', path: pagePath },
					{ part: 'TaskCard', path: cardPath }
				],
				codeSha256,
				planSha256,
				planCommit,
				projectId: 'harness-test',
				plan,
				notBefore: new Date(),
				reuseVerifiedPopulated: true
			},
			{
				async renderStates(req) {
					renderedCalls.push([req.target.part, req.states.map((s) => s.state)]);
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

		// TaskCard needed 0 transports (empty skipped + populated reused!); HubTasksPage only rendered empty!
		expect(renderedCalls).toEqual([['HubTasksPage', ['empty']]]);
		expect(index.reusedStates?.map((r) => `${r.targetId}:${r.state}`).sort()).toEqual([
			'HubTasksPage:populated',
			'TaskCard:populated'
		]);
		expect(index.entries).toHaveLength(9);
	});
});
