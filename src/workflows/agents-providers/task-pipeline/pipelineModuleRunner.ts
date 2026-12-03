// @harness-uid u_hm2lqftabh
import { MAX_MODULE_ATTEMPTS, rungForAttempt, shouldRunTriage } from './escalationPolicy';
import type { PipelineStore } from './pipelineStore';
import type {
	PipelineAdapters,
	PipelineModuleContract,
	PipelineRunSummary
} from './taskPipeline.types';
import type { EngineContext } from './pipelineModuleRunner.types';
export type { EngineContext } from './pipelineModuleRunner.types';

export async function runSingleModule(
	ctx: EngineContext,
	mod: PipelineModuleContract,
	host: string,
	signal: AbortSignal
): Promise<void> {
	const current = ctx.store.listModules(ctx.runId).find((m) => m.moduleId === mod.id)!;
	const attemptNumber = current.attempts + 1;
	const rung = rungForAttempt(attemptNumber);
	ctx.store.updateModule(ctx.runId, mod.id, {
		status: 'running',
		currentHost: host,
		currentModel: rung.model
	});
	const exec = await ctx.adapters.runModule(
		{
			runId: ctx.runId,
			feature: ctx.plan.feature,
			trackerItem: ctx.trackerItem,
			baseBranch: ctx.baseBranch,
			module: mod,
			attemptNumber,
			rung,
			host,
			previousFailure: ctx.failureHistory.get(mod.id)?.at(-1),
			triageHint: ctx.triageHints.get(mod.id)
		},
		signal
	);
	if (!exec.ok) {
		const meta = {
			attemptNumber,
			host,
			model: rung.model,
			exec,
			errorTail: exec.error ?? exec.summary
		};
		await recordModuleFailure(ctx, mod, meta, signal);
		return;
	}
	ctx.store.updateModule(ctx.runId, mod.id, { status: 'verifying' });
	const verify = await ctx.adapters.verifyModule(mod, exec, signal);
	if (!verify.passed) {
		const meta = {
			attemptNumber,
			host,
			model: rung.model,
			exec,
			errorTail: verify.outputTail
		};
		await recordModuleFailure(ctx, mod, meta, signal);
		return;
	}
	await completeModuleLanding(ctx, mod, { attemptNumber, host, model: rung.model, exec });
}

async function completeModuleLanding(
	ctx: EngineContext,
	mod: PipelineModuleContract,
	meta: {
		attemptNumber: number;
		host: string;
		model: string;
		exec: Awaited<ReturnType<PipelineAdapters['runModule']>>;
	}
): Promise<void> {
	const { landedCommit } = await ctx.adapters.landModule(mod, meta.exec, ctx.baseBranch);
	ctx.store.recordAttempt({
		runId: ctx.runId,
		moduleId: mod.id,
		attemptNumber: meta.attemptNumber,
		host: meta.host,
		model: meta.model,
		status: 'passed',
		commitSha: landedCommit,
		errorTail: null,
		inputTokens: meta.exec.inputTokens ?? 0,
		outputTokens: meta.exec.outputTokens ?? 0,
		durationMs: meta.exec.durationMs ?? 0
	});
	ctx.store.updateModule(ctx.runId, mod.id, {
		status: 'landed',
		attempts: meta.attemptNumber,
		landedCommit,
		lastError: null
	});
	const actionKey = `land:${mod.id}:${landedCommit}`;
	if (ctx.store.recordEvent(ctx.runId, actionKey, 'module-landed', { mod: mod.id, landedCommit })) {
		await ctx.adapters.recordTrackerProgress(
			ctx.trackerItem,
			`Pipeline ${ctx.runId}: landed ${mod.id} (${meta.model} on ${meta.host}, commit ${landedCommit})`
		);
	}
}

async function recordModuleFailure(
	ctx: EngineContext,
	mod: PipelineModuleContract,
	meta: {
		attemptNumber: number;
		host: string;
		model: string;
		errorTail: string;
		exec: { inputTokens?: number; outputTokens?: number; durationMs?: number };
	},
	signal: AbortSignal
): Promise<void> {
	const { errorTail } = meta;
	const history = ctx.failureHistory.get(mod.id) ?? [];
	history.push(errorTail);
	ctx.failureHistory.set(mod.id, history);
	ctx.store.recordAttempt({
		runId: ctx.runId,
		moduleId: mod.id,
		attemptNumber: meta.attemptNumber,
		host: meta.host,
		model: meta.model,
		status: 'failed',
		commitSha: null,
		errorTail,
		inputTokens: meta.exec.inputTokens ?? 0,
		outputTokens: meta.exec.outputTokens ?? 0,
		durationMs: meta.exec.durationMs ?? 0
	});
	if (shouldRunTriage(meta.attemptNumber)) {
		const triage = await ctx.adapters.triageModule(mod, history, signal);
		ctx.triageCalls += 1;
		ctx.oneShotInputTokens += triage.inputTokens ?? 0;
		ctx.oneShotOutputTokens += triage.outputTokens ?? 0;
		ctx.triageHints.set(mod.id, triage.hint);
		ctx.store.recordEvent(ctx.runId, `triage:${mod.id}`, 'one-shot-triage', triage);
	}
	const exhausted = meta.attemptNumber >= MAX_MODULE_ATTEMPTS;
	ctx.store.updateModule(ctx.runId, mod.id, {
		status: exhausted ? 'failed' : 'pending',
		attempts: meta.attemptNumber,
		lastError: errorTail
	});
}

export async function finishSucceeded(ctx: EngineContext, signal: AbortSignal): Promise<void> {
	let reviewNote: string | null = 'skipped';
	if (!ctx.skipIntegrationReview) {
		const landed = ctx.store
			.listModules(ctx.runId)
			.map((m) => ({ moduleId: m.moduleId, commit: m.landedCommit ?? '' }));
		const review = await ctx.adapters.reviewIntegration(ctx.plan, landed, signal);
		ctx.integrationCalls += 1;
		ctx.oneShotInputTokens += review.inputTokens ?? 0;
		ctx.oneShotOutputTokens += review.outputTokens ?? 0;
		reviewNote = `${review.approved ? 'APPROVED' : 'REJECTED'} (${review.model}): ${review.summary}`;
		ctx.store.recordEvent(ctx.runId, 'integration-review', 'one-shot-review', review);
		if (!review.approved) {
			ctx.store.updateRun(ctx.runId, 'failed', { integrationReview: reviewNote });
			return;
		}
	}
	ctx.store.updateRun(ctx.runId, 'succeeded', { integrationReview: reviewNote });
	await ctx.adapters.recordTrackerProgress(
		ctx.trackerItem,
		`Pipeline ${ctx.runId} SUCCEEDED (${ctx.plan.modules.length}/${ctx.plan.modules.length} modules landed, 0 coordinator calls). Review: ${reviewNote}`
	);
}

export function buildPipelineSummary(
	store: PipelineStore,
	runId: string,
	oneShots: { triage: number; integration: number; inTok: number; outTok: number }
): PipelineRunSummary {
	const run = store.getRun(runId)!;
	const modules = store.listModules(runId);
	const attempts = store.listAttempts(runId);
	const totalInputTokens =
		attempts.reduce((sum, item) => sum + item.inputTokens, 0) + oneShots.inTok;
	const totalOutputTokens =
		attempts.reduce((sum, item) => sum + item.outputTokens, 0) + oneShots.outTok;
	return {
		run,
		modules,
		attempts,
		coordinatorModelCalls: 0,
		oneShotCalls: { triage: oneShots.triage, integrationReview: oneShots.integration },
		totalInputTokens,
		totalOutputTokens
	};
}
