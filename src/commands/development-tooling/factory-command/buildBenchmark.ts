// @harness-uid u_kw7hf3onif
import {
	COMMIT_SHA_RE,
	dedupeCalls,
	mergeBuildBudgets,
	normalizeTargetMetrics,
	safeIdSchema,
	safePageIdSchema,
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

export * from './buildBenchmarkSchema';
export {
	assertBuildBenchmarkPassed,
	loadBuildBudgetsFile,
	resolveOptionalBuildBudgets,
	resolveOptionalHistoryPath
} from './buildBenchmarkFiles';
export {
	benchmarkManifestModuleSchema,
	benchmarkMeasurementRequestV1Schema,
	benchmarkTelemetryV1Schema
} from './buildBenchmarkTelemetry';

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
	const budgets = mergeBuildBudgets(input.budgets);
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
	const pageId = safePageIdSchema.parse(input.pageId);
	const pageResult = evaluateTargetBudget(
		{ scope: 'page', targetId: pageId },
		pageMetrics,
		budgets.page ?? {}
	);
	const violations = [...pageResult.violations, ...moduleResults.flatMap((m) => m.violations)];
	return {
		version: 1,
		runId: safeIdSchema.parse(input.runId),
		commit,
		pageId,
		recordedAt: input.recordedAt ?? new Date().toISOString(),
		device: input.device ?? 'build',
		source: input.source ?? 'unmeasured',
		page: pageResult,
		modules: moduleResults,
		budgets,
		violations,
		passed: violations.length === 0,
		...(input.invocation ? { invocation: input.invocation } : {})
	};
}
