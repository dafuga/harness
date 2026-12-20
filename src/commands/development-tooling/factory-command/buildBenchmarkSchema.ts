// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { BuildCallTiming, BuildTargetMetrics } from './buildBenchmark.types';

const SAFE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const SAFE_CALL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;
export const COMMIT_SHA_RE = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const SENSITIVE_RE =
	/(?:[a-z][a-z0-9+.-]*:\/\/|\/(?:Users|home)\/|-----BEGIN [^\n]*PRIVATE KEY|\b(?:github_pat_|gh[pousr]_|sk-|xox[baprs]-)[\w-]{6,}|\bbearer\s+\S+|\b(?:password|secret|token|api[_-]?key|cookie|auth(?:orization)?)\s*[:=])/i;
const positiveNum = z.number().finite().positive();
const nullableNonNegative = z.number().finite().nonnegative().nullable();
const nullableNonNegativeInt = z.number().int().nonnegative().nullable();

export const safeIdSchema = z
	.string()
	.refine((v) => SAFE_ID_RE.test(v) && !v.includes('..') && !SENSITIVE_RE.test(v), {
		message: 'must be a safe identifier without URLs, paths, or credentials'
	});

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
	metrics: z
		.strictObject({
			loadMs: nullableNonNegative.optional(),
			renderMs: nullableNonNegative.optional(),
			bundleBytes: nullableNonNegative.optional(),
			transferBytes: nullableNonNegative.optional(),
			decodedBytes: nullableNonNegative.optional(),
			requestCount: nullableNonNegativeInt.optional(),
			ttfbMs: nullableNonNegative.optional(),
			fcpMs: nullableNonNegative.optional(),
			lcpMs: nullableNonNegative.optional(),
			interactionMs: nullableNonNegative.optional(),
			callMs: nullableNonNegative.optional(),
			calls: z.array(buildCallTimingSchema).optional()
		})
		.default({})
});

function finiteNonNeg(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function nonNegInt(value: unknown): number | null {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

export function normalizeCalls(raw: BuildCallTiming[] | undefined): BuildCallTiming[] {
	return (raw ?? []).map((call) => buildCallTimingSchema.parse(call));
}

function maxCallMs(calls: BuildCallTiming[], explicit: unknown): number | null {
	const parsed = finiteNonNeg(explicit);
	if (calls.length === 0) return parsed;
	const maxObserved = Math.max(...calls.map((c) => c.durationMs));
	return parsed === null ? maxObserved : Math.max(parsed, maxObserved);
}

/** Normalize raw metrics without fabricating missing readings (missing stays `null`). */
export function normalizeTargetMetrics(raw: Partial<BuildTargetMetrics> = {}): BuildTargetMetrics {
	const calls = normalizeCalls(raw.calls);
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
		callMs: maxCallMs(calls, raw.callMs),
		calls
	});
}
