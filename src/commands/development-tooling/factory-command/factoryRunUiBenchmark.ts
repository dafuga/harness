// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { compile as svelteCompile } from 'svelte/compiler';
import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { FactoryRunContext } from './factoryRunRunner.types';
import {
	assertBuildBenchmarkPassed,
	buildBenchmarkBudgetsSchema,
	buildBenchmarkModuleInputSchema,
	buildCallTimingSchema,
	buildTargetMetricsSchema,
	evaluateBuildBenchmark,
	loadBuildBudgetsFile
} from './buildBenchmark';
import { normalizeCalls, safeIdSchema, safeRelativePathSchema } from './buildBenchmarkSchema';
import type {
	BuildBenchmarkBudgetsV1,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1,
	BuildCallTiming,
	BuildMeasureSvelteOptions,
	BuildTargetMetrics
} from './buildBenchmark.types';

const DEFAULT_BUDGETS_FILE = 'harness.build.budgets.json';

function moduleTargetId(filePath: string, basenames: Map<string, number>): string {
	const base = filePath.replace(/\.svelte$/, '').split('/').at(-1) ?? filePath;
	if ((basenames.get(base) ?? 0) <= 1) return safeIdSchema.parse(base);
	const qualified = filePath
		.replace(/\.svelte$/, '')
		.replace(/[^A-Za-z0-9._:-]+/g, '-')
		.slice(-120);
	return safeIdSchema.parse(qualified);
}

/** Compile real Svelte files and measure exact JS/CSS bytes, gzip transfer bytes, and compile time. */
export function measureUiPartBundle(
	uiPartCode: string,
	options: BuildMeasureSvelteOptions = {}
): { modules: BuildBenchmarkModuleInput[]; calls: BuildCallTiming[] } {
	const fileSchema = z.strictObject({ path: safeRelativePathSchema, content: z.string() });
	const parsed = z
		.strictObject({ files: z.array(fileSchema).min(1) })
		.parse(JSON.parse(uiPartCode));
	const basenames = new Map<string, number>();
	for (const file of parsed.files) {
		const base = file.path.replace(/\.svelte$/, '').split('/').at(-1) ?? file.path;
		basenames.set(base, (basenames.get(base) ?? 0) + 1);
	}
	const compiler = options.compile ?? ((source, opts) => svelteCompile(source, opts));
	const calls: BuildCallTiming[] = normalizeCalls(options.extraCalls);
	const modules = parsed.files.map((file) => {
		const start = performance.now();
		const compiled = compiler(file.content, { filename: file.path, css: 'injected' });
		const durationMs = Math.max(0, performance.now() - start);
		const rawBytes = Buffer.from(compiled.js.code + (compiled.css?.code ?? ''), 'utf8');
		const targetId = moduleTargetId(file.path, basenames);
		const call: BuildCallTiming = {
			kind: 'factory',
			name: `svelte-compile:${targetId}`,
			durationMs
		};
		calls.push(call);
		return {
			targetId,
			sourcePath: file.path,
			metrics: {
				renderMs: durationMs,
				bundleBytes: rawBytes.byteLength,
				decodedBytes: rawBytes.byteLength,
				transferBytes: gzipSync(rawBytes, { level: 6 }).byteLength,
				requestCount: 1,
				callMs: durationMs,
				calls: [call]
			}
		};
	});
	return { modules, calls };
}

function resolveBudgets(root: string, request: FactoryJsonRecord): BuildBenchmarkBudgetsV1 {
	const inline = request['benchmark-budgets'] ?? request.budgets;
	if (inline !== undefined) return buildBenchmarkBudgetsSchema.parse(inline);
	const file = join(root, DEFAULT_BUDGETS_FILE);
	if (!existsSync(file)) return { schemaVersion: 1 };
	if (lstatSync(file).isSymbolicLink()) {
		throw Object.assign(new Error('Refusing symlinked benchmark budget file'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	return loadBuildBudgetsFile(file);
}

function readOptionalCalls(request: FactoryJsonRecord): BuildCallTiming[] {
	return request.calls === undefined ? [] : z.array(buildCallTimingSchema).parse(request.calls);
}

function readModules(request: FactoryJsonRecord): {
	modules: BuildBenchmarkModuleInput[];
	calls: BuildCallTiming[];
} {
	const code = request['ui-part-code'];
	if (typeof code === 'string' && code.trim().length > 0) {
		return measureUiPartBundle(code, { extraCalls: readOptionalCalls(request) });
	}
	if (Array.isArray(request.modules) && request.modules.length > 0) {
		return {
			modules: z.array(buildBenchmarkModuleInputSchema).min(1).parse(request.modules),
			calls: readOptionalCalls(request)
		};
	}
	throw Object.assign(new Error('Missing ui-part-code or modules for benchmark'), {
		code: 'INVALID_BUILD_REQUEST'
	});
}

function readPageMetrics(request: FactoryJsonRecord): Partial<BuildTargetMetrics> | undefined {
	return request.pageMetrics === undefined
		? undefined
		: buildTargetMetricsSchema.partial().parse(request.pageMetrics);
}

function writeArtifact(outDir: string | undefined, result: BuildBenchmarkResultV1) {
	if (!outDir || !isAbsolute(outDir)) return;
	mkdirSync(outDir, { recursive: true });
	if (lstatSync(outDir).isSymbolicLink()) {
		throw Object.assign(new Error('Invalid benchmark output directory'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
	writeFileSync(join(outDir, 'benchmark-result.json'), JSON.stringify(result, null, 2) + '\n');
}

function resolvePageId(request: FactoryJsonRecord): string {
	for (const candidate of [request.pageId, request.name]) {
		if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
	}
	return 'page';
}

/** Measure real page and constituent module metrics and enforce declared budgets. */
export function runUiBenchmark(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string
): FactoryJsonRecord {
	const budgets = resolveBudgets(root, request);
	const { modules, calls } = readModules(request);
	const pageMetrics = readPageMetrics(request);
	const commit = typeof request.commit === 'string' ? request.commit : null;
	const runId =
		typeof request.runId === 'string' && request.runId.trim()
			? request.runId.trim()
			: `bench-${randomUUID().slice(0, 12)}`;
	const result = evaluateBuildBenchmark({
		runId,
		commit,
		pageId: resolvePageId(request),
		device: 'build',
		pageMetrics: { ...pageMetrics, calls: [...(pageMetrics?.calls ?? []), ...calls] },
		modules,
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

/** Bind only trusted run-bag inputs and recorded step timings to `benchmark:run`. */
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
			'ui-part-code': bag['ui-part-code'],
			'benchmark-budgets': bag['benchmark-budgets'],
			calls: [...(stepTimings.get(ctx) ?? []), ...extra],
			pageMetrics: request.pageMetrics
		});
	};
}
