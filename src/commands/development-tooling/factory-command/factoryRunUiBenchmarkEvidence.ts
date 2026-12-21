import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
import {
	buildBenchmarkModuleInputSchema,
	buildCallTimingSchema,
	buildTargetMetricsSchema,
	dedupeCalls
} from './buildBenchmark';
import {
	mergeBenchmarkModules,
	readHistoryJsonlRows,
	selectHistoryBundle
} from './buildBenchmarkHistory';
import type {
	BenchmarkInvocationRecord,
	BenchmarkManifestModule,
	BuildBenchmarkModuleInput,
	BuildCallTiming,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';
import type { VerifiedEvidence } from './factoryRunUiBenchmark.types';

export const parseExtraCalls = (request: FactoryJsonRecord): BuildCallTiming[] =>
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

export function readHistoryEvidence(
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

export function readDirectEvidence(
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
