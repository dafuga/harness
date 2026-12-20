// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
import {
	assertBuildBenchmarkPassed,
	buildBenchmarkModuleInputSchema,
	buildCallTimingSchema,
	buildTargetMetricsSchema,
	dedupeCalls,
	evaluateBuildBenchmark,
	loadBuildBudgetsFile,
	mergeBuildBudgets
} from './buildBenchmark';
import { writeBenchmarkJson } from './buildBenchmarkExec';
import {
	mergeBenchmarkModules,
	readHistoryJsonlRows,
	selectHistoryBundle,
	type HistoryBundleMatch
} from './buildBenchmarkHistory';
import {
	buildMeasurementRequest,
	discoverManifestModules,
	resolveGeneratedBuildCommit,
	resolveIsolatedContainerSuite,
	runIsolatedTestFactoryMeasurement,
	type BenchmarkRunnerDeps
} from './buildBenchmarkRunner';
import type {
	BenchmarkInvocationRecord,
	BenchmarkManifestModule,
	BuildBenchmarkBudgetsV1,
	BuildBenchmarkModuleInput,
	BuildBenchmarkResultV1,
	BuildBenchmarkSource,
	BuildCallTiming,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';

export { bindBenchmarkStep, recordFactoryStepTiming } from './factoryRunUiBenchmarkBind';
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

/** Read and strictly validate PR #2696 / 70v4h3 E2E history v1 JSONL rows matching `commit` and `pageId`. */
export function readMatchingHistoryMetrics(
	historyPath: string,
	match: Omit<HistoryBundleMatch, 'modules'>
): { metrics: BuildTargetMetrics; matchedRows: number } | null {
	const { pageMetrics, matchedPageRows } = selectHistoryBundle(
		readHistoryJsonlRows(historyPath),
		match
	);
	return pageMetrics && matchedPageRows > 0
		? { metrics: pageMetrics, matchedRows: matchedPageRows }
		: null;
}

const parseExtraCalls = (request: FactoryJsonRecord): BuildCallTiming[] =>
	request.calls === undefined ? [] : z.array(buildCallTimingSchema).parse(request.calls);

const parseInputModules = (request: FactoryJsonRecord): BuildBenchmarkModuleInput[] =>
	Array.isArray(request.modules) && request.modules.length > 0
		? z.array(buildBenchmarkModuleInputSchema).parse(request.modules)
		: [];

function hasMeasuredValue(metrics: Partial<BuildTargetMetrics> | undefined): boolean {
	if (!metrics) return false;
	return Object.entries(metrics).some(([k, v]) =>
		k === 'calls' ? Array.isArray(v) && v.length > 0 : typeof v === 'number' && Number.isFinite(v)
	);
}

interface VerifiedEvidence {
	source: BuildBenchmarkSource;
	pageMetrics: Partial<BuildTargetMetrics>;
	modules: BuildBenchmarkModuleInput[];
	device: BuildBenchmarkResultV1['device'];
	invocation?: BenchmarkInvocationRecord;
}

function readHistoryEvidence(
	historyPath: string,
	request: FactoryJsonRecord,
	ctx: {
		commit: string | null;
		pageId: string;
		suite?: string;
		manifestModules: BenchmarkManifestModule[];
	}
): VerifiedEvidence {
	const extraCalls = parseExtraCalls(request);
	const device = request.device as E2eHistoryRowV1['device'] | undefined;
	const bundle = selectHistoryBundle(readHistoryJsonlRows(historyPath), {
		commit: ctx.commit,
		pageId: ctx.pageId,
		suite: ctx.suite,
		device,
		modules: ctx.manifestModules
	});
	const modules = mergeBenchmarkModules(bundle.modules, parseInputModules(request));
	const hasAny = bundle.matchedPageRows > 0 || modules.length > 0;
	const invocation: BenchmarkInvocationRecord = {
		runner: 'history-v1',
		isolated: true,
		commit: ctx.commit,
		pageId: ctx.pageId,
		moduleIds: ctx.manifestModules.map((m) => m.targetId),
		status: hasAny ? 'passed' : 'unmeasured',
		...(hasAny ? {} : { reason: 'NO_MATCHING_HISTORY_ROWS' })
	};
	const calls = dedupeCalls([...(bundle.pageMetrics?.calls ?? []), ...extraCalls]);
	return {
		source: hasAny ? 'history-v1' : 'unmeasured',
		pageMetrics: bundle.pageMetrics ? { ...bundle.pageMetrics, calls } : { calls },
		modules,
		device: device ?? 'build',
		invocation
	};
}

function readDirectEvidence(
	request: FactoryJsonRecord,
	ctx: { commit: string | null; pageId: string; expectedModules: string[] }
): VerifiedEvidence | null {
	const rawPage =
		request.pageMetrics === undefined
			? undefined
			: buildTargetMetricsSchema.partial().parse(request.pageMetrics);
	const modules = parseInputModules(request);
	if (!hasMeasuredValue(rawPage) && modules.length === 0) return null;
	const calls = dedupeCalls([...(rawPage?.calls ?? []), ...parseExtraCalls(request)]);
	const invocation: BenchmarkInvocationRecord = {
		runner: 'direct',
		isolated: true,
		commit: ctx.commit,
		pageId: ctx.pageId,
		moduleIds: ctx.expectedModules,
		status: 'passed'
	};
	return {
		source: 'test-factory',
		pageMetrics: { ...rawPage, calls },
		modules,
		device: 'build',
		invocation
	};
}

const readPageId = (request: FactoryJsonRecord): string =>
	(typeof request.pageId === 'string' && request.pageId.trim()) ||
	(typeof request.name === 'string' && request.name.trim()) ||
	'page';

async function resolveEvidence(
	root: string,
	request: FactoryJsonRecord,
	outDir: string | undefined,
	deps?: BenchmarkRunnerDeps
) {
	const commit = resolveGeneratedBuildCommit(request);
	const pageId = readPageId(request);
	if (request.evidenceCommit !== undefined && request.evidenceCommit !== commit) {
		badRequest('Benchmark evidence commit does not match build commit');
	}
	const manifestModules = discoverManifestModules(root, request);
	const expectedModules = manifestModules.map((m) => m.targetId);
	const historyPath = request['benchmark-history'] ?? request.historyPath;
	if (typeof historyPath === 'string' && historyPath.trim()) {
		const suite = resolveIsolatedContainerSuite(root, request);
		const evidence = readHistoryEvidence(historyPath, request, {
			commit,
			pageId,
			suite,
			manifestModules
		});
		return { commit, pageId, expectedModules, evidence };
	}
	const direct = readDirectEvidence(request, { commit, pageId, expectedModules });
	if (direct) return { commit, pageId, expectedModules, evidence: direct };
	const req = buildMeasurementRequest(root, request, commit, manifestModules);
	const measured = await runIsolatedTestFactoryMeasurement(root, req, outDir, deps);
	const calls = dedupeCalls([...measured.calls, ...parseExtraCalls(request)]);
	return {
		commit,
		pageId,
		expectedModules,
		evidence: { ...measured, pageMetrics: { ...measured.pageMetrics, calls } }
	};
}

/** Enforce v1 budgets via isolated TestFactory PR #2696 page-speed output or explicit history. */
export async function runUiBenchmark(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string,
	deps?: BenchmarkRunnerDeps
): Promise<FactoryJsonRecord> {
	const budgets = resolveBudgets(root, request);
	const { commit, pageId, expectedModules, evidence } = await resolveEvidence(
		root,
		request,
		outDir,
		deps
	);
	const runId =
		typeof request.runId === 'string' && request.runId.trim()
			? request.runId.trim()
			: `bench-${randomUUID().slice(0, 12)}`;
	const result = evaluateBuildBenchmark({
		runId,
		commit,
		pageId,
		...evidence,
		expectedModules,
		budgets
	});
	writeBenchmarkJson(outDir, 'benchmark-result.json', result);
	assertBuildBenchmarkPassed(result);
	return { ok: true, passed: true, benchmark: result };
}
