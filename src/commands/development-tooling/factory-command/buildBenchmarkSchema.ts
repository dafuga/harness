// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { BuildBenchmarkBudgetsV1, BuildCallTiming } from './buildBenchmark.types';

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const SAFE_PAGE_ID_RE = /^[A-Za-z0-9:][A-Za-z0-9._:/-]{0,119}$/;
const SAFE_CALL_RE = /^[A-Za-z0-9:][A-Za-z0-9._:/-]{0,119}$/;
export const COMMIT_SHA_RE = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const SENSITIVE_RE =
	/(?:[a-z][a-z0-9+.-]*:\/\/|\/(?:Users|home)\/|-----BEGIN [^\n]*PRIVATE KEY|\b(?:github_pat_|gh[pousr]_|sk-|xox[baprs]-)[\w-]{6,}|\bbearer\s+\S+|\b(?:password|secret|token|api[_-]?key|cookie|auth(?:orization)?)\s*[:=])/i;
const positiveNum = z.number().finite().positive();
const nullableNonNegative = z.number().finite().nonnegative().nullable();
const nullableNonNegativeInt = z.number().int().nonnegative().nullable();

/** Conservative default v1 budgets enforced whenever no override file is supplied. */
export const DEFAULT_BUILD_BUDGETS: BuildBenchmarkBudgetsV1 = {
	schemaVersion: 1,
	page: {
		loadMs: 3000,
		renderMs: 1000,
		bundleBytes: 1_048_576,
		transferBytes: 524_288,
		decodedBytes: 2_097_152,
		requestCount: 60,
		ttfbMs: 800,
		fcpMs: 1800,
		lcpMs: 2500,
		interactionMs: 200,
		callMs: 1000
	},
	moduleDefaults: {
		renderMs: 500,
		bundleBytes: 262_144,
		transferBytes: 131_072,
		decodedBytes: 524_288,
		callMs: 500
	}
};

export const safeIdSchema = z
	.string()
	.refine((v) => SAFE_ID_RE.test(v) && !v.includes('..') && !SENSITIVE_RE.test(v), {
		message: 'must be a safe identifier without URLs, paths, or credentials'
	});

/** Allows PR #2696 sanitized route IDs like `hub/home` and `hub/projects/:id`. */
export const safePageIdSchema = z
	.string()
	.refine(
		(v) =>
			SAFE_PAGE_ID_RE.test(v) &&
			!v.includes('..') &&
			!v.includes('//') &&
			!/[?#@]/.test(v) &&
			!SENSITIVE_RE.test(v),
		{ message: 'must be a safe page identifier without URLs, queries, or credentials' }
	);

export const safeCallNameSchema = z
	.string()
	.refine(
		(v) =>
			SAFE_CALL_RE.test(v) &&
			!v.includes('..') &&
			!v.includes('//') &&
			!/[?#@]/.test(v) &&
			!SENSITIVE_RE.test(v),
		{ message: 'operation name must be sanitized with no URLs, queries, or credentials' }
	);

export const safeRelativePathSchema = z
	.string()
	.min(1)
	.max(240)
	.refine(
		(v) =>
			!v.startsWith('/') &&
			!v.includes('\\') &&
			!v.split('/').some((seg) => !seg || seg === '.' || seg === '..') &&
			!/[?#@]/.test(v) &&
			!SENSITIVE_RE.test(v),
		{ message: 'sourcePath must be a safe repo-relative path' }
	);

export const performanceBudgetSchema = z.strictObject({
	loadMs: positiveNum.optional(),
	renderMs: positiveNum.optional(),
	bundleBytes: positiveNum.optional(),
	transferBytes: positiveNum.optional(),
	decodedBytes: positiveNum.optional(),
	requestCount: z.number().int().positive().optional(),
	ttfbMs: positiveNum.optional(),
	fcpMs: positiveNum.optional(),
	lcpMs: positiveNum.optional(),
	interactionMs: positiveNum.optional(),
	callMs: positiveNum.optional()
});

export const buildBenchmarkBudgetsSchema = z.strictObject({
	schemaVersion: z.literal(1),
	page: performanceBudgetSchema.optional(),
	moduleDefaults: performanceBudgetSchema.optional(),
	modules: z.record(safeIdSchema, performanceBudgetSchema).optional()
});

export const buildCallTimingSchema = z.strictObject({
	kind: z.enum(['factory', 'api']),
	name: safeCallNameSchema,
	durationMs: z.number().finite().nonnegative()
});

export const buildTargetMetricsSchema = z.strictObject({
	loadMs: nullableNonNegative,
	renderMs: nullableNonNegative,
	bundleBytes: nullableNonNegative,
	transferBytes: nullableNonNegative,
	decodedBytes: nullableNonNegative,
	requestCount: nullableNonNegativeInt,
	ttfbMs: nullableNonNegative,
	fcpMs: nullableNonNegative,
	lcpMs: nullableNonNegative,
	interactionMs: nullableNonNegative,
	callMs: nullableNonNegative,
	calls: z.array(buildCallTimingSchema)
});

export const buildBenchmarkModuleInputSchema = z.strictObject({
	targetId: safeIdSchema,
	sourcePath: safeRelativePathSchema.optional(),
	metrics: buildTargetMetricsSchema.partial().default({})
});

/** Strict 70v4h3 E2E history v1 JSONL row schema. Rejects unknown keys, URLs, and credentials. */
export const e2eHistoryRowV1Schema = z.strictObject({
	version: z.literal(1),
	runId: safeIdSchema,
	commit: z.string().regex(COMMIT_SHA_RE),
	pageId: safePageIdSchema,
	device: z.enum(['desktop', 'tablet', 'mobile']),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	recordedAt: z.string().datetime({ offset: true }),
	ttfbMs: nullableNonNegative,
	fcpMs: nullableNonNegative,
	lcpMs: nullableNonNegative,
	interactionMs: nullableNonNegative,
	loadMs: nullableNonNegative.optional(),
	renderMs: nullableNonNegative.optional(),
	bundleBytes: nullableNonNegative.optional(),
	calls: z.array(buildCallTimingSchema),
	transferBytes: nullableNonNegative,
	decodedBytes: nullableNonNegative,
	requestCount: nullableNonNegativeInt
});

export const finiteNonNeg = (v: unknown): number | null =>
	typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
export const nonNegInt = (v: unknown): number | null =>
	typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

/** Preserve order while dropping exact duplicate `(kind, name, durationMs)` call entries. */
export function dedupeCalls(calls: BuildCallTiming[] | undefined): BuildCallTiming[] {
	const seen = new Set<string>();
	const result: BuildCallTiming[] = [];
	for (const raw of calls ?? []) {
		const call = buildCallTimingSchema.parse(raw);
		const key = JSON.stringify([call.kind, call.name, call.durationMs]);
		if (!seen.has(key)) {
			seen.add(key);
			result.push(call);
		}
	}
	return result;
}

export {
	aggregateHistoryRows,
	medianNullable,
	mergeBuildBudgets,
	normalizeTargetMetrics
} from './buildBenchmarkNormalize';
