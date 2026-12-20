import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, expect, test } from 'vitest';
import { validateFactorySpec, type FactorySpec } from '../packages/factory-runtime/src';
import { BuildCommand } from '../src/commands/development-tooling/BuildCommand';
import {
	assertBuildBenchmarkPassed,
	buildBenchmarkBudgetsSchema as budgetSchema,
	dedupeCalls,
	DEFAULT_BUILD_BUDGETS,
	evaluateBuildBenchmark as evaluate,
	mergeBuildBudgets,
	normalizeTargetMetrics,
	resolveOptionalBuildBudgets,
	resolveOptionalHistoryPath
} from '../src/commands/development-tooling/factory-command/buildBenchmark';
import { isOutsideActionWired } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import {
	bindBenchmarkStep,
	readMatchingHistoryMetrics,
	recordFactoryStepTiming,
	runUiBenchmark
} from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import { bindUiDelivery } from '../src/commands/development-tooling/factory-command/factoryRunUiRegistry';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';
import { createTempDirectory } from './support/temporary';

const SHA = 'a'.repeat(40);
const OTHER_SHA = 'b'.repeat(40);
const ISO = '2026-12-20T15:00:00Z';
const FULL_PAGE = { loadMs: 800, renderMs: 200, bundleBytes: 20000, transferBytes: 8000, decodedBytes: 20000, requestCount: 4, ttfbMs: 100, fcpMs: 300, lcpMs: 600, interactionMs: 40, callMs: 50 };
const FULL_MOD = { renderMs: 100, bundleBytes: 10000, transferBytes: 4000, decodedBytes: 10000, callMs: 25 };
const row = (over: Record<string, unknown> = {}) => ({ version: 1, runId: 'r1', commit: SHA, pageId: 'ProjectsPage', device: 'desktop', width: 1440, height: 900, recordedAt: ISO, ttfbMs: 120, fcpMs: 300, lcpMs: 700, interactionMs: 50, loadMs: 900, renderMs: 150, bundleBytes: 18000, transferBytes: 7000, decodedBytes: 18000, requestCount: 3, calls: [{ kind: 'factory', name: 'readParts', durationMs: 20 }], ...over });
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = async (p: string) => { const d = await createTempDirectory(p); dirs.push(d); return d; };

test('ships DEFAULT_BUILD_BUDGETS and merges overrides without dropping defaults', () => {
	expect(DEFAULT_BUILD_BUDGETS.page?.loadMs).toBeGreaterThan(0);
	expect(DEFAULT_BUILD_BUDGETS.moduleDefaults?.bundleBytes).toBeGreaterThan(0);
	const merged = mergeBuildBudgets({ schemaVersion: 1, page: { loadMs: 1500 } });
	expect(merged.page?.loadMs).toBe(1500);
	expect(merged.page?.transferBytes).toBe(DEFAULT_BUILD_BUDGETS.page?.transferBytes);
	expect(merged.moduleDefaults?.callMs).toBe(DEFAULT_BUILD_BUDGETS.moduleDefaults?.callMs);
	for (const bad of [{ schemaVersion: 2 }, { schemaVersion: 1, extra: 1 }, { schemaVersion: 1, page: { loadMs: 0 } }, { schemaVersion: 1, page: { requestCount: 1.5 } }]) {
		expect(() => budgetSchema.parse(bad)).toThrow();
	}
});

test('rejects URLs, query strings, credentials, host paths, traversal, and short SHAs', () => {
	for (const v of ['https://a.example/x', 'tasks?token=abc', 'u@h:op', '/Users/a/x', 'ghp_1234567890ab', 'Bearer xyz', 'api_key=1']) {
		expect(() => normalizeTargetMetrics({ calls: [{ kind: 'api', name: v, durationMs: 5 }] })).toThrow();
	}
	expect(() => evaluate({ runId: 'r1', pageId: 'Home', commit: 'abc123', modules: [] })).toThrow(/commit SHA/);
	expect(() => evaluate({ runId: 'r1', pageId: 'Home', modules: [{ targetId: 'Card', sourcePath: '../Card.svelte', metrics: {} }] })).toThrow();
});

test('fails closed with unmeasured nulls when only ui-part-code is supplied (no compile fabrication)', async () => {
	const root = await temp('bench-nc-');
	const out = await temp('bench-nc-out-');
	const code = JSON.stringify({ files: [{ path: 'src/Card.svelte', content: '<div data-part="Card">hi</div>' }] });
	expect(() => runUiBenchmark(root, { pageId: 'Demo', commit: SHA, 'ui-part-code': code, expectedModules: ['Card'] }, out)).toThrow(/Performance budget failed/);
	expect(existsSync(join(out, 'benchmark-result.json'))).toBe(true);
	const saved = JSON.parse(readFileSync(join(out, 'benchmark-result.json'), 'utf8'));
	expect(saved.passed).toBe(false);
	expect(saved.source).toBe('unmeasured');
	expect([saved.page.metrics.loadMs, saved.page.metrics.renderMs, saved.page.metrics.transferBytes, saved.page.metrics.decodedBytes, saved.page.metrics.requestCount, saved.page.metrics.callMs]).toEqual([null, null, null, null, null, null]);
	expect(saved.modules[0].violations.some((v: { reason: string }) => v.reason === 'missing')).toBe(true);
});

test('reads 70v4h3 history v1 JSONL matching commit/pageId, aggregates median/max, and rejects mismatches', async () => {
	const root = await temp('bench-h-');
	const out = await temp('bench-h-out-');
	const hist = join(root, 'history.jsonl');
	writeFileSync(hist, [
		JSON.stringify(row({ runId: 'r1', lcpMs: 600, transferBytes: 6000, calls: [{ kind: 'factory', name: 'op', durationMs: 15 }] })),
		JSON.stringify(row({ runId: 'r2', lcpMs: 800, transferBytes: 8000, calls: [{ kind: 'api', name: 'slow', durationMs: 90 }, { kind: 'api', name: 'slow', durationMs: 90 }] })),
		JSON.stringify(row({ runId: 'stale', commit: OTHER_SHA, lcpMs: 99999 })),
		JSON.stringify(row({ runId: 'other', pageId: 'OtherPage', lcpMs: 99999 }))
	].join('\n') + '\n');
	const matched = readMatchingHistoryMetrics(hist, { commit: SHA, pageId: 'ProjectsPage' });
	expect(matched?.matchedRows).toBe(2);
	expect([matched?.metrics.lcpMs, matched?.metrics.transferBytes, matched?.metrics.callMs, matched?.metrics.calls.length]).toEqual([700, 7000, 90, 2]);
	expect(readMatchingHistoryMetrics(hist, { commit: 'c'.repeat(40), pageId: 'ProjectsPage' })).toBeNull();
	expect(() => runUiBenchmark(root, { pageId: 'ProjectsPage', commit: 'c'.repeat(40), 'benchmark-history': hist }, out)).toThrow(/missing/);
	const ok = runUiBenchmark(root, { pageId: 'ProjectsPage', commit: SHA, 'benchmark-history': hist, modules: [{ targetId: 'List', metrics: FULL_MOD }] }, out);
	expect(ok.passed).toBe(true);
	expect((ok.benchmark as { source: string }).source).toBe('history-v1');

	const bad = join(root, 'bad.jsonl');
	writeFileSync(bad, JSON.stringify({ ...row(), url: 'https://secret.example/?k=1' }) + '\n');
	expect(() => readMatchingHistoryMetrics(bad, { commit: SHA, pageId: 'ProjectsPage' })).toThrow();
	const sym = join(root, 'sym.jsonl');
	symlinkSync(hist, sym);
	expect(() => readMatchingHistoryMetrics(sym, { commit: SHA, pageId: 'ProjectsPage' })).toThrow(/symlinked/);
});

test('deduplicates calls, enforces callMs from step timings, and checks every expected module', async () => {
	expect(dedupeCalls([{ kind: 'factory', name: 'a', durationMs: 10 }, { kind: 'factory', name: 'a', durationMs: 10 }, { kind: 'factory', name: 'a', durationMs: 20 }])).toHaveLength(2);
	const ctx = { bag: { name: 'ProjectsPage', planCommit: SHA, 'prepared-targets': [{ part: 'Header' }], 'benchmark-budgets': DEFAULT_BUILD_BUDGETS }, outsideAdapter: async (_f: string, _a: string, req: Record<string, unknown>) => req } as unknown as FactoryRunContext;
	recordFactoryStepTiming(ctx, 'UIBuildFactory/land-wave', 1500);
	recordFactoryStepTiming(ctx, 'UIBuildFactory/land-wave', 1500);
	const sent = await bindBenchmarkStep(ctx, ctx.outsideAdapter)('benchmark', 'run', { calls: [{ kind: 'factory', name: 'UIBuildFactory/land-wave', durationMs: 1500 }] });
	expect(sent.calls).toHaveLength(1);
	const slow = evaluate({ runId: 'slow', commit: SHA, pageId: 'ProjectsPage', pageMetrics: { ...FULL_PAGE, calls: sent.calls as Array<{ kind: 'factory'; name: string; durationMs: number }> }, modules: [{ targetId: 'Header', metrics: FULL_MOD }] });
	expect(slow.passed).toBe(false);
	expect(slow.page.metrics.callMs).toBe(1500);
	expect(() => assertBuildBenchmarkPassed(slow)).toThrow(/page:ProjectsPage callMs 1500 > 1000/);
	const missMod = evaluate({ runId: 'mm', commit: SHA, pageId: 'ProjectsPage', pageMetrics: FULL_PAGE, modules: [], expectedModules: ['MissingPart'] });
	expect(missMod.passed).toBe(false);
	expect(missMod.modules[0]).toMatchObject({ targetId: 'MissingPart', passed: false });
	expect(() => evaluate({ runId: 'dup', pageId: 'P', modules: [{ targetId: 'C', metrics: {} }, { targetId: 'C', metrics: {} }] })).toThrow(/Duplicate/);
});

test('wires BuildCommand --budget and --benchmark-history flags and guards symlinks/mismatch/finish-build', async () => {
	expect(isOutsideActionWired('benchmark:run')).toBe(true);
	const root = await temp('bench-cli-');
	const budgetFile = join(root, 'budget.json');
	const histFile = join(root, 'history.jsonl');
	writeFileSync(budgetFile, JSON.stringify({ schemaVersion: 1, page: { loadMs: 2000 } }));
	writeFileSync(histFile, JSON.stringify(row()) + '\n');
	const program = new Command();
	new BuildCommand().register(program);
	const pageCmd = program.commands.find((c) => c.name() === 'build')?.commands.find((c) => c.name() === 'page');
	const opts = pageCmd?.options.map((o) => o.long) ?? [];
	expect(opts).toContain('--budget');
	expect(opts).toContain('--benchmark-history');
	expect(resolveOptionalBuildBudgets(budgetFile, {})['benchmark-budgets'].page?.loadMs).toBe(2000);
	expect(resolveOptionalHistoryPath(histFile, {})['benchmark-history']).toBe(histFile);
	expect(() => resolveOptionalHistoryPath(join(root, 'none.jsonl'), {})).toThrow(/Missing/);
	const symBudget = join(root, 'sym.json');
	symlinkSync(budgetFile, symBudget);
	expect(() => resolveOptionalBuildBudgets(symBudget, {})).toThrow(/symlinked/);
	const symOut = join(root, 'sym-out');
	mkdirSync(join(root, 'real-out'));
	symlinkSync(join(root, 'real-out'), symOut);
	expect(() => runUiBenchmark(root, { pageId: 'P', commit: SHA, evidenceCommit: OTHER_SHA, pageMetrics: FULL_PAGE }, symOut)).toThrow(/does not match build commit/);
	for (const name of ['BuildFactory', 'UIBuildFactory']) {
		const spec = JSON.parse(readFileSync(join(process.cwd(), 'designs/factories', name, 'factory.json'), 'utf8')) as FactorySpec;
		expect(validateFactorySpec(spec).valid).toBe(true);
	}
	await expect(bindUiDelivery('UIBuildFactory/finish-build', async () => ({ ok: true }))({ 'benchmark-result': { ok: false, passed: false } }, undefined)).rejects.toMatchObject({ code: 'BENCHMARK_BUDGET_EXCEEDED' });
});
