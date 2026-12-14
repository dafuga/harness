import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { factoriesFromGitDiff, runTestFactoryGate } from '../scripts/check-test-factory';
import { checkPlan } from '../scripts/shared-checks/checkPlanning';
import {
	changedFactories,
	DEFAULT_TEST_FACTORY_BUDGET_USD,
	DEFAULT_TEST_FACTORY_MAX_MODEL,
	testFactoryChecks
} from '../scripts/shared-checks/checkTestFactory';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import type {
	FactoryRunOptions,
	FactoryRunReceipt
} from '../src/commands/development-tooling/factory-command/factoryRun.types';

function git(cwd: string, ...args: string[]): string {
	const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
	if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(' ')} failed`);
	return result.stdout.trim();
}

function writeFile(root: string, rel: string, content: string): void {
	const target = join(root, rel);
	mkdirSync(join(target, '..'), { recursive: true });
	writeFileSync(target, content, 'utf8');
}

function bunBin(): string {
	const homeBun = join(homedir(), '.bun/bin/bun');
	return existsSync(homeBun) ? homeBun : 'bun';
}

function makeReceipt(overrides: Partial<FactoryRunReceipt> = {}): FactoryRunReceipt {
	return {
		name: 'TestFactory',
		flow: 'ai-test',
		mode: 'live',
		status: 'passed',
		costUsd: 0.01,
		paidCalls: 1,
		modelCalls: 1,
		steps: [{ stepId: 'gate-exit', status: 'passed', attempts: 1, costUsd: 0.01, outputs: [] }],
		actions: [],
		receiptPath: '/tmp/run-receipt.json',
		...overrides
	};
}

function initFactoryFixtureRepo(): { repo: string; base: string } {
	const repo = mkdtempSync(join(tmpdir(), 'harness-check-plan-tf-'));
	git(repo, 'init', '-b', 'main');
	git(repo, 'config', 'user.email', 'test@harness.local');
	git(repo, 'config', 'user.name', 'Test');
	const units =
		'{"schemaVersion":1,"workspaces":[{"name":"","root":"."}],"tests":["test/"],"global":[],"ignored":["designs/factories/","output/built-factories/"],"references":[]}';
	writeFile(repo, 'package.json', '{"name":"fixture","type":"module"}');
	writeFile(repo, 'harness.units.json', units);
	writeFile(repo, 'designs/factories/TestFactory/factory.json', '{"name":"TestFactory"}');
	writeFile(
		repo,
		'output/built-factories/TestFactory/steps/gate-exit/gate-exit.ts',
		'export const ok = 1;\n'
	);
	writeFile(repo, 'designs/factories/DemoFactory/factory.json', '{"name":"DemoFactory","v":1}');
	writeFile(repo, 'src/value.ts', 'export const value = 1;\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	return { repo, base: git(repo, 'rev-parse', 'HEAD') };
}

describe('changedFactories and testFactoryChecks', () => {
	const head = new Set([
		'designs/factories/TestFactory/factory.json',
		'output/built-factories/TestFactory/steps/gate-exit/gate-exit.ts',
		'designs/factories/DesignFactory/factory.json',
		'output/built-factories/DesignFactory/steps/read-brief/read-brief.ts',
		'designs/factories/UIPlanFactory/factory.json'
	]);

	test('detects changed factories under designs/factories and output/built-factories', () => {
		const changed = [
			'designs/factories/DesignFactory/factory.json',
			'output/built-factories/DesignFactory/steps/read-brief/read-brief.ts',
			'designs/factories/UIPlanFactory/prompts/plan.md',
			'designs/factories/DeletedFactory/factory.json',
			'src/cli/index.ts'
		];
		expect(changedFactories(changed, head)).toEqual(['DesignFactory', 'UIPlanFactory']);
		const onlyDesign = new Set([changed[0]]);
		expect(changedFactories(changed, onlyDesign)).toEqual(['DesignFactory']);
	});

	test('plans mock+live Ember locally and mock-only in CI (includeLive: false)', () => {
		const changed = ['output/built-factories/DesignFactory/steps/read-brief/read-brief.ts'];
		const local = testFactoryChecks(changed, head, { includeLive: true });
		const prefix = 'test-factory:DesignFactory:';
		expect(local.map((c) => c.id)).toEqual([prefix + 'mock', prefix + 'live']);
		expect(local[1]?.command.join(' ')).toBe(
			`bun scripts/check-test-factory.ts --factory DesignFactory --mode live --max-model ${DEFAULT_TEST_FACTORY_MAX_MODEL} --budget-usd ${DEFAULT_TEST_FACTORY_BUDGET_USD}`
		);
		const ci = testFactoryChecks(changed, head, { includeLive: false });
		expect(ci.map((c) => c.id)).toEqual([prefix + 'mock']);
	});
});

test('checkPlan adds TestFactory checks for factory commits and omits them for non-factory commits', async () => {
	const { repo, base } = initFactoryFixtureRepo();
	vi.stubEnv('GITHUB_ACTIONS', undefined);
	vi.stubEnv('HARNESS_TEST_FACTORY_MODEL', 'claude-haiku-5-5:max');
	try {
		writeFile(repo, 'src/value.ts', 'export const value = 2;\n');
		git(repo, 'add', '.');
		git(repo, 'commit', '-qm', 'non-factory');
		const c1 = git(repo, 'rev-parse', 'HEAD');
		const p1 = await checkPlan(
			{ repo, base, commit: c1, tree: git(repo, 'rev-parse', `${c1}^{tree}`) },
			false
		);
		expect(p1.checks.some((c) => c.id.startsWith('test-factory:'))).toBe(false);

		writeFile(repo, 'designs/factories/DemoFactory/factory.json', '{"name":"DemoFactory","v":2}');
		git(repo, 'add', '.');
		git(repo, 'commit', '-qm', 'factory-change');
		const c2 = git(repo, 'rev-parse', 'HEAD');
		const candidate = { repo, base: c1, commit: c2, tree: git(repo, 'rev-parse', `${c2}^{tree}`) };
		for (const mode of ['focused', 'release']) {
			const revision = mode === 'release' ? { ...candidate, base: c2 } : candidate;
			const plan = await checkPlan(revision, mode === 'release');
			expect(plan.mode).toBe(mode);
			const ids = plan.checks.map((c) => c.id);
			for (const id of ['mock', 'live'])
				expect(ids, mode).toContain('test-factory:DemoFactory:' + id);
			const live = plan.checks.find((check) => check.id.endsWith(':live'));
			expect(live?.command).toContain('claude-haiku-5-5:max');
		}
		expect(factoriesFromGitDiff(repo, c1, c2)).toEqual(['DemoFactory']);
	} finally {
		vi.unstubAllEnvs();
		rmSync(repo, { recursive: true, force: true });
	}
}, 60_000);

async function checkLiveEvidence(root: string) {
	const missing = await runTestFactoryGate({
		root,
		factories: ['UIDesignFactory', 'PlanFactory'],
		modes: ['live'],
		runFactoryFn: async (_, { inputs }) => {
			if (inputs?.targetPath === 'designs/factories/PlanFactory/factory.json') {
				const sample = inputs.sampleInput as Record<string, unknown>;
				expect
					.soft(sample['design-description'])
					.toContain('Login artboard with email and password fields.');
				expect.soft(sample).not.toHaveProperty('$actions');
			}
			return makeReceipt({ costUsd: 0, paidCalls: 0, modelCalls: 0 });
		}
	});
	expect(missing.results.map((entry) => entry.error)).toEqual([
		'E_NO_LIVE_CALL: UIDesignFactory',
		'E_NO_LIVE_CALL: PlanFactory'
	]);
}

test('runTestFactoryGate enforces Ember maxModel, budget cap, and fail-closed guards', async () => {
	const calls: FactoryRunOptions[] = [];
	const root = process.cwd();
	const design = { root, factories: ['DesignFactory'] };
	const ok = await runTestFactoryGate({
		...design,
		modes: ['mock', 'live'],
		runFactoryFn: async (_name, options) => {
			calls.push(options);
			return options.mock
				? makeReceipt({ mode: 'mock', costUsd: 0, paidCalls: 0 })
				: makeReceipt({ costUsd: 0.02 });
		}
	});
	expect(ok.passed).toBe(true);
	expect(calls[0]).toMatchObject({ mock: true, flow: 'mock-test' });
	const model = 'muse-ember-1.1';
	expect(calls[1]).toMatchObject({ mock: false, flow: 'ai-test', model, budgetUsd: 0.25 });
	const over = await runTestFactoryGate({
		...design,
		modes: ['live'],
		budgetUsd: 0.1,
		runFactoryFn: async () => makeReceipt({ costUsd: 0.15 })
	});
	expect(over.passed).toBe(false);
	const paid = await runTestFactoryGate({
		...design,
		modes: ['mock'],
		runFactoryFn: async () => makeReceipt({ mode: 'mock', paidCalls: 1, costUsd: 0 })
	});
	expect(paid.passed).toBe(false);
	const ui = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['UIDesignFactory'],
		modes: ['mock'],
		runFactoryFn: async (name, opts) => {
			if (name !== 'TestFactory') return runFactory(name, opts);
			const { outsideAdapter, inputs } = opts;
			const target = await outsideAdapter!('run-target-factory', 'run', {
				name: 'UIDesignFactory',
				inputs: inputs?.sampleInput
			});
			expect(target.stepResults).toContainEqual(
				expect.objectContaining({ stepId: 'draw-desktop-artboard', status: 'passed' })
			);
			return makeReceipt({ mode: 'mock', costUsd: 0, paidCalls: 0 });
		}
	});
	expect(ui.results[0].error).toBeUndefined();
	await checkLiveEvidence(root);
});

test('mock gate merges shared HomeFactory trackerOverview samples across consumer steps', async () => {
	let titles: string[] = [];
	let hasBlocked1 = false;
	let stepResults: { stepId: string; status: string }[] = [];
	await runTestFactoryGate({
		root: process.cwd(),
		factories: ['HomeFactory'],
		modes: ['mock'],
		runFactoryFn: async (name, opts) => {
			if (name !== 'TestFactory') return runFactory(name, opts);
			const { outsideAdapter, inputs } = opts;
			const sample = inputs?.sampleInput as Record<string, Record<string, unknown>> | undefined;
			const overview = sample?.trackerOverview;
			const sections = Array.isArray(overview?.sections) ? overview.sections : [];
			titles = sections.map((section) => String((section as Record<string, unknown>).title ?? ''));
			hasBlocked1 = Boolean((overview?.data as Record<string, unknown> | undefined)?.blocked1);
			const target = await outsideAdapter!('run-target-factory', 'run', {
				name: 'HomeFactory',
				inputs: inputs?.sampleInput
			});
			stepResults = target.stepResults as { stepId: string; status: string }[];
			return makeReceipt({ mode: 'mock', costUsd: 0, paidCalls: 0 });
		}
	});
	expect(titles).toContain('Needs you');
	expect(titles).toContain('In progress 2');
	expect(hasBlocked1).toBe(true);
	expect(stepResults).toContainEqual(
		expect.objectContaining({ stepId: 'load-blocked1', status: 'passed' })
	);
	expect(stepResults.every((step) => step.status === 'passed')).toBe(true);
});

test('CLI exits 0 for passing factory and 1 for missing factory', () => {
	for (const [factory, status] of [
		['DesignFactory', 0],
		['MissingFactory', 1]
	] as const) {
		const cli = 'scripts/check-test-factory.ts';
		const args = [cli, '--factory', factory, '--mode', 'mock', '--json'];
		const result = spawnSync(bunBin(), args, { cwd: process.cwd(), encoding: 'utf8' });
		expect(result.status).toBe(status);
		expect(JSON.parse(result.stdout).passed).toBe(status === 0);
	}
});
