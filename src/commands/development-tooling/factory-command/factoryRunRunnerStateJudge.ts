import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type {
	FactoryRunOptions,
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from './factoryRun.types';
import { GEMINI_FALLBACK_MODEL, isRateLimitError } from './factoryRunFallback';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { runPostTestFactoryStateJudge } from './factoryRunUiStateJudge';
import type { StateJudgeModelCaller } from './factoryRunUiStateJudge.types';

function shouldFallbackToHydrogen(err: unknown): string | undefined {
	if (isRateLimitError(err)) return 'Ember rate-limited';
	const msg = err instanceof Error ? err.message : String(err);
	const code = err && typeof err === 'object' ? String((err as { code?: unknown }).code ?? '') : '';
	if (code === 'PROVIDER_DOWN' || /\b(?:502|503|504|overloaded|unavailable)\b/i.test(msg)) {
		return `Ember provider error (${code || '503'})`;
	}
	return undefined;
}

function buildStateJudgeModelCaller(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions
): StateJudgeModelCaller {
	if (options.stateJudgeCaller) return options.stateJudgeCaller;
	const fallbackAllowed = !cfg.disabledProviders?.has('gemini');
	return async (request) => {
		try {
			const res = await ctx.paid.caller(request);
			ctx.tally.paidCalls += 1;
			ctx.tally.costUsd += res.costUsd ?? 0;
			return res;
		} catch (err) {
			const reason = fallbackAllowed ? shouldFallbackToHydrogen(err) : undefined;
			if (!reason) throw err;
			const res = await ctx.paid.caller({ ...request, model: GEMINI_FALLBACK_MODEL });
			ctx.tally.paidCalls += 1;
			ctx.tally.costUsd += res.costUsd ?? 0;
			return { ...res, fallbackReason: reason };
		}
	};
}

/** Archive rejected proof-artifacts/ so the next repair attempt can publish a fresh index; passed proofs stay immutable. */
export function archiveRejectedProofArtifacts(outDir: string): string | undefined {
	const proofDir = join(outDir, 'proof-artifacts');
	if (!existsSync(proofDir)) return undefined;
	for (let n = 1; n <= 99; n += 1) {
		const dest = join(outDir, `proof-artifacts-rejected-${n}`);
		if (!existsSync(dest)) {
			renameSync(proofDir, dest);
			return dest;
		}
	}
	return undefined;
}

/**
 * After run-test-factory captures all non-populated states, run sequential multimodal
 * eye-review batches (<= 4 states per call, sha256-deduplicated). Fails closed on any
 * missing state coverage, missing vision proof, or visual fault, feeding directly into
 * the existing visual repair loop.
 */
export async function maybeRunPostTestFactoryStateJudge(args: {
	cfg: FactoryRunConfig;
	ctx: FactoryRunContext;
	step: FactoryRunStepSpec;
	options: FactoryRunOptions;
	result: { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> };
}): Promise<void> {
	const { cfg, ctx, step, options, result } = args;
	if (cfg.spec.name !== 'UIBuildFactory' || step.id !== 'run-test-factory' || cfg.mock) return;
	if (result.receipt.status !== 'passed') return;
	const approvedPlan = ctx.bag.approvedPlan as Parameters<typeof runPostTestFactoryStateJudge>[0]['approvedPlan'];
	const primaryModel = cfg.modelLadder?.[0]?.model ?? 'muse-ember-1.1';
	const coordinatorFindings =
		typeof ctx.bag._coordinatorFindings === 'string' && ctx.bag._coordinatorFindings.trim()
			? ctx.bag._coordinatorFindings.trim()
			: undefined;
	if (coordinatorFindings && ctx.tally.findingsFile) {
		const list = (ctx.tally.findingsInPrompts ??= []);
		if (!list.includes('run-test-factory')) list.push('run-test-factory');
	}
	const judgeRes = await runPostTestFactoryStateJudge({
		outDir: cfg.outDir,
		approvedPlan,
		priorReceipts: ctx.receipts,
		callModel: buildStateJudgeModelCaller(cfg, ctx, options),
		modelName: primaryModel,
		...(coordinatorFindings ? { coordinatorFindings } : {})
	});
	if (!judgeRes.passed) archiveRejectedProofArtifacts(cfg.outDir);
	result.receipt = {
		...result.receipt,
		costUsd: result.receipt.costUsd + judgeRes.totalCostUsd,
		...(judgeRes.proofs.length ? { judgeImageProofs: judgeRes.proofs } : {}),
		...(judgeRes.planWarnings.length ? { judgePlanWarnings: judgeRes.planWarnings } : {}),
		...(judgeRes.passed
			? {}
			: { status: 'failed', error: judgeRes.error, errorCode: 'PART_REVIEW_FAILED' })
	};
}
