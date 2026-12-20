import { Command } from 'commander';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { validateFactorySpec, type FactorySpec } from '../packages/factory-runtime/src';
import { BuildCommand } from '../src/commands/development-tooling/BuildCommand';
import {
	assertBuildBenchmarkPassed,
	dedupeCalls,
	DEFAULT_BUILD_BUDGETS,
	evaluateBuildBenchmark as evaluate,
	resolveOptionalBuildBudgets,
	resolveOptionalHistoryPath
} from '../src/commands/development-tooling/factory-command/buildBenchmark';
import { isOutsideActionWired } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';
import {
	bindBenchmarkStep,
	recordFactoryStepTiming,
	runUiBenchmark
} from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import {
	uiBuildAdapter,
	uiBuildWaveCommit
} from '../src/commands/development-tooling/factory-command/factoryRunUiBuildPush';
import { bindUiDelivery } from '../src/commands/development-tooling/factory-command/factoryRunUiRegistry';
import { prepareUiTargets } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';
import { ensureInitialLiveBuildReceipt } from '../src/commands/development-tooling/factory-command/uiInitialBuildReceipt';
import {
	commitCardPlan,
	FULL_MOD,
	FULL_PAGE,
	historyRow,
	OTHER_SHA,
	SHA
} from './support/buildBenchmarkFixtures';
import { createTempDirectory, withTempRepo } from './support/temporary';

const dirs: string[] = [];
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = async (p: string) => {
	const d = await createTempDirectory(p);
	dirs.push(d);
	return d;
};

async function seedWaveCtx(root: string, git: (...args: string[]) => string) {
	const path = 'src/Card.svelte';
	const { pin, planCommit, branch, sha256 } = commitCardPlan(root, git);
	await ensureInitialLiveBuildReceipt(root, 'CardPage', pin);
	const { prepared } = prepareUiTargets(root, {
		...pin,
		plan: pin,
		buildName: 'CardPage',
		targets: ['page']
	});
	const content = '<section data-part="card">ok</section>';
	const code = JSON.stringify({ files: [{ path, content }] });
	const proof = { ok: true, passed: true, codeSha256: sha256(code), planSha256: pin.planSha256 };
	const tests = {
		...proof,
		parts: ['card'],
		paths: [path],
		status: 'passed',
		factory: 'ModuleUnitTestFactory',
		costUsd: 0,
		paidCalls: 0
	};
	const bag = {
		...pin,
		'no-publish': true,
		'prepared-targets': prepared,
		'module-test-result': tests,
		'ui-part-code': code
	};
	return {
		ctx: { bag, receipts: [] } as unknown as FactoryRunContext,
		planCommit,
		path,
		branch,
		proof
	};
}

test('bindBenchmarkStep uses the real waveCommit created by land-wave, never planCommit', () =>
	withTempRepo(async ({ root, git }) => {
		const { ctx, planCommit, path, branch, proof } = await seedWaveCtx(root, git);
		const host = hostOutsideAdapter(root, join(root, 'out'));
		const invoke = (step: string) =>
			uiBuildAdapter(root, ctx, step, async (f, a, req) =>
				f === 'part-tester' ? { ...proof, part: 'card', target: path } : host(f, a, req)
			);
		await invoke('write-initial-receipt')('git', 'push-branch', { branch });
		ctx.receipts.push({
			stepId: 'run-module-unit-tests',
			status: 'passed',
			attempts: 1,
			costUsd: 0,
			outputs: []
		});
		await invoke('test-part-and-eye-review')('part-tester', 'run', { part: 'card', target: path });
		ctx.receipts.push({
			stepId: 'test-part-and-eye-review',
			status: 'passed',
			attempts: 1,
			costUsd: 0,
			outputs: []
		});
		await invoke('land-wave')('git', 'push-branch', { branch });
		const wave = git('rev-parse', branch);
		expect(wave).not.toBe(planCommit);
		expect(uiBuildWaveCommit(ctx)).toBe(wave);
		const sent = await bindBenchmarkStep(ctx, async (_f, _a, req) => req)('benchmark', 'run', {});
		expect(sent.commit).toBe(wave);
		expect(sent.buildCommit).toBe(wave);
		expect(sent.planCommit).toBe(planCommit);
	}));

test('deduplicates calls and enforces callMs from step timings', async () => {
	const calls = [
		{ kind: 'factory' as const, name: 'a', durationMs: 10 },
		{ kind: 'factory' as const, name: 'a', durationMs: 10 },
		{ kind: 'factory' as const, name: 'a', durationMs: 20 }
	];
	expect(dedupeCalls(calls)).toHaveLength(2);
	const bag = {
		name: 'ProjectsPage',
		planCommit: SHA,
		'landed-parts': { waveCommit: OTHER_SHA, parts: ['Header'] },
		'prepared-targets': [{ part: 'Header' }],
		'benchmark-budgets': DEFAULT_BUILD_BUDGETS
	};
	const adapter = async (_f: string, _a: string, req: Record<string, unknown>) => req;
	const ctx = { bag, outsideAdapter: adapter } as unknown as FactoryRunContext;
	recordFactoryStepTiming(ctx, 'UIBuildFactory/land-wave', 1500);
	recordFactoryStepTiming(ctx, 'UIBuildFactory/land-wave', 1500);
	const stepCall = { kind: 'factory' as const, name: 'UIBuildFactory/land-wave', durationMs: 1500 };
	const sent = await bindBenchmarkStep(ctx, ctx.outsideAdapter)('benchmark', 'run', {
		calls: [stepCall]
	});
	expect([sent.calls, sent.commit, sent.planCommit]).toMatchObject([[stepCall], OTHER_SHA, SHA]);
	const slow = evaluate({
		runId: 'slow',
		commit: OTHER_SHA,
		pageId: 'ProjectsPage',
		pageMetrics: { ...FULL_PAGE, calls: [stepCall] },
		modules: [{ targetId: 'Header', metrics: FULL_MOD }]
	});
	expect(() => assertBuildBenchmarkPassed(slow)).toThrow(/page:ProjectsPage callMs 1500 > 1000/);
	const mm = evaluate({
		runId: 'mm',
		commit: SHA,
		pageId: 'ProjectsPage',
		pageMetrics: FULL_PAGE,
		modules: [],
		expectedModules: ['MissingPart']
	});
	expect(mm.modules[0]).toMatchObject({ targetId: 'MissingPart', passed: false });
	const dup = [
		{ targetId: 'C', metrics: {} },
		{ targetId: 'C', metrics: {} }
	];
	expect(() => evaluate({ runId: 'dup', pageId: 'P', modules: dup })).toThrow(/Duplicate/);
});

test('wires BuildCommand flags and guards symlinks and finish-build', async () => {
	expect(isOutsideActionWired('benchmark:run')).toBe(true);
	const root = await temp('bench-cli-');
	const budgetFile = join(root, 'budget.json');
	const histFile = join(root, 'history.jsonl');
	writeFileSync(budgetFile, JSON.stringify({ schemaVersion: 1, page: { loadMs: 2000 } }));
	writeFileSync(histFile, JSON.stringify(historyRow()) + '\n');
	const program = new Command();
	new BuildCommand().register(program);
	const buildCmd = program.commands.find((c) => c.name() === 'build');
	const pageCmd = buildCmd?.commands.find((c) => c.name() === 'page');
	const opts = pageCmd?.options.map((o) => o.long) ?? [];
	expect(opts).toEqual(expect.arrayContaining(['--budget', '--benchmark-history']));
	expect(resolveOptionalBuildBudgets(budgetFile, {})['benchmark-budgets'].page?.loadMs).toBe(2000);
	expect(resolveOptionalHistoryPath(histFile, {})['benchmark-history']).toBe(histFile);
	expect(() => resolveOptionalHistoryPath(join(root, 'none.jsonl'), {})).toThrow(/Missing/);
	const symBudget = join(root, 'sym.json');
	symlinkSync(budgetFile, symBudget);
	expect(() => resolveOptionalBuildBudgets(symBudget, {})).toThrow(/symlinked/);
	const symOut = join(root, 'sym-out');
	mkdirSync(join(root, 'real-out'));
	symlinkSync(join(root, 'real-out'), symOut);
	const mismatch = { pageId: 'P', commit: SHA, evidenceCommit: OTHER_SHA, pageMetrics: FULL_PAGE };
	await expect(runUiBenchmark(root, mismatch, symOut)).rejects.toThrow(/does not match/);
	for (const name of ['BuildFactory', 'UIBuildFactory']) {
		const specPath = join(process.cwd(), 'designs/factories', name, 'factory.json');
		expect(
			validateFactorySpec(JSON.parse(readFileSync(specPath, 'utf8')) as FactorySpec).valid
		).toBe(true);
	}
	const finish = bindUiDelivery('UIBuildFactory/finish-build', async () => ({ ok: true }));
	await expect(
		finish({ 'benchmark-result': { ok: false, passed: false } }, undefined)
	).rejects.toMatchObject({ code: 'BENCHMARK_BUDGET_EXCEEDED' });
});
