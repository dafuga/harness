import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildBenchmarkBudgetsSchema, mergeBuildBudgets } from './buildBenchmarkSchema';
import type { BuildBenchmarkBudgetsV1, BuildBenchmarkResultV1 } from './buildBenchmark.types';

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
