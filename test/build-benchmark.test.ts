import { gzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { afterEach, expect, test } from 'vitest';
import { validateFactorySpec, type FactorySpec } from '../packages/factory-runtime/src';
import {
	assertBuildBenchmarkPassed,
	buildBenchmarkBudgetsSchema as budgetSchema,
	evaluateBuildBenchmark as evaluate,
	measureUiPartBundle,
	normalizeTargetMetrics
} from '../src/commands/development-tooling/factory-command/buildBenchmark';
import { isOutsideActionWired } from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import {
	bindBenchmarkStep,
	recordFactoryStepTiming,
	runUiBenchmark
} from '../src/commands/development-tooling/factory-command/factoryRunUiBenchmark';
import { bindUiDelivery } from '../src/commands/development-tooling/factory-command/factoryRunUiRegistry';
import type { FactoryRunContext } from '../src/commands/development-tooling/factory-command/factoryRunRunner.types';
import { createTempDirectory } from './support/temporary';

const SHA = 'a'.repeat(40);
const SVELTE_A = '<section data-part="Header"><h1>Title</h1></section>';
const SVELTE_B = '<article data-part="Panel"><p>Body</p><style>p { color: inherit; }</style></article>';
const CODE = JSON.stringify({ files: [{ path: 'src/Header.svelte', content: SVELTE_A }, { path: 'src/Panel.svelte', content: SVELTE_B }] });
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const temp = async (p: string) => { const d = await createTempDirectory(p); dirs.push(d); return d; };

test('validates v1 budgets and rejects unknown fields or invalid limits', () => {
	const ok = budgetSchema.parse({ schemaVersion: 1, page: { loadMs: 2000, renderMs: 500, bundleBytes: 50000, transferBytes: 20000, callMs: 250 }, moduleDefaults: { bundleBytes: 25000 }, modules: { Panel: { requestCount: 1 } } });
	expect(ok.modules?.Panel.requestCount).toBe(1);
	for (const bad of [{ schemaVersion: 2 }, { schemaVersion: 1, extra: 1 }, { schemaVersion: 1, page: { loadMs: 0 } }, { schemaVersion: 1, page: { transferBytes: -10 } }, { schemaVersion: 1, page: { requestCount: 1.5 } }]) {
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

test('measures real compiled Svelte bytes and gzip transfer bytes without fabricating browser timings', () => {
	const measured = measureUiPartBundle(CODE);
	expect(measured.modules.map((m) => m.targetId)).toEqual(['Header', 'Panel']);
	for (const mod of measured.modules) {
		const raw = Buffer.from((({ js, css }) => js.code + (css?.code ?? ''))(compile(mod.targetId === 'Header' ? SVELTE_A : SVELTE_B, { filename: mod.sourcePath!, css: 'injected' })), 'utf8');
		expect([mod.metrics.bundleBytes, mod.metrics.decodedBytes, mod.metrics.transferBytes, mod.metrics.requestCount]).toEqual([raw.byteLength, raw.byteLength, gzipSync(raw, { level: 6 }).byteLength, 1]);
		expect(mod.metrics.loadMs).toBeUndefined();
		expect(mod.metrics.calls?.[0]).toMatchObject({ kind: 'factory', name: `svelte-compile:${mod.targetId}` });
	}
	const res = evaluate({ runId: 'real-1', commit: SHA, pageId: 'DemoPage', modules: measured.modules });
	expect([res.page.metrics.loadMs, res.page.metrics.ttfbMs, res.page.metrics.fcpMs, res.page.metrics.lcpMs, res.page.metrics.interactionMs]).toEqual([null, null, null, null, null]);
	const dup = JSON.stringify({ files: [{ path: 'src/a/Card.svelte', content: '<div>A</div>' }, { path: 'src/b/Card.svelte', content: '<div>B</div>' }] });
	expect(new Set(measureUiPartBundle(dup).modules.map((m) => m.targetId)).size).toBe(2);
});

test('passes within limits and enforces per-module overrides, missing metrics, and duplicate ids', () => {
	const pass = evaluate({
		runId: 'ok', commit: SHA, pageId: 'ProjectsPage',
		pageMetrics: { loadMs: 800, ttfbMs: 120, fcpMs: 300, lcpMs: 650, interactionMs: 40 },
		modules: [{ targetId: 'Header', metrics: { renderMs: 20, bundleBytes: 4000, transferBytes: 1500, callMs: 12 } }, { targetId: 'List', metrics: { renderMs: 30, bundleBytes: 9000, transferBytes: 3000, callMs: 18 } }],
		budgets: { schemaVersion: 1, page: { loadMs: 1000, renderMs: 100, bundleBytes: 20000, transferBytes: 10000, callMs: 50 }, moduleDefaults: { bundleBytes: 8000, transferBytes: 3500 }, modules: { List: { bundleBytes: 10000 } } }
	});
	expect(pass.passed).toBe(true);
	expect(() => assertBuildBenchmarkPassed(pass)).not.toThrow();

	const modFail = evaluate({ runId: 'mod', commit: SHA, pageId: 'P', modules: [{ targetId: 'Small', metrics: { bundleBytes: 1000 } }, { targetId: 'Heavy', metrics: { bundleBytes: 12000 } }], budgets: { schemaVersion: 1, page: { bundleBytes: 50000 }, moduleDefaults: { bundleBytes: 5000 } } });
	expect(modFail.passed).toBe(false);
	expect(modFail.page.passed).toBe(true);
	expect(() => assertBuildBenchmarkPassed(modFail)).toThrow(/module:Heavy/);

	const missing = evaluate({ runId: 'miss', commit: SHA, pageId: 'P', pageMetrics: { loadMs: -5 as unknown as number }, modules: [{ targetId: 'Card', metrics: { bundleBytes: 500 } }], budgets: { schemaVersion: 1, page: { loadMs: 1500, lcpMs: 2500 } } });
	expect(missing.violations.map((v) => [v.metric, v.reason, v.actual])).toEqual([['loadMs', 'missing', null], ['lcpMs', 'missing', null]]);
	expect(() => evaluate({ runId: 'dup', pageId: 'P', modules: [{ targetId: 'Card', metrics: {} }, { targetId: 'Card', metrics: {} }] })).toThrow(/Duplicate/);
});

test('benchmark:run adapter writes pass/fail artifacts and guards symlinks and missing inputs', async () => {
	expect(isOutsideActionWired('benchmark:run')).toBe(true);
	const root = await temp('bench-root-');
	const out = await temp('bench-out-');
	expect(runUiBenchmark(root, { pageId: 'Demo', commit: SHA, 'ui-part-code': CODE }, out).passed).toBe(true);
	expect(existsSync(join(out, 'benchmark-result.json'))).toBe(true);
	expect(() => runUiBenchmark(root, { pageId: 'Demo', commit: SHA, 'ui-part-code': CODE, 'benchmark-budgets': { schemaVersion: 1, page: { transferBytes: 1 } } }, out)).toThrow(/Performance budget failed/);
	expect(JSON.parse(readFileSync(join(out, 'benchmark-result.json'), 'utf8')).passed).toBe(false);
	expect(() => runUiBenchmark(root, { pageId: 'Demo' }, out)).toThrow(/Missing ui-part-code/);

	const symOut = join(root, 'sym-out');
	mkdirSync(join(root, 'real-out'));
	symlinkSync(join(root, 'real-out'), symOut);
	expect(() => runUiBenchmark(root, { pageId: 'Demo', 'ui-part-code': CODE }, symOut)).toThrow(/output directory/);

	const realBudget = join(root, 'real.json');
	writeFileSync(realBudget, JSON.stringify({ schemaVersion: 1 }));
	symlinkSync(realBudget, join(root, 'harness.build.budgets.json'));
	expect(() => runUiBenchmark(root, { pageId: 'Demo', 'ui-part-code': CODE }, out)).toThrow(/symlinked/);
});

test('bindBenchmarkStep injects timings and factories enforce benchmark-page-and-modules', async () => {
	const ctx = { bag: { name: 'ProjectsPage', planCommit: SHA, 'ui-part-code': CODE, 'benchmark-budgets': { schemaVersion: 1, page: { callMs: 5000 } } }, outsideAdapter: async (_f: string, _a: string, req: Record<string, unknown>) => req } as unknown as FactoryRunContext;
	recordFactoryStepTiming(ctx, 'UIBuildFactory/land-wave', 42.5);
	const sent = await bindBenchmarkStep(ctx, ctx.outsideAdapter)('benchmark', 'run', { 'benchmark-budgets': { schemaVersion: 1 }, commit: 'b'.repeat(40), calls: [{ kind: 'api', name: 'readParts', durationMs: 10 }] });
	expect(sent.commit).toBe(SHA);
	expect((sent.calls as Array<{ name: string }>).map((c) => c.name)).toEqual(['UIBuildFactory/land-wave', 'readParts']);
	for (const name of ['BuildFactory', 'UIBuildFactory']) {
		const spec = JSON.parse(readFileSync(join(process.cwd(), 'designs/factories', name, 'factory.json'), 'utf8')) as FactorySpec;
		expect(validateFactorySpec(spec).valid).toBe(true);
		expect(spec.steps.some((s) => s.id === 'benchmark-page-and-modules')).toBe(true);
		expect(spec.permissions.some((p) => p.action === 'benchmark:run')).toBe(true);
		expect(spec.interface.errors.some((e) => e.code === 'BENCHMARK_BUDGET_EXCEEDED')).toBe(true);
	}
	const finish = bindUiDelivery('UIBuildFactory/finish-build', async () => ({ ok: true }));
	await expect(finish({ 'benchmark-result': { ok: false, passed: false } }, undefined)).rejects.toMatchObject({ code: 'BENCHMARK_BUDGET_EXCEEDED' });
});
