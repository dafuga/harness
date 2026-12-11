import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
	const homeBun = join(homedir(), '.bun', 'bin', 'bun');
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
		expect(
			changedFactories(changed, new Set(['designs/factories/DesignFactory/factory.json']))
		).toEqual(['DesignFactory']);
	});

	test('plans mock+live Ember locally and mock-only in CI (includeLive: false)', () => {
		const changed = ['output/built-factories/DesignFactory/steps/read-brief/read-brief.ts'];
		const local = testFactoryChecks(changed, head, { includeLive: true });
		expect(local.map((c) => c.id)).toEqual([
			'test-factory:DesignFactory:mock',
			'test-factory:DesignFactory:live'
		]);
		expect(local[1]?.command.join(' ')).toBe(
			`bun scripts/check-test-factory.ts --factory DesignFactory --mode live --max-model ${DEFAULT_TEST_FACTORY_MAX_MODEL} --budget-usd ${DEFAULT_TEST_FACTORY_BUDGET_USD}`
		);
		expect(testFactoryChecks(changed, head, { includeLive: false }).map((c) => c.id)).toEqual([
			'test-factory:DesignFactory:mock'
		]);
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
			expect(
				plan.checks.map((c) => c.id),
				mode
			).toEqual(
				expect.arrayContaining(['test-factory:DemoFactory:mock', 'test-factory:DemoFactory:live'])
			);
			expect(plan.checks.find((check) => check.id.endsWith(':live'))?.command).toContain(
				'claude-haiku-5-5:max'
			);
		}
		expect(factoriesFromGitDiff(repo, c1, c2)).toEqual(['DemoFactory']);
	} finally {
		vi.unstubAllEnvs();
		rmSync(repo, { recursive: true, force: true });
	}
}, 60_000);

test('runs the BuildFactory wave from a Tracker request in mock mode', async () => {
	const summary = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['BuildFactory'],
		modes: ['mock']
	});
	expect(summary.results[0]).toMatchObject({ passed: true, paidCalls: 0 });
});

test('runTestFactoryGate passes DesignFactory in mock mode and rejects missing factories', async () => {
	const pass = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['DesignFactory'],
		modes: ['mock']
	});
	expect(pass.passed).toBe(true);
	expect(pass.results[0]).toMatchObject({
		factory: 'DesignFactory',
		mode: 'mock',
		passed: true,
		paidCalls: 0
	});
	const fail = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['MissingFactory'],
		modes: ['mock']
	});
	expect(fail.passed).toBe(false);
	expect(fail.results[0]?.error).toContain('E_TARGET_NOT_FOUND');
	const root = mkdtempSync(join(tmpdir(), 'harness-test-factory-planted-'));
	try {
		for (const parent of ['designs/factories', 'output/built-factories']) {
			cpSync(join(process.cwd(), parent, 'TestFactory'), join(root, parent, 'TestFactory'), {
				recursive: true
			});
		}
		writeFile(
			root,
			'designs/factories/Planted/factory.json',
			JSON.stringify({
				name: 'Planted',
				schemaVersion: 1,
				steps: [{ id: 'fail', kind: 'code', inputs: [], outputs: ['done'] }]
			})
		);
		writeFile(
			root,
			'output/built-factories/Planted/steps/fail/fail.ts',
			'export async function executeFail() { throw new Error("planted target failure"); }'
		);
		const planted = await runTestFactoryGate({ root, factories: ['Planted'], modes: ['mock'] });
		expect(planted.results[0]).toMatchObject({
			passed: false,
			paidCalls: 0,
			error: 'planted target failure'
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('runTestFactoryGate enforces Ember maxModel, budget cap, and fail-closed guards', async () => {
	const calls: FactoryRunOptions[] = [];
	const ok = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['DesignFactory'],
		modes: ['mock', 'live'],
		runFactoryFn: async (_name, options) => {
			calls.push(options);
			return makeReceipt({
				mode: options.mock ? 'mock' : 'live',
				costUsd: options.mock ? 0 : 0.02,
				paidCalls: options.mock ? 0 : 1
			});
		}
	});
	expect(ok.passed).toBe(true);
	expect(calls[0]).toMatchObject({ mock: true, flow: 'mock-test' });
	expect(calls[1]).toMatchObject({
		mock: false,
		flow: 'ai-test',
		model: 'muse-ember-1.1',
		budgetUsd: 0.25
	});
	const over = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['DesignFactory'],
		modes: ['live'],
		budgetUsd: 0.1,
		runFactoryFn: async () => makeReceipt({ costUsd: 0.15 })
	});
	expect(over.passed).toBe(false);
	const paid = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['DesignFactory'],
		modes: ['mock'],
		runFactoryFn: async () => makeReceipt({ mode: 'mock', paidCalls: 1, costUsd: 0 })
	});
	expect(paid.passed).toBe(false);
});

test('CLI exits 0 for passing factory and 1 for missing factory', () => {
	const pass = spawnSync(
		bunBin(),
		['scripts/check-test-factory.ts', '--factory', 'DesignFactory', '--mode', 'mock', '--json'],
		{ cwd: process.cwd(), encoding: 'utf8' }
	);
	expect(pass.status).toBe(0);
	expect(JSON.parse(pass.stdout).passed).toBe(true);
	const fail = spawnSync(
		bunBin(),
		['scripts/check-test-factory.ts', '--factory', 'MissingFactory', '--mode', 'mock', '--json'],
		{ cwd: process.cwd(), encoding: 'utf8' }
	);
	expect(fail.status).toBe(1);
	expect(JSON.parse(fail.stdout).passed).toBe(false);
});
