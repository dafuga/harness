// @harness-uid u_kw7hf3onif
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	buildBenchmarkBudgetsSchema,
	COMMIT_SHA_RE,
	dedupeCalls,
	DEFAULT_BUILD_BUDGETS,
	mergeBuildBudgets,
	normalizeTargetMetrics,
	safeIdSchema,
	safeRelativePathSchema
} from './buildBenchmarkSchema';
import {
	PERFORMANCE_BUDGET_METRICS,
	type BuildBenchmarkBudgetsV1,
	type BuildBenchmarkEvaluationInput,
	type BuildBenchmarkModuleInput,
	type BuildBenchmarkResultV1,
	type BuildBenchmarkTargetResult,
	type BuildBudgetViolation,
	type BuildTargetMetrics,
	type PerformanceBudget
} from './buildBenchmark.types';

export { aggregateHistoryRows, buildBenchmarkBudgetsSchema, buildBenchmarkModuleInputSchema, buildCallTimingSchema, buildTargetMetricsSchema, dedupeCalls, DEFAULT_BUILD_BUDGETS, e2eHistoryRowV1Schema, medianNullable, mergeBuildBudgets, normalizeTargetMetrics, performanceBudgetSchema } from './buildBenchmarkSchema';

function sumNullable(values: Array<number | null>): number | null {
	const present = values.filter((v): v is number => v !== null);
	return present.length === values.length && present.length > 0
		? present.reduce((a, b) => a + b, 0)
		: null;
}

function maxNullable(values: Array<number | null>): number | null {
	const present = values.filter((v): v is number => v !== null);
	return present.length > 0 ? Math.max(...present) : null;
}

function aggregatePageMetrics(
	modules: BuildTargetMetrics[],
	supplied: Partial<BuildTargetMetrics> = {}
): BuildTargetMetrics {
	const calls = dedupeCalls([...(supplied.calls ?? []), ...modules.flatMap((m) => m.calls)]);
	const sum = (k: 'renderMs' | 'bundleBytes' | 'transferBytes' | 'decodedBytes' | 'requestCount') =>
		supplied[k] ?? sumNullable(modules.map((m) => m[k]));
	const callMax = maxNullable([
		supplied.callMs ?? null,
		...calls.map((c) => c.durationMs),
		...modules.map((m) => m.callMs)
	]);
	return normalizeTargetMetrics({
		loadMs: supplied.loadMs ?? null,
		renderMs: sum('renderMs'),
		bundleBytes: sum('bundleBytes'),
		transferBytes: sum('transferBytes'),
		decodedBytes: sum('decodedBytes'),
		requestCount: sum('requestCount'),
		ttfbMs: supplied.ttfbMs ?? null,
		fcpMs: supplied.fcpMs ?? null,
		lcpMs: supplied.lcpMs ?? null,
		interactionMs: supplied.interactionMs ?? null,
		callMs: callMax,
		calls
	});
}

/** Check every declared metric on one target; missing readings fail closed. */
export function evaluateTargetBudget(
	target: { scope: 'page' | 'module'; targetId: string; sourcePath?: string },
	metrics: BuildTargetMetrics,
	budget: PerformanceBudget
): BuildBenchmarkTargetResult {
	const violations: BuildBudgetViolation[] = [];
	for (const metric of PERFORMANCE_BUDGET_METRICS) {
		const limit = budget[metric];
		if (limit === undefined) continue;
		const actual = metrics[metric];
		if (actual === null) {
			violations.push({ ...target, metric, limit, actual: null, reason: 'missing' });
		} else if (actual > limit) {
			violations.push({ ...target, metric, limit, actual, reason: 'exceeded' });
		}
	}
	return {
		scope: target.scope,
		targetId: target.targetId,
		...(target.sourcePath ? { sourcePath: safeRelativePathSchema.parse(target.sourcePath) } : {}),
		metrics,
		budget,
		violations,
		passed: violations.length === 0
	};
}

function evaluateModules(
	modules: BuildBenchmarkModuleInput[],
	expectedModules: string[] | undefined,
	budgets: BuildBenchmarkBudgetsV1
): BuildBenchmarkTargetResult[] {
	const seen = new Set<string>();
	const combined: BuildBenchmarkModuleInput[] = [...modules];
	const present = new Set(modules.map((m) => m.targetId));
	for (const id of expectedModules ?? []) {
		if (!present.has(id)) combined.push({ targetId: id, metrics: {} });
	}
	return combined.map((mod) => {
		const id = safeIdSchema.parse(mod.targetId);
		if (seen.has(id)) {
			throw Object.assign(new Error(`Duplicate benchmark module id: ${id}`), {
				code: 'INVALID_BUILD_REQUEST'
			});
		}
		seen.add(id);
		const merged: PerformanceBudget = { ...budgets.moduleDefaults, ...budgets.modules?.[id] };
		return evaluateTargetBudget(
			{ scope: 'module', targetId: id, sourcePath: mod.sourcePath },
			normalizeTargetMetrics(mod.metrics),
			merged
		);
	});
}

/** Evaluate page and every constituent module; defaults apply when no budgets are provided. */
export function evaluateBuildBenchmark(
	input: BuildBenchmarkEvaluationInput
): BuildBenchmarkResultV1 {
	const budgets =
		input.budgets === undefined
			? DEFAULT_BUILD_BUDGETS
			: buildBenchmarkBudgetsSchema.parse(input.budgets);
	const commit = input.commit ?? null;
	if (commit !== null && !COMMIT_SHA_RE.test(commit)) {
		throw Object.assign(new Error('Invalid benchmark commit SHA'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	const moduleResults = evaluateModules(input.modules, input.expectedModules, budgets);
	const pageMetrics = aggregatePageMetrics(
		moduleResults.map((m) => m.metrics),
		input.pageMetrics
	);
	const pageResult = evaluateTargetBudget(
		{ scope: 'page', targetId: safeIdSchema.parse(input.pageId) },
		pageMetrics,
		budgets.page ?? {}
	);
	const violations = [...pageResult.violations, ...moduleResults.flatMap((m) => m.violations)];
	return {
		version: 1,
		runId: safeIdSchema.parse(input.runId),
		commit,
		pageId: safeIdSchema.parse(input.pageId),
		recordedAt: input.recordedAt ?? new Date().toISOString(),
		device: input.device ?? 'build',
		source: input.source ?? 'unmeasured',
		page: pageResult,
		modules: moduleResults,
		budgets,
		violations,
		passed: violations.length === 0
	};
}

/** Read and validate a v1 build benchmark budget JSON file, refusing symlinks. */
export function loadBuildBudgetsFile(filePath: string): BuildBenchmarkBudgetsV1 {
	if (!existsSync(filePath)) {
		throw Object.assign(new Error('Benchmark budget file not found'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	if (lstatSync(filePath).isSymbolicLink()) {
		throw Object.assign(new Error('Refusing symlinked benchmark budget file'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	return buildBenchmarkBudgetsSchema.parse(JSON.parse(readFileSync(filePath, 'utf8')));
}

/** Resolve CLI/supplied budgets merged over `DEFAULT_BUILD_BUDGETS`. */
export function resolveOptionalBuildBudgets(
	filePath: string | undefined,
	supplied: Record<string, unknown>
): { 'benchmark-budgets': BuildBenchmarkBudgetsV1 } {
	const raw = filePath
		? loadBuildBudgetsFile(resolve(filePath))
		: (supplied['benchmark-budgets'] ?? supplied.budgets);
	return { 'benchmark-budgets': mergeBuildBudgets(raw) };
}

/** Resolve optional CLI/supplied validated E2E history v1 JSONL path. */
export function resolveOptionalHistoryPath(
	filePath: string | undefined,
	supplied: Record<string, unknown>
): { 'benchmark-history'?: string } {
	const raw = filePath ?? supplied['benchmark-history'];
	if (raw === undefined) return {};
	if (typeof raw !== 'string' || !raw.trim()) {
		throw Object.assign(new Error('Invalid benchmark history path'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	const resolved = resolve(raw);
	if (!existsSync(resolved) || lstatSync(resolved).isSymbolicLink()) {
		throw Object.assign(new Error('Missing or symlinked benchmark history file'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	return { 'benchmark-history': resolved };
}

/** Throw `BENCHMARK_BUDGET_EXCEEDED` with concise metric summary when any budget fails. */
export function assertBuildBenchmarkPassed(result: BuildBenchmarkResultV1): void {
	if (result.passed) return;
	const detail = result.violations
		.map((v) =>
			v.reason === 'missing'
				? `${v.scope}:${v.targetId} ${v.metric} missing (limit ${v.limit})`
				: `${v.scope}:${v.targetId} ${v.metric} ${v.actual} > ${v.limit}`
		)
		.join('; ');
	throw Object.assign(new Error(`Performance budget failed: ${detail}`), {
		code: 'BENCHMARK_BUDGET_EXCEEDED',
		violations: result.violations,
		benchmark: result
	});
}
