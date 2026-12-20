// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { FactoryRunContext } from './factoryRunRunner.types';
import {
	aggregateHistoryRows,
	assertBuildBenchmarkPassed,
	buildBenchmarkModuleInputSchema,
	buildCallTimingSchema,
	buildTargetMetricsSchema,
	dedupeCalls,
	e2eHistoryRowV1Schema,
	evaluateBuildBenchmark,
	loadBuildBudgetsFile,
	mergeBuildBudgets
} from './buildBenchmark';
import { COMMIT_SHA_RE } from './buildBenchmarkSchema';
import type {
	BuildBenchmarkBudgetsV1,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1,
	BuildBenchmarkSource,
	BuildCallTiming,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';

const DEFAULT_BUDGETS_FILE = 'harness.build.budgets.json';

function badRequest(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

function resolveBudgets(root: string, request: FactoryJsonRecord): BuildBenchmarkBudgetsV1 {
	const inline = request['benchmark-budgets'] ?? request.budgets;
	if (inline !== undefined) return mergeBuildBudgets(inline);
	const file = join(root, DEFAULT_BUDGETS_FILE);
	return existsSync(file) ? mergeBuildBudgets(loadBuildBudgetsFile(file)) : mergeBuildBudgets();
}

/** Read and strictly validate 70v4h3 E2E history v1 JSONL rows matching `commit` and `pageId`. */
export function readMatchingHistoryMetrics(
	historyPath: string,
	match: { commit: string | null; pageId: string; device?: E2eHistoryRowV1['device'] }
): { metrics: BuildTargetMetrics; matchedRows: number } | null {
	if (!match.commit || !COMMIT_SHA_RE.test(match.commit)) return null;
	if (!existsSync(historyPath)) badRequest('Benchmark history file not found');
	if (lstatSync(historyPath).isSymbolicLink()) badRequest('Refusing symlinked benchmark history file');
	const lines = readFileSync(historyPath, 'utf8')
		.split(/\r?\n/)
		.filter((line) => line.trim().length > 0);
	const rows = lines
		.map((line) => e2eHistoryRowV1Schema.parse(JSON.parse(line)))
		.filter(
			(row) =>
				row.commit === match.commit &&
				row.pageId === match.pageId &&
				(match.device === undefined || row.device === match.device)
		);
	if (rows.length === 0) return null;
	return { metrics: aggregateHistoryRows(rows), matchedRows: rows.length };
}

function readExpectedModules(request: FactoryJsonRecord): string[] {
	if (Array.isArray(request.expectedModules)) {
		return z.array(z.string().min(1)).parse(request.expectedModules);
	}
	const prepared = request['prepared-targets'];
	if (Array.isArray(prepared)) {
		return prepared
			.map((row) => (row && typeof row === 'object' ? (row as { part?: unknown }).part : undefined))
			.filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
	}
	return [];
}

function parseInputModules(request: FactoryJsonRecord): BuildBenchmarkModuleInput[] {
	return Array.isArray(request.modules) && request.modules.length > 0
		? z.array(buildBenchmarkModuleInputSchema).parse(request.modules)
		: [];
}

function hasMeasuredValue(metrics: Partial<BuildTargetMetrics> | undefined): boolean {
	if (!metrics) return false;
	return Object.entries(metrics).some(([k, v]) =>
		k === 'calls' ? Array.isArray(v) && v.length > 0 : typeof v === 'number' && Number.isFinite(v)
	);
}

function readHistoryEvidence(
	historyPath: string,
	request: FactoryJsonRecord,
	commit: string | null,
	pageId: string
) {
	const extraCalls =
		request.calls === undefined ? [] : z.array(buildCallTimingSchema).parse(request.calls);
	const device = request.device as E2eHistoryRowV1['device'] | undefined;
	const matched = readMatchingHistoryMetrics(historyPath, { commit, pageId, device });
	const modules = parseInputModules(request);
	if (!matched) {
		return {
			source: 'unmeasured' as const,
			pageMetrics: { calls: dedupeCalls(extraCalls) },
			modules
		};
	}
	return {
		source: 'history-v1' as const,
		pageMetrics: {
			...matched.metrics,
			calls: dedupeCalls([...matched.metrics.calls, ...extraCalls])
		},
		modules
	};
}

function parseExtraCalls(request: FactoryJsonRecord): BuildCallTiming[] {
	return request.calls === undefined ? [] : z.array(buildCallTimingSchema).parse(request.calls);
}
function readDirectEvidence(request: FactoryJsonRecord): {
	source: BuildBenchmarkSource;
	pageMetrics: Partial<BuildTargetMetrics>;
	modules: BuildBenchmarkModuleInput[];
} {
	const rawPage =
		request.pageMetrics === undefined
			? undefined
			: buildTargetMetricsSchema.partial().parse(request.pageMetrics);
	const modules = parseInputModules(request);
	const source: BuildBenchmarkSource =
		hasMeasuredValue(rawPage) || modules.length > 0 ? 'test-factory' : 'unmeasured';
	return {
		source,
		pageMetrics: {
			...rawPage,
			calls: dedupeCalls([...(rawPage?.calls ?? []), ...parseExtraCalls(request)])
		},
		modules
	};
}
function readVerifiedEvidence(request: FactoryJsonRecord, commit: string | null, pageId: string) {
	if (request.evidenceCommit !== undefined && request.evidenceCommit !== commit) {
		badRequest('Benchmark evidence commit does not match build commit');
	}
	const historyPath = request['benchmark-history'] ?? request.historyPath;
	if (typeof historyPath === 'string' && historyPath.trim()) {
		return readHistoryEvidence(historyPath, request, commit, pageId);
	}
	return readDirectEvidence(request);
}

function writeArtifact(outDir: string | undefined, result: BuildBenchmarkResultV1) {
	if (!outDir || !isAbsolute(outDir)) return;
	mkdirSync(outDir, { recursive: true });
	if (lstatSync(outDir).isSymbolicLink()) badRequest('Invalid benchmark output directory');
	writeFileSync(join(outDir, 'benchmark-result.json'), JSON.stringify(result, null, 2) + '\n');
}

function resolvePageId(request: FactoryJsonRecord): string {
	for (const candidate of [request.pageId, request.name]) {
		if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
	}
	return 'page';
}

/** Enforce v1 budgets using real isolated TestFactory measurements or per-commit 70v4h3 history. */
export function runUiBenchmark(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string
): FactoryJsonRecord {
	const budgets = resolveBudgets(root, request);
	const commit = typeof request.commit === 'string' ? request.commit : null;
	const pageId = resolvePageId(request);
	const evidence = readVerifiedEvidence(request, commit, pageId);
	const runId =
		typeof request.runId === 'string' && request.runId.trim()
			? request.runId.trim()
			: `bench-${randomUUID().slice(0, 12)}`;
	const result = evaluateBuildBenchmark({
		runId,
		commit,
		pageId,
		device: 'build',
		source: evidence.source,
		pageMetrics: evidence.pageMetrics,
		modules: evidence.modules,
		expectedModules: readExpectedModules(request),
		budgets
	});
	writeArtifact(outDir, result);
	assertBuildBenchmarkPassed(result);
	return { ok: true, passed: true, benchmark: result };
}

const stepTimings = new WeakMap<FactoryRunContext, BuildCallTiming[]>();

/** Record one real measured factory step duration without altering receipt shapes. */
export function recordFactoryStepTiming(
	ctx: FactoryRunContext,
	operation: string,
	durationMs: number
): void {
	if (!Number.isFinite(durationMs) || durationMs < 0) return;
	const list = stepTimings.get(ctx) ?? [];
	list.push({ kind: 'factory', name: operation, durationMs });
	stepTimings.set(ctx, list);
}

/** Bind trusted run-bag pins and deduped step timings to `benchmark:run` (never host compile). */
export function bindBenchmarkStep(
	ctx: FactoryRunContext,
	outsideAdapter: FactoryOutsideAdapter
): FactoryOutsideAdapter {
	const { bag } = ctx;
	return (family, action, request) => {
		if (family !== 'benchmark' || action !== 'run') return outsideAdapter(family, action, request);
		const extra = Array.isArray(request.calls) ? (request.calls as BuildCallTiming[]) : [];
		return outsideAdapter(family, action, {
			pageId: bag.name,
			commit: bag.planCommit ?? null,
			'prepared-targets': bag['prepared-targets'],
			'benchmark-budgets': bag['benchmark-budgets'],
			'benchmark-history': bag['benchmark-history'],
			calls: dedupeCalls([...(stepTimings.get(ctx) ?? []), ...extra]),
			modules: request.modules,
			pageMetrics: request.pageMetrics
		});
	};
}
