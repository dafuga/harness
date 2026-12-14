import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	checkedUiModuleResult,
	runUiModuleTests,
	uiTestChild
} from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import {
	testerBag,
	uiTarget
} from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTestsChecks';
import {
	compileUiPartComponents,
	parseUiPartCandidate
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTesterBundle';
import { uiPartTransportInputFromBag } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTrackerRunner';
import { stageUiPartBundle } from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransportPlan';
import { loadUiPartRemoteStage } from '../src/commands/development-tooling/factory-command/factoryRunUiPartRemoteStage';
import {
	UI_PART_REMOTE_STAGE_ROOT,
	verifyUiPartProof
} from '../src/commands/development-tooling/factory-command/factoryRunUiPartTransport';
import {
	uiRegistryEvidence
} from '../src/commands/development-tooling/factory-command/factoryRunUiRegistryUpdate';
import { buildReconstructedBag } from '../src/commands/development-tooling/factory-command/factoryRunResumeBag';
import { buildPreparedTargetsFromCode } from '../src/commands/development-tooling/factory-command/factoryRunResumeTargets';
import { stageNonGitBuildInputs } from '../src/commands/development-tooling/factory-command/factoryRunNonGitInputs';
import { parseWaveFiles } from '../src/commands/development-tooling/factory-command/factoryRunUiWaveCommit';
import { mergeUiBundleFiles, resolveLockedBundleSeeds } from '../src/commands/development-tooling/factory-command/uiWiringBundleMerge';
import {
	computePreservedNonFailingFiles,
	resolveCodePartAcceptedSeeds
} from '../src/commands/development-tooling/factory-command/uiWiringRunBuild';

const NOTICE_PATH = 'packages/reports/src/built/components/InlineNotice.svelte';
const ACTION_BTN_PATH = 'packages/reports/src/built/components/ActionButton.svelte';
const ACTION_BTN_TYPES_PATH = 'packages/reports/src/built/components/ActionButton.types.ts';
const EXTRA_PATH = 'packages/reports/src/built/components/UnknownExtra.svelte';
const PLAN_SHA = 'a'.repeat(64);

const ACTION_BTN_TYPES = `export interface ActionButtonProps {
	label: string;
	variant?: 'primary' | 'secondary' | 'destructive' | 'link';
	busyLabel?: string | null;
	disabledReason?: string | null;
	href?: string | null;
	onClick?: () => void;
}`;

const ACTION_BTN_SVELTE = `<script lang="ts">
	import type { ActionButtonProps } from './ActionButton.types';
	let { label, variant = 'primary', busyLabel = null, disabledReason = null, href = null, onClick }: ActionButtonProps = $props();
</script>
<div data-part="ActionButton">
	{#if typeof href === 'string' && href.startsWith('https://')}
		<a class="ab-btn ab-btn--link" href={href} target="_blank" rel="noopener noreferrer">{label}</a>
	{:else if typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/\\\\')}
		<a class="ab-btn ab-btn--link" href={href}>{label}</a>
	{:else}
		<button class="ab-btn" type="button" data-variant={variant} data-busy={busyLabel ? 'true' : undefined} data-action="onClick" onclick={onClick}>{busyLabel ?? label}</button>
	{/if}
	{#if disabledReason}<p class="ab-reason">{disabledReason}</p>{/if}
</div>`;

const INLINE_NOTICE_SVELTE = `<script lang="ts">
	import ActionButton from './ActionButton.svelte';
	let { message = '', tone = 'info', busy = false, actions = [], onAction }: {
		message?: string;
		tone?: string;
		busy?: boolean;
		actions?: Array<{ id: string; label: string; href?: string | null }>;
		onAction?: () => void;
	} = $props();
</script>
<div class="in-notice" data-part="InlineNotice" data-tone={tone} aria-busy={busy ? 'true' : undefined}>
	<p data-field="message">{message}</p>
	<div class="in-actions" data-field="actions">
		{#each actions.slice(0, 2) as action (action.id)}
			<ActionButton label={action.label} href={action.href} onClick={onAction} />
		{/each}
	</div>
</div>`;

const dirs: string[] = [];
afterEach(() => {
	delete process.env.HARNESS_ACCEPTED_LIST_PATH;
	delete process.env.HARNESS_ACCEPTED_BUILDS_DIR;
	while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function setupAcceptedActionButton(): string {
	const dir = mkdtempSync(join(tmpdir(), 'locked-child-chain-'));
	dirs.push(dir);
	const runDir = join(dir, 'builds', '140700', 'ActionButton', 'resume-141610');
	mkdirSync(runDir, { recursive: true });
	writeFileSync(
		join(runDir, 'run-receipt.json'),
		JSON.stringify({
			status: 'passed',
			actions: [
				{
					action: 'module-tests:invoke',
					request: {
						part: JSON.stringify({
							files: [
								{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
								{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
							]
						})
					}
				}
			]
		})
	);
	const listPath = join(dir, 'v13.txt');
	writeFileSync(listPath, 'ActionButton 140700/ActionButton/resume-141610\n');
	process.env.HARNESS_ACCEPTED_LIST_PATH = listPath;
	process.env.HARNESS_ACCEPTED_BUILDS_DIR = join(dir, 'builds');
	return dir;
}

function makeBag(files: Array<{ path: string; content: string }>) {
	const code = JSON.stringify({ files });
	const prepared = [
		{
			part: 'InlineNotice',
			path: NOTICE_PATH,
			target: NOTICE_PATH,
			planSha256: PLAN_SHA,
			componentName: 'InlineNotice',
			content: 'InlineNotice',
			sharedDependencies: ['ActionButton']
		}
	];
	const judgeRows = prepared.map((row) => ({ ...row, status: 'pending-review' as const }));
	const approvedPlan = {
		uiWiring: {
			target: 'InlineNotice',
			kind: 'component',
			bindings: [
				{ component: NOTICE_PATH, kind: 'field', prop: 'message' },
				{ component: NOTICE_PATH, kind: 'field', prop: 'tone' },
				{ component: NOTICE_PATH, kind: 'field', prop: 'busy' },
				{ component: NOTICE_PATH, kind: 'field', prop: 'actions' },
				{ component: NOTICE_PATH, kind: 'action', prop: 'onAction' },
				{ component: ACTION_BTN_PATH, kind: 'field', prop: 'label' },
				{ component: ACTION_BTN_PATH, kind: 'field', prop: 'variant' },
				{ component: ACTION_BTN_PATH, kind: 'field', prop: 'busyLabel' },
				{ component: ACTION_BTN_PATH, kind: 'field', prop: 'disabledReason' },
				{ component: ACTION_BTN_PATH, kind: 'field', prop: 'href' },
				{ component: ACTION_BTN_PATH, kind: 'action', prop: 'onClick' }
			]
		}
	};
	return {
		item: 'inline-notice-item',
		planCommit: 'b'.repeat(40),
		planSha256: PLAN_SHA,
		'prepared-targets': prepared,
		'judge-rows': judgeRows,
		'ui-part-code': code,
		part: code,
		approvedPlan
	};
}

describe('locked child building blocks across module-tests, part-tester, registry, and test-factory', () => {
	it('passes target + locked ActionButton (.svelte + .types.ts) through the full chain with prepared-only evidence and complete-bundle codeSha256', async () => {
		const root = setupAcceptedActionButton();
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
		]);
		const expectedSha = createHash('sha256').update(bag['ui-part-code']).digest('hex');

		// 1. run-module-unit-tests + checkedUiModuleResult
		const modResult = await runUiModuleTests(root, bag);
		expect(modResult.codeSha256).toBe(expectedSha);
		expect(modResult.paths).toEqual([NOTICE_PATH]);
		expect(modResult.parts).toEqual(['InlineNotice']);
		expect(checkedUiModuleResult(modResult, bag, ['mock'])).toBe(modResult);

		// 2. test-part-and-eye-review bundle parsing + compilation
		const testerReq = {
			...bag,
			part: 'InlineNotice',
			target: NOTICE_PATH,
			'module-test-result': modResult
		};
		const parsedCandidate = parseUiPartCandidate(testerReq);
		const lockedSeeds = resolveLockedBundleSeeds(root, testerReq);
		const modules = compileUiPartComponents(root, parsedCandidate, lockedSeeds);
		expect(modules.has('/' + NOTICE_PATH)).toBe(true);
		expect(modules.has('/' + ACTION_BTN_PATH)).toBe(true);
		expect(modules.has('/' + ACTION_BTN_TYPES_PATH)).toBe(true);

		// 3. land-wave / uiRegistryEvidence (only InlineNotice in evidence; ActionButton untouched)
		const fullBag = {
			...bag,
			'module-test-result': modResult,
			'landed-parts': { target: NOTICE_PATH, paths: [NOTICE_PATH], parts: ['InlineNotice'] }
		};
		const evidence = uiRegistryEvidence(fullBag);
		expect(evidence.parts).toEqual(['InlineNotice']);
		expect(evidence.paths).toEqual([NOTICE_PATH]);
		expect(evidence.codeSha256).toBe(expectedSha);

		// 4. run-test-factory: uiTarget + uiTestChild + testerBag preserves approvedPlan for locked seeds
		const target = uiTarget(fullBag);
		expect(target).toEqual({ target: NOTICE_PATH, codeSha256: expectedSha, planSha256: PLAN_SHA });
		const child = uiTestChild(fullBag);
		const runOut = await child.outsideAdapter('run-target-factory', 'run', {
			name: 'ModuleUnitTestFactory'
		});
		expect(runOut.ok).toBe(true);
		expect(child.checked()).toBe(true);
		const tBag = testerBag(fullBag, PLAN_SHA);
		expect(tBag.approvedPlan).toEqual(bag.approvedPlan);
	});

	it('fails when a locked child file is modified by even one byte', async () => {
		const root = setupAcceptedActionButton();
		const tamperedButton = ACTION_BTN_SVELTE + '\n<!-- tampered -->';
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: tamperedButton },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
		]);

		await expect(runUiModuleTests(root, bag)).rejects.toThrow(/Locked building block was modified/i);

		const lockedSeeds = resolveLockedBundleSeeds(root, bag);
		const fakeMod = {
			ok: true,
			passed: true,
			status: 'passed',
			codeSha256: createHash('sha256').update(bag['ui-part-code']).digest('hex'),
			planSha256: PLAN_SHA,
			paths: [NOTICE_PATH],
			parts: ['InlineNotice']
		};
		const parsed = parseUiPartCandidate({
			...bag,
			part: 'InlineNotice',
			target: NOTICE_PATH,
			'module-test-result': fakeMod
		});
		expect(() => compileUiPartComponents(root, parsed, lockedSeeds)).toThrow(
			/locked building block was modified/i
		);
	});

	it('fails when an unknown extra component (neither target nor locked) is in the bundle', async () => {
		const root = setupAcceptedActionButton();
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES },
			{ path: EXTRA_PATH, content: '<div data-part="UnknownExtra">extra</div>' }
		]);

		await expect(runUiModuleTests(root, bag)).rejects.toThrow(/Unexpected file in ui-part-code/i);

		const lockedSeeds = resolveLockedBundleSeeds(root, bag);
		const fakeMod = {
			ok: true,
			passed: true,
			status: 'passed',
			codeSha256: createHash('sha256').update(bag['ui-part-code']).digest('hex'),
			planSha256: PLAN_SHA,
			paths: [NOTICE_PATH],
			parts: ['InlineNotice']
		};
		const parsed = parseUiPartCandidate({
			...bag,
			part: 'InlineNotice',
			target: NOTICE_PATH,
			'module-test-result': fakeMod
		});
		expect(() => compileUiPartComponents(root, parsed, lockedSeeds)).toThrow(
			/unexpected or duplicate file/i
		);
	});

	it('keeps every NEW part in paths/parts for a multi-part page (Scheduled: HubScheduledPage, ScheduledCard, ScheduledCalendar)', async () => {
		const root = mkdtempSync(join(tmpdir(), 'multipart-page-'));
		dirs.push(root);
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const cardPath = 'packages/reports/src/built/components/ScheduledCard.svelte';
		const calPath = 'packages/reports/src/built/components/ScheduledCalendar.svelte';
		const prepared = [
			{ part: 'HubScheduledPage', path: pagePath, target: pagePath, planSha256: PLAN_SHA, componentName: 'HubScheduledPage', content: 'HubScheduledPage', sharedDependencies: ['ScheduledCard', 'ScheduledCalendar'] },
			{ part: 'ScheduledCard', path: cardPath, target: cardPath, planSha256: PLAN_SHA, componentName: 'ScheduledCard', content: 'ScheduledCard', sharedDependencies: [] },
			{ part: 'ScheduledCalendar', path: calPath, target: calPath, planSha256: PLAN_SHA, componentName: 'ScheduledCalendar', content: 'ScheduledCalendar', sharedDependencies: [] }
		];
		const code = JSON.stringify({
			files: [
				{ path: pagePath, content: '<main data-part="HubScheduledPage">Scheduled</main>' },
				{ path: cardPath, content: '<article data-part="ScheduledCard">Card</article>' },
				{ path: calPath, content: '<section data-part="ScheduledCalendar">Cal</section>' }
			]
		});
		const bag = {
			item: 'scheduled-item',
			planSha256: PLAN_SHA,
			'prepared-targets': prepared,
			'judge-rows': prepared.map((r) => ({ ...r, status: 'pending-review' as const })),
			'ui-part-code': code,
			part: code
		};
		const modResult = await runUiModuleTests(root, bag);
		expect(modResult.parts).toEqual(['HubScheduledPage', 'ScheduledCard', 'ScheduledCalendar']);
		expect(modResult.paths).toEqual([pagePath, cardPath, calPath]);
		expect(checkedUiModuleResult(modResult, bag, ['mock'])).toBe(modResult);
	});

	it('ships lockedFiles through the real transport (uiPartTransportInputFromBag -> stageUiPartBundle -> loadUiPartRemoteStage) and verifies without accepted/v13.txt on the remote host', async () => {
		const root = setupAcceptedActionButton();
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
		]);
		const modResult = await runUiModuleTests(root, bag);
		const bagWithMod = { ...bag, 'module-test-result': modResult };

		// Parent resolves lockedFiles from `root` (where accepted/v13.txt exists) via the real transport builder.
		const transportInput = uiPartTransportInputFromBag(
			bagWithMod,
			{ part: 'InlineNotice', target: NOTICE_PATH },
			root
		);
		expect(transportInput.lockedFiles?.map((f) => f.path)).toEqual([
			ACTION_BTN_PATH,
			ACTION_BTN_TYPES_PATH
		]);

		const manifest = verifyUiPartProof(transportInput, { host: 'test-render-worker' });
		expect(manifest.lockedFilesSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(manifest.files.map((f) => f.path)).toEqual([
			NOTICE_PATH,
			ACTION_BTN_PATH,
			ACTION_BTN_TYPES_PATH
		]);

		// Stage & reload on a remote host where accepted/v13.txt is completely absent.
		const stageRoot = mkdtempSync(join(tmpdir(), 'locked-transport-stage-'));
		dirs.push(stageRoot);
		const staged = stageUiPartBundle(transportInput, {
			localRepoRoot: root,
			remoteRepoDir: 'remote/no-accepted-dir',
			host: 'test-render-worker'
		});
		dirs.push(staged.stageDir);
		const remoteStageParent = join(stageRoot, UI_PART_REMOTE_STAGE_ROOT);
		const remoteStageDir = join(remoteStageParent, manifest.runId);
		mkdirSync(remoteStageParent, { recursive: true });
		cpSync(staged.stageDir, remoteStageDir, { recursive: true });
		delete process.env.HARNESS_ACCEPTED_LIST_PATH;
		delete process.env.HARNESS_ACCEPTED_BUILDS_DIR;

		const loaded = loadUiPartRemoteStage(remoteStageDir, {
			planCommit: bag.planCommit,
			part: 'InlineNotice',
			target: NOTICE_PATH,
			allowVitestTesterFallback: true
		});
		expect(loaded.manifest.lockedFilesSha256).toBe(manifest.lockedFilesSha256);
		expect(Array.isArray(loaded.request.lockedFiles)).toBe(true);

		// Missing accepted list on parent fails closed with a clear secret-safe error (no home/root path).
		let unresolvedMsg = '';
		try {
			uiPartTransportInputFromBag(bagWithMod, { part: 'InlineNotice', target: NOTICE_PATH }, stageRoot);
		} catch (err) {
			unresolvedMsg = err instanceof Error ? err.message : String(err);
		}
		expect(unresolvedMsg).toMatch(/Unresolved locked building block/);
		expect(unresolvedMsg).not.toContain(stageRoot);
	});

	it('(A) keeps locked building blocks locked during visualRepair rounds (including with coordinatorFindings)', () => {
		const root = setupAcceptedActionButton();
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
		]);
		const seeded = resolveCodePartAcceptedSeeds(root, bag.approvedPlan.uiWiring as never, {
			mock: false,
			draft: false,
			visualRepair: true
		});
		const lockedSeeds = new Map([...seeded.entries()].filter(([, s]) => s.locked));
		expect(seeded.size).toBe(lockedSeeds.size);
		expect(lockedSeeds.has(ACTION_BTN_PATH)).toBe(true);
		expect(lockedSeeds.has(ACTION_BTN_TYPES_PATH)).toBe(true);
		expect(resolveLockedBundleSeeds(root, { approvedPlan: { uiWiring: {} } }).size).toBe(0);

		// Even when coordinatorFindings unlocks preserveNonFailingFiles, lockedSeeds keeps ActionButton byte-for-byte locked.
		const preserved = computePreservedNonFailingFiles(
			[
				{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
				{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE }
			],
			{ failingParts: ['InlineNotice'], coordinatorFindings: 'Adjust spacing on notice' }
		);
		expect(preserved.size).toBe(0);

		const mergeBase = new Map([
			[NOTICE_PATH, INLINE_NOTICE_SVELTE],
			[ACTION_BTN_PATH, ACTION_BTN_SVELTE],
			[ACTION_BTN_TYPES_PATH, ACTION_BTN_TYPES]
		]);
		const modelAttempt = JSON.stringify({
			files: [
				{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE + '\n<!-- repaired -->' },
				{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE + '\n<!-- illegal edit -->' }
			]
		});
		const merged = mergeUiBundleFiles(mergeBase, modelAttempt, lockedSeeds, preserved);
		expect(merged).toBeDefined();
		expect(merged!.files.get(ACTION_BTN_PATH)).toBe(ACTION_BTN_SVELTE);
		expect(merged!.files.get(NOTICE_PATH)).toContain('<!-- repaired -->');
		expect(merged!.lockedViolations.some((v) => v.includes(ACTION_BTN_PATH))).toBe(true);
	});

	it('(B)+(C)+(D) passes root to uiTestChild, keeps approvedPlan & excludes locked files on resume reconstruction, and fails closed when v13.txt/plan is missing', async () => {
		const root = setupAcceptedActionButton();
		const bag = makeBag([
			{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
			{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
			{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES }
		]);

		// (B) uiTestChild passes explicit root through to runModuleUnitTestFactory
		const modResult = await runUiModuleTests(root, bag);
		const fullBag = {
			...bag,
			'module-test-result': modResult,
			'landed-parts': { target: NOTICE_PATH, paths: [NOTICE_PATH], parts: ['InlineNotice'] }
		};
		const child = uiTestChild(fullBag, undefined, root);
		const childOut = await child.outsideAdapter('run-target-factory', 'run', {
			name: 'ModuleUnitTestFactory'
		});
		expect(childOut.ok).toBe(true);

		// (C) buildPreparedTargetsFromCode excludes locked ActionButton.svelte & ActionButton.types.ts
		const rebuilt = buildPreparedTargetsFromCode(
			bag['ui-part-code'],
			PLAN_SHA,
			['InlineNotice'],
			bag.approvedPlan
		);
		expect(rebuilt?.prepared.map((r) => r.part)).toEqual(['InlineNotice']);
		expect(rebuilt?.prepared.map((r) => r.path)).toEqual([NOTICE_PATH]);

		// (C) buildReconstructedBag preserves approvedPlan, uiWiring, reusedComponents
		const recon = buildReconstructedBag({
			initialPlan: { item: 'inline-notice-item', name: 'InlineNotice', target: 'component' },
			validateReq: undefined,
			expectedInputs: {
				approvedPlan: bag.approvedPlan,
				uiWiring: bag.approvedPlan.uiWiring,
				reusedComponents: [{ path: ACTION_BTN_PATH }]
			},
			lastCode: bag['ui-part-code'],
			landedPartNames: ['InlineNotice'],
			stoppedAt: 'test-part-and-eye-review',
			receipt: {}
		});
		expect(recon.bag.approvedPlan).toEqual(bag.approvedPlan);
		expect(recon.bag.uiWiring).toEqual(bag.approvedPlan.uiWiring);
		expect(recon.bag.reusedComponents).toEqual([{ path: ACTION_BTN_PATH }]);

		// (D) resolveLockedBundleSeeds with requirePlan fails closed without a plan
		expect(() => resolveLockedBundleSeeds(root, {}, { requirePlan: true })).toThrow(
			/E_MISSING_PLAN_FOR_LOCKED_SEEDS/
		);

		// (D) stageNonGitBuildInputs refuses missing v13.txt when plan requires locked ActionButton
		const emptyRoot = mkdtempSync(join(tmpdir(), 'missing-v13-'));
		dirs.push(emptyRoot);
		const pinsDir = join(emptyRoot, 'output', 'ember', 'opus', 'pins');
		mkdirSync(pinsDir, { recursive: true });
		writeFileSync(join(pinsDir, 'InlineNotice.input.json'), JSON.stringify({ approvedPlan: bag.approvedPlan }));
		const outDir = join(emptyRoot, 'out');
		mkdirSync(outDir, { recursive: true });
		expect(() =>
			stageNonGitBuildInputs({
				cwd: emptyRoot,
				factoryName: 'UIBuildFactory',
				outDir,
				inputs: { approvedPlan: bag.approvedPlan },
				env: {}
			})
		).toThrow(/E_MISSING_LOCKED_CATALOG/);
	});

	it('(E) parseWaveFiles accepts locked/companion .css and .types.ts alongside their .svelte owner and rejects orphan .css', () => {
		const cssPath = ACTION_BTN_PATH.replace('.svelte', '.css');
		const okBundle = JSON.stringify({
			files: [
				{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
				{ path: ACTION_BTN_PATH, content: ACTION_BTN_SVELTE },
				{ path: ACTION_BTN_TYPES_PATH, content: ACTION_BTN_TYPES },
				{ path: cssPath, content: '.ab-btn { width: 100%; }' }
			]
		});
		expect(parseWaveFiles(okBundle).map((f) => f.path)).toEqual([
			NOTICE_PATH,
			ACTION_BTN_PATH,
			ACTION_BTN_TYPES_PATH,
			cssPath
		]);

		const orphanCss = JSON.stringify({
			files: [
				{ path: NOTICE_PATH, content: INLINE_NOTICE_SVELTE },
				{ path: 'packages/reports/src/built/components/Orphan.css', content: '.x {}' }
			]
		});
		expect(() => parseWaveFiles(orphanCss)).toThrow(/Invalid generated file path for wave commit/);
	});
});
