// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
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
import { writeBenchmarkJson } from './buildBenchmarkExec';
import {
	buildMeasurementRequest,
	discoverManifestModules,
	resolveGeneratedBuildCommit,
	runIsolatedTestFactoryMeasurement,
	type BenchmarkRunnerDeps
} from './buildBenchmarkRunner';
import { COMMIT_SHA_RE } from './buildBenchmarkSchema';
import type {
	BenchmarkInvocationRecord,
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

/** Read and strictly validate 70v4h3 E2E history v1 JSONL rows matching `commit` and `pageId`. */
export function readMatchingHistoryMetrics(
	historyPath: string,
	match: { commit: string | null; pageId: string; device?: E2eHistoryRowV1['device'] }
): { metrics: BuildTargetMetrics; matchedRows: number } | null {
	if (!match.commit || !COMMIT_SHA_RE.test(match.commit)) return null;
	if (!existsSync(historyPath)) badRequest('Benchmark history file not found');
	if (lstatSync(historyPath).isSymbolicLink()) {
		badRequest('Refusing symlinked benchmark history file');
	}
	const rows = readFileSync(historyPath, 'utf8')
		.split(/\r?\n/)
		.filter((line) => line.trim().length > 0)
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
	commit: string | null,
	pageId: string
): VerifiedEvidence {
	const extraCalls = parseExtraCalls(request);
	const device = request.device as E2eHistoryRowV1['device'] | undefined;
	const matched = readMatchingHistoryMetrics(historyPath, { commit, pageId, device });
	const modules = parseInputModules(request);
	const base = { modules, device: device ?? ('build' as const) };
	const invocation: BenchmarkInvocationRecord = {
		runner: 'history-v1',
		isolated: true,
		commit,
		pageId,
		moduleIds: modules.map((m) => m.targetId),
		status: matched ? 'passed' : 'unmeasured',
		...(matched ? {} : { reason: 'NO_MATCHING_HISTORY_ROWS' })
	};
	if (!matched) {
		return {
			...base,
			source: 'unmeasured',
			pageMetrics: { calls: dedupeCalls(extraCalls) },
			invocation
		};
	}
	return {
		...base,
		source: 'history-v1',
		pageMetrics: {
			...matched.metrics,
			calls: dedupeCalls([...matched.metrics.calls, ...extraCalls])
		},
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
		const evidence = readHistoryEvidence(historyPath, request, commit, pageId);
		return { commit, pageId, expectedModules, evidence };
	}
	const direct = readDirectEvidence(request, { commit, pageId, expectedModules });
	if (direct) return { commit, pageId, expectedModules, evidence: direct };
	const req = buildMeasurementRequest(root, request, commit, manifestModules);
	const history = deps?.readHistory ?? readMatchingHistoryMetrics;
	const measured = await runIsolatedTestFactoryMeasurement(root, req, outDir, {
		...deps,
		readHistory: history
	});
	const calls = dedupeCalls([...measured.calls, ...parseExtraCalls(request)]);
	return {
		commit,
		pageId,
		expectedModules,
		evidence: { ...measured, pageMetrics: { ...measured.pageMetrics, calls } }
	};
}

/** Enforce v1 budgets via isolated TestFactory auto-measurement or matching 70v4h3 history. */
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
