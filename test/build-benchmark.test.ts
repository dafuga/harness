import { existsSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	buildBenchmarkBudgetsSchema as budgetSchema,
	DEFAULT_BUILD_BUDGETS,
	evaluateBuildBenchmark as evaluate,
	mergeBuildBudgets,
	normalizeTargetMetrics
} from '../src/commands/development-tooling/factory-command/buildBenchmark';
import {
	readMatchingHistoryMetrics,
	runUiBenchmark
} from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import { FULL_MOD, historyRow, OTHER_SHA, SHA } from './support/buildBenchmarkFixtures';
import { createTempDirectory } from './support/temporary';

const dirs: string[] = [];
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = async (p: string) => {
	const d = await createTempDirectory(p);
	dirs.push(d);
	return d;
};

test('ships DEFAULT_BUILD_BUDGETS and merges overrides without dropping defaults', () => {
	expect(DEFAULT_BUILD_BUDGETS.page?.loadMs).toBeGreaterThan(0);
	expect(DEFAULT_BUILD_BUDGETS.moduleDefaults?.bundleBytes).toBeGreaterThan(0);
	const merged = mergeBuildBudgets({ schemaVersion: 1, page: { loadMs: 1500 } });
	expect(merged.page?.loadMs).toBe(1500);
	expect(merged.page?.transferBytes).toBe(DEFAULT_BUILD_BUDGETS.page?.transferBytes);
	expect(merged.moduleDefaults?.callMs).toBe(DEFAULT_BUILD_BUDGETS.moduleDefaults?.callMs);
	const bad = [
		{ schemaVersion: 2 },
		{ schemaVersion: 1, extra: 1 },
		{ schemaVersion: 1, page: { loadMs: 0 } },
		{ schemaVersion: 1, page: { requestCount: 1.5 } }
	];
	for (const item of bad) expect(() => budgetSchema.parse(item)).toThrow();
});

test('rejects URLs, query strings, credentials, host paths, traversal, and short SHAs', () => {
	const bad = [
		'https://a.example/x',
		'tasks?token=abc',
		'u@h:op',
		'/Users/a/x',
		'ghp_1234567890ab',
		'Bearer xyz',
		'api_key=1'
	];
	for (const name of bad) {
		expect(() =>
			normalizeTargetMetrics({ calls: [{ kind: 'api', name, durationMs: 5 }] })
		).toThrow();
	}
	expect(() => evaluate({ runId: 'r1', pageId: 'Home', commit: 'abc123', modules: [] })).toThrow(
		/commit SHA/
	);
	const badMod = [{ targetId: 'Card', sourcePath: '../Card.svelte', metrics: {} }];
	expect(() => evaluate({ runId: 'r1', pageId: 'Home', modules: badMod })).toThrow();
});

test('fails closed with unmeasured nulls when only ui-part-code is supplied', async () => {
	const root = await temp('bench-nc-');
	const out = await temp('bench-nc-out-');
	const code = JSON.stringify({
		files: [{ path: 'src/Card.svelte', content: '<div data-part="Card">hi</div>' }]
	});
	const req = { pageId: 'Demo', commit: SHA, 'ui-part-code': code, expectedModules: ['Card'] };
	await expect(runUiBenchmark(root, req, out)).rejects.toThrow(/Performance budget failed/);
	expect(existsSync(join(out, 'benchmark-result.json'))).toBe(true);
	const saved = JSON.parse(readFileSync(join(out, 'benchmark-result.json'), 'utf8'));
	expect([saved.passed, saved.source]).toEqual([false, 'unmeasured']);
	const m = saved.page.metrics;
	expect([m.loadMs, m.renderMs, m.requestCount]).toEqual([null, null, null]);
	expect(saved.modules[0].violations.some((v: { reason: string }) => v.reason === 'missing')).toBe(
		true
	);
	expect(saved.invocation).toMatchObject({
		isolated: true,
		commit: SHA,
		status: 'unmeasured',
		reason: 'NO_ISOLATED_CONTAINER_SUITE'
	});
});

test('reads 70v4h3 history v1 JSONL matching commit/pageId and rejects invalid rows', async () => {
	const root = await temp('bench-h-');
	const out = await temp('bench-h-out-');
	const hist = join(root, 'history.jsonl');
	const r1 = historyRow({
		runId: 'r1',
		lcpMs: 600,
		transferBytes: 6000,
		calls: [{ kind: 'factory', name: 'op', durationMs: 15 }]
	});
	const r2 = historyRow({
		runId: 'r2',
		lcpMs: 800,
		transferBytes: 8000,
		calls: [
			{ kind: 'api', name: 'slow', durationMs: 90 },
			{ kind: 'api', name: 'slow', durationMs: 90 }
		]
	});
	const lines = [r1, r2, historyRow({ commit: OTHER_SHA }), historyRow({ pageId: 'OtherPage' })];
	writeFileSync(hist, lines.map((x) => JSON.stringify(x)).join('\n') + '\n');
	const matched = readMatchingHistoryMetrics(hist, { commit: SHA, pageId: 'ProjectsPage' });
	expect([
		matched?.matchedRows,
		matched?.metrics.lcpMs,
		matched?.metrics.transferBytes,
		matched?.metrics.callMs
	]).toEqual([2, 700, 7000, 90]);
	const miss = 'c'.repeat(40);
	expect(readMatchingHistoryMetrics(hist, { commit: miss, pageId: 'ProjectsPage' })).toBeNull();
	await expect(
		runUiBenchmark(root, { pageId: 'ProjectsPage', commit: miss, 'benchmark-history': hist }, out)
	).rejects.toThrow(/missing/);
	const okReq = {
		pageId: 'ProjectsPage',
		commit: SHA,
		'benchmark-history': hist,
		modules: [{ targetId: 'List', metrics: FULL_MOD }]
	};
	const ok = await runUiBenchmark(root, okReq, out);
	expect([ok.passed, (ok.benchmark as { source: string }).source]).toEqual([true, 'history-v1']);
	const bad = join(root, 'bad.jsonl');
	writeFileSync(
		bad,
		JSON.stringify({ ...historyRow(), url: 'https://secret.example/?k=1' }) + '\n'
	);
	expect(() => readMatchingHistoryMetrics(bad, { commit: SHA, pageId: 'ProjectsPage' })).toThrow();
	const sym = join(root, 'sym.jsonl');
	symlinkSync(hist, sym);
	expect(() => readMatchingHistoryMetrics(sym, { commit: SHA, pageId: 'ProjectsPage' })).toThrow(
		/symlinked/
	);
});
