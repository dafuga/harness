// @harness-uid u_kw7hf3onif
import { dedupeCalls } from './buildBenchmark';
import type { BuildCallTiming } from './buildBenchmark.types';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { FactoryRunContext } from './factoryRunRunner.types';
import { uiBuildWaveCommit } from './factoryRunUiBuildPush';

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

function resolveLandedCommit(ctx: FactoryRunContext): string | null {
	const wave = uiBuildWaveCommit(ctx);
	if (wave) return wave;
	const landed = ctx.bag['landed-parts'] as Record<string, unknown> | undefined;
	if (typeof landed?.waveCommit === 'string') return landed.waveCommit;
	return typeof landed?.commit === 'string' ? landed.commit : null;
}

function buildBoundBenchmarkRequest(
	ctx: FactoryRunContext,
	request: FactoryJsonRecord
): FactoryJsonRecord {
	const { bag } = ctx;
	const extra = Array.isArray(request.calls) ? (request.calls as BuildCallTiming[]) : [];
	const wave = uiBuildWaveCommit(ctx);
	return {
		...request,
		pageId: bag.name ?? request.pageId,
		kind: bag.kind ?? request.kind,
		target: bag.target ?? request.target,
		commit: resolveLandedCommit(ctx),
		...(wave ? { buildCommit: wave } : {}),
		planCommit: bag.planCommit,
		approvedPlan: bag.approvedPlan,
		planPath: bag.planPath,
		manifest: bag.manifest,
		manifestPath: bag.manifestPath,
		'initial-receipt': bag['initial-receipt'] ?? request['initial-receipt'],
		'landed-parts': bag['landed-parts'] ?? request['landed-parts'],
		'prepared-targets': bag['prepared-targets'],
		'ui-part-code': bag['ui-part-code'] ?? request['ui-part-code'],
		'benchmark-budgets': bag['benchmark-budgets'],
		'benchmark-history': bag['benchmark-history'],
		calls: dedupeCalls([...(stepTimings.get(ctx) ?? []), ...extra])
	};
}

/** Bind trusted generated build revision, manifest, and deduped step timings (never `planCommit`). */
export function bindBenchmarkStep(
	ctx: FactoryRunContext,
	outsideAdapter: FactoryOutsideAdapter
): FactoryOutsideAdapter {
	return (family, action, request) =>
		family === 'benchmark' && action === 'run'
			? outsideAdapter(family, action, buildBoundBenchmarkRequest(ctx, request))
			: outsideAdapter(family, action, request);
}
