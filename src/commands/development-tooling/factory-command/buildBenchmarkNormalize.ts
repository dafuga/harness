import {
	buildBenchmarkBudgetsSchema,
	buildTargetMetricsSchema,
	DEFAULT_BUILD_BUDGETS,
	dedupeCalls,
	finiteNonNeg,
	nonNegInt
} from './buildBenchmarkSchema';
import type {
	BuildBenchmarkBudgetsV1,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';

/** Exact median over finite non-negative values; `null` when none exist. */
export function medianNullable(values: Array<number | null | undefined>): number | null {
	const sorted = values
		.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
		.sort((a, b) => a - b);
	if (sorted.length === 0) return null;
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Aggregate repeat matching 70v4h3 history rows: median timing/bytes, max deduped `callMs`. */
export function aggregateHistoryRows(rows: E2eHistoryRowV1[]): BuildTargetMetrics {
	const calls = dedupeCalls(rows.flatMap((row) => row.calls));
	const requestCount = medianNullable(rows.map((r) => r.requestCount));
	const durations = calls.map((c) => c.durationMs);
	return buildTargetMetricsSchema.parse({
		loadMs: medianNullable(rows.map((r) => r.loadMs)),
		renderMs: medianNullable(rows.map((r) => r.renderMs)),
		bundleBytes: medianNullable(rows.map((r) => r.bundleBytes)),
		transferBytes: medianNullable(rows.map((r) => r.transferBytes)),
		decodedBytes: medianNullable(rows.map((r) => r.decodedBytes)),
		requestCount: requestCount === null ? null : Math.round(requestCount),
		ttfbMs: medianNullable(rows.map((r) => r.ttfbMs)),
		fcpMs: medianNullable(rows.map((r) => r.fcpMs)),
		lcpMs: medianNullable(rows.map((r) => r.lcpMs)),
		interactionMs: medianNullable(rows.map((r) => r.interactionMs)),
		callMs: durations.length === 0 ? null : Math.max(...durations),
		calls
	});
}

/** Merge optional budget overrides onto `DEFAULT_BUILD_BUDGETS` without dropping default checks. */
export function mergeBuildBudgets(override?: unknown): BuildBenchmarkBudgetsV1 {
	if (override === undefined) return DEFAULT_BUILD_BUDGETS;
	const parsed = buildBenchmarkBudgetsSchema.parse(override);
	return {
		schemaVersion: 1,
		page: { ...DEFAULT_BUILD_BUDGETS.page, ...parsed.page },
		moduleDefaults: { ...DEFAULT_BUILD_BUDGETS.moduleDefaults, ...parsed.moduleDefaults },
		...(parsed.modules ? { modules: parsed.modules } : {})
	};
}

/** Normalize raw metrics without fabricating missing readings (`null` stays `null`). */
export function normalizeTargetMetrics(raw: Partial<BuildTargetMetrics> = {}): BuildTargetMetrics {
	const calls = dedupeCalls(raw.calls);
	const explicit = finiteNonNeg(raw.callMs);
	const maxObserved = calls.length === 0 ? null : Math.max(...calls.map((c) => c.durationMs));
	const callMs = explicit === null ? maxObserved : Math.max(explicit, maxObserved ?? explicit);
	return buildTargetMetricsSchema.parse({
		loadMs: finiteNonNeg(raw.loadMs),
		renderMs: finiteNonNeg(raw.renderMs),
		bundleBytes: finiteNonNeg(raw.bundleBytes),
		transferBytes: finiteNonNeg(raw.transferBytes),
		decodedBytes: finiteNonNeg(raw.decodedBytes),
		requestCount: nonNegInt(raw.requestCount),
		ttfbMs: finiteNonNeg(raw.ttfbMs),
		fcpMs: finiteNonNeg(raw.fcpMs),
		lcpMs: finiteNonNeg(raw.lcpMs),
		interactionMs: finiteNonNeg(raw.interactionMs),
		callMs,
		calls
	});
}
