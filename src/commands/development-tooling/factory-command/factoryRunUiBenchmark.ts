// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import {
	assertBuildBenchmarkPassed,
	dedupeCalls,
	evaluateBuildBenchmark,
	loadBuildBudgetsFile,
	mergeBuildBudgets
} from './buildBenchmark';
import { writeBenchmarkJson } from './buildBenchmarkExec';
import {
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
import type { BuildBenchmarkBudgetsV1, BuildTargetMetrics } from './buildBenchmark.types';
import {
	parseExtraCalls,
	readDirectEvidence,
	readHistoryEvidence
} from './factoryRunUiBenchmarkEvidence';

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
