import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { EXTENDED_HANDLERS } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import {
	hostOutsideAdapter,
	unwiredOutsideActions
} from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { bindUiTestChild } from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import { testerBag } from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTestsChecks';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { withTempDir, withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import { syntheticPng } from './support/syntheticPng';
import { saveUiPart } from '../src/commands/development-tooling/factory-command/factoryRunUiPartCapture';
import {
	UI_SCREENSHOT_HOST,
	UI_SCREENSHOT_VIEWPORTS
} from '../src/commands/development-tooling/factory-command/factoryRunUiScreenshotProof';
import {
	boundUiTestFactoryHandler,
	plannedStateProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiTestFactory';
import { executeFinishBuild } from '../output/built-factories/UIBuildFactory/steps/finish-build/finish-build';

const item = 'UI-1042';
const branch = 'build/' + item;
const pin = 'b'.repeat(40);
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
const parts = prepared.map((row) => row.part);
const files = [
	{
		path: header,
		content: '<section data-part="Header"><h2 data-part="Title">Welcome</h2></section>'
	},
	{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
];
const code = ' ' + JSON.stringify({ files }) + '\n';
const codeSha256 = createHash('sha256').update(code).digest('hex');
const moduleResult = {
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
	parts
};
const receipt = {
	item,
	branch,
	from: pin,
	file: 'build.json',
	status: 'initial',
	mock: false,
	parts
};
function seedReceipt(repo: TemporaryRepo) {
	writeFileSync(join(repo.root, 'seed.txt'), 'fixture');
	repo.git('add', '--', 'seed.txt');
	repo.git('commit', '-qm', 'seed');
	repo.git('switch', '-qc', branch);
	writeFileSync(join(repo.root, 'build.json'), JSON.stringify(receipt));
	repo.git('add', '--', 'build.json');
	repo.git('commit', '-qm', 'receipt');
	repo.git('switch', '-q', 'main');
}
async function workspace(repo: TemporaryRepo) {
	for (const layer of ['designs/factories', 'output/built-factories'])
		for (const name of ['UIBuildFactory', 'TestFactory'])
			cpSync(join(layer, name), join(repo.root, layer, name), { recursive: true });
	const specPath = join(repo.root, 'designs/factories/UIBuildFactory/factory.json');
	const spec = JSON.parse(readFileSync(specPath, 'utf8'));
	spec.flows = [
		{ name: 'gate', steps: ['run-module-unit-tests', 'land-wave', 'run-test-factory'] }
	];
	writeFileSync(specPath, JSON.stringify(spec));
	seedReceipt(repo);
	return join(repo.root, 'out');
}
function gateInputs() {
	return {
		item,
		planCommit: pin,
		projectId: 'test-hub',
		'ui-part-code': code,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'module-test-result': moduleResult,
		'part-review-result': {
			ok: true,
			passed: true,
			results: prepared.map((r) => ({
				part: r.part,
				target: r.path,
				testerPassed: true,
				eyeReviewPassed: true
			}))
		},
		'initial-receipt': receipt
	};
}

test('TestFactory requires the planned fixture for the exact target and state', () => {
	const request = {
		target: { part: 'TaskDetail', path: 'src/TaskDetail.svelte' },
		state: 'populated',
		visualFixture: {
			planState: {
				name: 'populated',
				fixtureProps: { 'src/TaskDetail.svelte': { task: { title: 'Fixture task' } } }
			}
		}
	};
	expect(plannedStateProps(request)).toEqual({ task: { title: 'Fixture task' } });
	for (const invalid of [
		{ ...request, visualFixture: { planState: undefined } },
		{ ...request, visualFixture: { planState: { name: 'empty', fixtureProps: {} } } },
		{ ...request, visualFixture: { planState: { name: 'populated', fixtureProps: {} } } }
	]) {
		expect(() => plannedStateProps(invalid)).toThrowError(
			/No planned fixture for src\/TaskDetail\.svelte in state populated/
		);
	}
});

test('registered TestFactory child captures each bound plan state with injected renderer', async () => {
	await withTempDir('ui-test-factory-state-', async (outDir) => {
		const states = ['empty', 'populated'];
		const plan = {
			states: states.map((name) => ({
				name,
				shows: name,
				fixtureProps: Object.fromEntries(prepared.map((row) => [row.path, {}]))
			}))
		};
		const inputs = {
			...gateInputs(),
			planCommit: pin,
			approvedPlan: plan,
			'landed-parts': { target: header, paths: [header, footer], parts }
		};
		const steps = [
			'load-target',
			'prepare-env',
			'run-target-steps',
			'check-handoff-seams',
			'run-baseline-compare',
			'diagnose-failures',
			'render-result-sheet',
			'gate-exit'
		].map((stepId) => ({ stepId, status: 'passed' }));
		const receipt = (mode: 'mock' | 'live') => ({
			name: 'TestFactory',
			mode,
			flow: mode === 'mock' ? 'mock-test' : 'ai-test',
			status: 'passed',
			receiptPath: join(outDir, 'sub-factories', 'TestFactory', mode, 'run-receipt.json'),
			costUsd: 0,
			paidCalls: 0,
			steps
		});
		const request = bindUiTestChild(
			{ ...inputs, target: header, modes: ['mock', 'live'], budgetUsd: 0.5 },
			{
				factory: 'TestFactory',
				status: 'passed',
				modes: ['mock', 'live'],
				receipts: { mock: receipt('mock'), live: receipt('live') }
			},
			inputs
		);
		const captured: string[] = [];
		const handler = boundUiTestFactoryHandler({
			renderState: async (req) => {
				expect(plannedStateProps(req)).toEqual({});
				captured.push(req.target.part + ':' + req.state);
				const shots = UI_SCREENSHOT_VIEWPORTS.map(({ width, height }) => {
					const bytes = syntheticPng(width, height);
					return { width, height, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
				});
				saveUiPart(req.outDir, shots, {
					part: req.target.part,
					target: req.target.path,
					planSha256: req.planSha256,
					codeSha256: req.codeSha256,
					state: req.state,
					projectId: req.projectId,
					capturedHost: UI_SCREENSHOT_HOST,
					capturedAt: new Date().toISOString(),
					buildId: req.buildId
				});
			}
		});
		const result = await handler(process.cwd(), request, outDir);
		expect(result).toMatchObject({ ok: true, passed: true, screenshots: { count: 18 } });
		expect(captured).toEqual(
			prepared.flatMap((row) => states.map((state) => row.part + ':' + state))
		);
	});
});

test('default host refuses test-factory:invoke without runner proof and writes nothing', async () => {
	await withTempRepo(async (repo) => {
		seedReceipt(repo);
		const host = hostOutsideAdapter(repo.root, join(repo.root, 'out'));
		for (const request of [
			{},
			{ target: header, modes: ['mock', 'live'], budgetUsd: 0.5 },
			{ target: header, modes: ['mock'], budgetUsd: 0, passed: true }
		]) {
			await expect(host('test-factory', 'invoke', request)).rejects.toMatchObject({
				code: 'E_ACTION_NOT_WIRED'
			});
		}
		expect(unwiredOutsideActions(['test-factory:invoke'])).toEqual([]);
		const handler = EXTENDED_HANDLERS['test-factory:invoke'];
		expect(handler, 'test-factory:invoke must be registered').toBeTypeOf('function');
		expect(existsSync(join(repo.root, 'out'))).toBe(false);
		expect(repo.git('status', '--porcelain')).toBe('');
	});
});
test('bound handler refuses a tampered budget and stale child receipts', async () => {
	await withTempRepo(async (repo) => {
		const bag = {
			'ui-part-code': code,
			'prepared-targets': prepared,
			'module-test-result': moduleResult,
			'landed-parts': { target: header, paths: [header, footer], parts }
		};
		const request = { ...bag, target: header, modes: ['mock', 'live'], budgetUsd: 0.5 };
		const child = {
			factory: 'TestFactory',
			status: 'passed',
			modes: ['mock', 'live'],
			receipts: { mock: {}, live: {} }
		};
		const bound = bindUiTestChild(request, child, bag);
		const handler = EXTENDED_HANDLERS['test-factory:invoke'];
		const out = join(repo.root, 'out');
		await expect(handler(repo.root, { ...bound, budgetUsd: 99 }, out)).rejects.toMatchObject({
			code: 'TEST_FACTORY_FAILED'
		});
		await expect(handler(repo.root, bound, out)).rejects.toMatchObject({
			code: 'TEST_FACTORY_FAILED'
		});
	});
});
test('mock handoff case 9: a failing part tester stops at PART_REVIEW_FAILED', async () => {
	await withTempDir('ui-test-factory-mock-', async (outDir) => {
		const testerCalls: Record<string, unknown>[] = [];
		const run = await runFactory('UIBuildFactory', {
			outDir,
			flow: 'build-approved-ui-page',
			mock: true,
			inputs: {
				name: 'Widget',
				from: 'main',
				parts: ['base', 'widget'],
				target: 'component',
				item: 'UI-1042',
				concurrency: 1,
				mode: 'create'
			},
			env: {},
			modelCaller: async () => {
				throw Error('Unexpected live call');
			},
			outsideAdapter: async (family, action, request) => {
				testerCalls.push({ family, action, request });
				return { ok: true, passed: false };
			},
			testActions: new Set(['part-tester:run'])
		});
		expect(run).toMatchObject({ status: 'failed', stoppedAt: 'test-part-and-eye-review' });
		expect(testerCalls).toEqual([
			{ family: 'part-tester', action: 'run', request: { part: 'base', target: 'component' } }
		]);
		expect(run.steps.find((s) => s.stepId === 'test-part-and-eye-review')).toMatchObject({
			status: 'failed',
			errorCode: 'PART_REVIEW_FAILED',
			error: expect.stringContaining('UI part tester returned no pass result')
		});
		expect(
			run.steps.find((s) => s.stepId === 'test-part-and-eye-review')?.fallback
		).toBeUndefined();
	});
});

test('testerBag preserves planPath and uiTheme for TestFactory live state renders', () => {
	const bag = testerBag(
		{
			planCommit: pin,
			planPath: 'output/build-plans/HubPagesShell/run-1/plan.json',
			planSha256,
			uiTheme: 'light',
			projectId: 'test-hub',
			'ui-part-code': code
		},
		planSha256
	);
	expect(bag).toMatchObject({
		planCommit: pin,
		planPath: 'output/build-plans/HubPagesShell/run-1/plan.json',
		planSha256,
		uiTheme: 'light',
		projectId: 'test-hub'
	});
});

test('finish-build accepts landed Svelte path for component/page build kind and still refuses mismatched targets', async () => {
	const baseInput = {
		'initial-receipt': {
			item: '3992nz',
			trackerItem: '3992nz',
			branch: 'build/3992nz',
			requestedBranch: 'build/3992nz',
			name: 'PageHeading',
			file: 'build.json',
			from: pin,
			target: 'component',
			parts: ['PageHeading'],
			mode: 'create',
			mock: false
		},
		'landed-parts': {
			branch: 'build/3992nz',
			remote: 'origin',
			target: 'packages/reports/src/built/components/PageHeading.svelte',
			parts: ['PageHeading'],
			updated: 1
		},
		'test-factory-result': { ok: true, passed: true }
	};
	const git = async () => ({ ok: true, branch: 'build/3992nz' });
	const out = await executeFinishBuild(baseInput, { git });
	expect((out.receipt as Record<string, unknown>).target).toBe('component');
	expect((out.receipt as Record<string, unknown>).status).toBe('completed');

	await expect(
		executeFinishBuild(
			{
				...baseInput,
				'initial-receipt': {
					...baseInput['initial-receipt'],
					target: 'packages/reports/src/built/components/Other.svelte'
				}
			},
			{ git }
		)
	).rejects.toThrow(/Landed target differs from the requested target/);

	// Reused read-only catalog components (e.g. PageHeading) are in initial.parts but not re-landed in landed.parts
	const reusedOk = await executeFinishBuild(
		{
			'initial-receipt': {
				...baseInput['initial-receipt'],
				target: 'page',
				parts: ['PageHeading', 'HubTaskDetailPage']
			},
			'landed-parts': {
				...baseInput['landed-parts'],
				target: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte',
				parts: ['HubTaskDetailPage']
			},
			reusedComponents: [{ part: 'PageHeading', componentName: 'PageHeading' }],
			'test-factory-result': { ok: true, passed: true }
		},
		{ git }
	);
	expect((reusedOk.receipt as Record<string, unknown>).status).toBe('completed');

	// Still refuses when a non-reused requested part is missing from landed.parts
	await expect(
		executeFinishBuild(
			{
				'initial-receipt': {
					...baseInput['initial-receipt'],
					target: 'page',
					parts: ['PageHeading', 'HubTaskDetailPage']
				},
				'landed-parts': {
					...baseInput['landed-parts'],
					target: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte',
					parts: ['HubTaskDetailPage']
				},
				'test-factory-result': { ok: true, passed: true }
			},
			{ git }
		)
	).rejects.toThrow(/Landed parts differ from the requested parts/);
});
