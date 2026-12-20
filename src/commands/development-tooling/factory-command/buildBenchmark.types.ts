// @harness-uid u_kw7hf3onif
export const PERFORMANCE_BUDGET_METRICS = [
	'loadMs',
	'renderMs',
	'bundleBytes',
	'transferBytes',
	'decodedBytes',
	'requestCount',
	'ttfbMs',
	'fcpMs',
	'lcpMs',
	'interactionMs',
	'callMs'
] as const;

export type PerformanceBudgetMetric = (typeof PERFORMANCE_BUDGET_METRICS)[number];
export type BuildBenchmarkSource = 'history-v1' | 'test-factory' | 'unmeasured';

/** All limits are optional positive finite numbers (`requestCount` must be a positive integer). */
export interface PerformanceBudget {
	loadMs?: number;
	renderMs?: number;
	bundleBytes?: number;
	transferBytes?: number;
	decodedBytes?: number;
	requestCount?: number;
	ttfbMs?: number;
	fcpMs?: number;
	lcpMs?: number;
	interactionMs?: number;
	callMs?: number;
}

export interface BuildBenchmarkBudgetsV1 {
	schemaVersion: 1;
	page?: PerformanceBudget;
	/** Default limits applied to every constituent module unless overridden in `modules[id]`. */
	moduleDefaults?: PerformanceBudget;
	/** Per-module budget overrides keyed by module/part id. */
	modules?: Record<string, PerformanceBudget>;
}

export interface BuildCallTiming {
	kind: 'factory' | 'api';
	/** Sanitized operation identifier only; never raw URLs, query strings, or payloads. */
	name: string;
	durationMs: number;
}

export interface BuildTargetMetrics {
	loadMs: number | null;
	renderMs: number | null;
	bundleBytes: number | null;
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	/** Maximum observed duration across deduped `calls`, or `null` when none were observed. */
	callMs: number | null;
	calls: BuildCallTiming[];
}

/** Aligned with 70v4h3 E2E history v1 JSONL row schema. */
export interface E2eHistoryRowV1 {
	version: 1;
	runId: string;
	commit: string;
	pageId: string;
	device: 'desktop' | 'tablet' | 'mobile';
	width: number;
	height: number;
	recordedAt: string;
	ttfbMs: number | null;
	fcpMs: number | null;
	lcpMs: number | null;
	interactionMs: number | null;
	loadMs?: number | null;
	renderMs?: number | null;
	bundleBytes?: number | null;
	calls: BuildCallTiming[];
	transferBytes: number | null;
	decodedBytes: number | null;
	requestCount: number | null;
}

export interface BuildBudgetViolation {
	scope: 'page' | 'module';
	targetId: string;
	metric: PerformanceBudgetMetric;
	limit: number;
	actual: number | null;
	reason: 'exceeded' | 'missing';
}

export interface BuildBenchmarkTargetResult {
	scope: 'page' | 'module';
	targetId: string;
	sourcePath?: string;
	metrics: BuildTargetMetrics;
	budget: PerformanceBudget;
	violations: BuildBudgetViolation[];
	passed: boolean;
}

export interface BenchmarkManifestModule {
	targetId: string;
	sourcePath?: string;
}

export interface BenchmarkMeasurementRequestV1 {
	version: 1;
	kind: 'page' | 'component' | 'feature';
	pageId: string;
	/** Full 40- or 64-character generated build revision SHA (never `planCommit`). */
	commit: string;
	device: BuildBenchmarkResultV1['device'];
	isolated: true;
	modules: BenchmarkManifestModule[];
	suite?: string;
}

export interface BenchmarkTelemetryV1 {
	version: 1;
	runId?: string;
	commit: string;
	pageId: string;
	device?: BuildBenchmarkResultV1['device'];
	recordedAt?: string;
	isolated: true;
	pageMetrics?: Partial<BuildTargetMetrics>;
	modules: BuildBenchmarkModuleInput[];
	calls?: BuildCallTiming[];
}

export interface BenchmarkInvocationRecord {
	runner: 'test-factory' | 'history-v1' | 'direct';
	isolated: boolean;
	commit: string | null;
	pageId: string;
	command?: string[];
	suite?: string;
	moduleIds: string[];
	historyFiles?: string[];
	revisionVerified?: boolean;
	status: 'passed' | 'unmeasured' | 'failed';
	exitCode?: number | null;
	durationMs?: number;
	reason?: string;
}

export interface BuildBenchmarkResultV1 {
	version: 1;
	runId: string;
	/** Full 40- or 64-character commit SHA when known, otherwise `null`. */
	commit: string | null;
	pageId: string;
	recordedAt: string;
	device: 'desktop' | 'tablet' | 'mobile' | 'build';
	source: BuildBenchmarkSource;
	page: BuildBenchmarkTargetResult;
	modules: BuildBenchmarkTargetResult[];
	budgets: BuildBenchmarkBudgetsV1;
	violations: BuildBudgetViolation[];
	passed: boolean;
	invocation?: BenchmarkInvocationRecord;
}

export interface BuildBenchmarkModuleInput {
	targetId: string;
	sourcePath?: string;
	metrics: Partial<BuildTargetMetrics>;
}

export interface BuildBenchmarkEvaluationInput {
	runId: string;
	commit?: string | null;
	pageId: string;
	recordedAt?: string;
	device?: BuildBenchmarkResultV1['device'];
	source?: BuildBenchmarkSource;
	pageMetrics?: Partial<BuildTargetMetrics>;
	modules: BuildBenchmarkModuleInput[];
	expectedModules?: string[];
	budgets?: BuildBenchmarkBudgetsV1;
	invocation?: BenchmarkInvocationRecord;
}
