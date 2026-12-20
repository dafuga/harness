// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import {
	runPageSpeedSuite,
	unmeasuredOutcome,
	validateTelemetryForRequest,
	writeBenchmarkJson,
	type IsolatedCliExecutor
} from './buildBenchmarkExec';
import { COMMIT_SHA_RE, safeIdSchema, safePageIdSchema } from './buildBenchmarkSchema';
import { discoverManifestModules, readJsonNoSymlink } from './buildBenchmarkTelemetry';
import type {
	BenchmarkInvocationRecord,
	BenchmarkManifestModule,
	BenchmarkMeasurementRequestV1,
	BenchmarkTelemetryV1,
	BuildBenchmarkResultV1
} from './buildBenchmark.types';

export { discoverManifestModules, validateTelemetryForRequest };

export type BenchmarkMeasureFn = (
	req: BenchmarkMeasurementRequestV1
) => Promise<BenchmarkTelemetryV1 | unknown>;

export interface BenchmarkRunnerDeps {
	measure?: BenchmarkMeasureFn;
	historyDir?: string;
	execCli?: IsolatedCliExecutor;
}

const optText = (v: unknown): string | undefined =>
	typeof v === 'string' && v.trim() ? v.trim() : undefined;

function badRequest(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

function pickCandidateCommit(request: FactoryJsonRecord): string | null {
	const landed = request['landed-parts'] as Record<string, unknown> | undefined;
	return (
		optText(request.buildCommit) ??
		optText(landed?.waveCommit) ??
		optText(landed?.commit) ??
		optText(request.commit) ??
		null
	);
}

/** Resolve the generated build revision SHA; never accept `planCommit` as the build commit. */
export function resolveGeneratedBuildCommit(request: FactoryJsonRecord): string | null {
	const commit = pickCandidateCommit(request);
	if (commit !== null && !COMMIT_SHA_RE.test(commit)) badRequest('Invalid benchmark commit SHA');
	const planCommit = optText(request.planCommit);
	if (planCommit && commit === planCommit) {
		badRequest('Benchmark must target the generated build revision, not planCommit');
	}
	return commit;
}

/** Pick an eligible containerized suite from `harness.tester.json`; never pick non-container suites. */
export function resolveIsolatedContainerSuite(
	root: string,
	request: FactoryJsonRecord
): string | undefined {
	const cfgPath = join(root, 'harness.tester.json');
	if (!existsSync(cfgPath)) return undefined;
	const parsed = readJsonNoSymlink(cfgPath, 'harness.tester.json') as {
		suites?: Record<string, { runtime?: unknown }>;
	};
	const containers = Object.entries(parsed?.suites ?? {})
		.filter(([, s]) => s && typeof s === 'object' && s.runtime === 'container')
		.map(([name]) => name);
	const requested = optText(request.suite);
	if (requested) {
		const suite = safeIdSchema.parse(requested);
		if (!containers.includes(suite)) badRequest(`Suite ${suite} is not a container suite`);
		return suite;
	}
	const hint = JSON.stringify([
		request.pageId,
		request.name,
		request.target,
		request.approvedPlan
	]).toLowerCase();
	if (containers.includes('hub-web') && hint.includes('hub')) return 'hub-web';
	if (containers.includes('reports-web') && hint.includes('report')) return 'reports-web';
	return containers[0];
}

const parseKind = (raw: unknown): BenchmarkMeasurementRequestV1['kind'] =>
	raw === 'component' || raw === 'feature' || raw === 'page' ? raw : 'page';
const parseDevice = (raw: unknown): BuildBenchmarkResultV1['device'] =>
	raw === 'desktop' || raw === 'tablet' || raw === 'mobile' ? raw : 'build';

/** Build the strict isolated TestFactory measurement request for the generated build revision. */
export function buildMeasurementRequest(
	root: string,
	request: FactoryJsonRecord,
	commit: string | null,
	modules: BenchmarkManifestModule[]
): BenchmarkMeasurementRequestV1 {
	if (!commit || !COMMIT_SHA_RE.test(commit)) {
		badRequest('Cannot measure without a generated build revision SHA');
	}
	const pageId = safePageIdSchema.parse(optText(request.pageId) ?? optText(request.name) ?? 'page');
	const suite = resolveIsolatedContainerSuite(root, request);
	return {
		version: 1,
		kind: parseKind(request.kind ?? request.target),
		pageId,
		commit,
		device: parseDevice(request.device),
		isolated: true,
		modules,
		...(suite ? { suite } : {})
	};
}

function suiteCommand(req: BenchmarkMeasurementRequestV1): string[] | undefined {
	if (!req.suite) return undefined;
	return [
		'harness',
		'test',
		'e2e',
		req.kind,
		'--suite',
		req.suite,
		'--profile',
		'good-lte',
		'--seed',
		'1'
	];
}

function invocationMeta(req: BenchmarkMeasurementRequestV1, command?: string[]) {
	return {
		runner: 'test-factory' as const,
		isolated: true,
		commit: req.commit,
		pageId: req.pageId,
		moduleIds: req.modules.map((m) => m.targetId),
		...(req.suite ? { suite: req.suite } : {}),
		...(command ? { command } : {})
	};
}

async function runWithDepsMeasure(
	measure: BenchmarkMeasureFn,
	req: BenchmarkMeasurementRequestV1,
	meta: Omit<BenchmarkInvocationRecord, 'status' | 'exitCode' | 'durationMs' | 'reason'>
) {
	const startedAt = performance.now();
	const validated = validateTelemetryForRequest(await measure(req), req);
	const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
	return {
		...validated,
		invocation: { ...meta, status: 'passed' as const, exitCode: 0, durationMs }
	};
}

function buildSuiteOutcome(
	meta: Omit<BenchmarkInvocationRecord, 'status' | 'exitCode' | 'durationMs' | 'reason'>,
	req: BenchmarkMeasurementRequestV1,
	run: Awaited<ReturnType<typeof runPageSpeedSuite>>
) {
	const hasAny = run.bundle.matchedPageRows > 0 || run.bundle.modules.length > 0;
	const missingStatus = run.exitCode === 0 ? 'unmeasured' : 'failed';
	const inv: BenchmarkInvocationRecord = {
		...meta,
		historyFiles: run.historyFiles,
		revisionVerified: run.revisionVerified,
		status: hasAny ? 'passed' : missingStatus,
		exitCode: run.exitCode,
		durationMs: run.durationMs,
		...(hasAny ? {} : { reason: run.reason ?? 'NO_MATCHING_PAGE_SPEED_ROWS' })
	};
	if (!hasAny) return unmeasuredOutcome(req.device, inv);
	return {
		source: 'history-v1' as const,
		pageMetrics: run.bundle.pageMetrics ?? {},
		modules: run.bundle.modules,
		calls: run.bundle.pageMetrics?.calls ?? [],
		device: req.device,
		invocation: inv
	};
}

/** Auto-invoke isolated `harness test e2e` and consume real PR #2696 page-speed JSONL output. */
export async function runIsolatedTestFactoryMeasurement(
	root: string,
	req: BenchmarkMeasurementRequestV1,
	outDir: string | undefined,
	deps?: BenchmarkRunnerDeps
) {
	const command = suiteCommand(req);
	const meta = invocationMeta(req, command);
	const save = (inv: BenchmarkInvocationRecord) =>
		writeBenchmarkJson(outDir, 'benchmark-invocation.json', inv);
	writeBenchmarkJson(outDir, 'benchmark-request.json', req);
	if (deps?.measure) {
		const res = await runWithDepsMeasure(deps.measure, req, meta);
		save(res.invocation);
		return res;
	}
	if (!command) {
		const inv: BenchmarkInvocationRecord = {
			...meta,
			status: 'unmeasured',
			reason: 'NO_ISOLATED_CONTAINER_SUITE'
		};
		save(inv);
		return unmeasuredOutcome(req.device, inv);
	}
	const run = await runPageSpeedSuite(root, req, command, {
		historyDir: deps?.historyDir,
		execCli: deps?.execCli
	});
	const outcome = buildSuiteOutcome(meta, req, run);
	save(outcome.invocation);
	return outcome;
}
