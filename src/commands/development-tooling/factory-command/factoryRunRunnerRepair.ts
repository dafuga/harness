import type { FactoryRunOptions, FactoryRunStepSpec } from './factoryRun.types';
import { isLimitStepFailure } from './factoryRunResume';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { isVisualRepairTriggerStep, runUiVisualRepairLoop } from './factoryRunUiRepairLoop';

export async function maybeRunVisualRepair(args: {
	cfg: FactoryRunConfig;
	ctx: FactoryRunContext;
	stepId: string;
	stepFailed: boolean;
	coordinatorFindings?: string;
	coordinatorReviewPending: boolean;
	runStepFn: (
		stepCfg: FactoryRunConfig,
		ctx: FactoryRunContext,
		step: FactoryRunStepSpec,
		options: FactoryRunOptions
	) => Promise<boolean>;
	options: FactoryRunOptions;
}): Promise<{ stoppedAt?: string; coordinatorReviewPending: boolean }> {
	const { cfg, ctx, stepId, stepFailed, coordinatorFindings, runStepFn, options } = args;
	let { coordinatorReviewPending } = args;
	const lastReceipt = ctx.receipts[ctx.receipts.length - 1];
	const needsCoordinatorRepair =
		!stepFailed &&
		coordinatorReviewPending &&
		cfg.spec.name === 'UIBuildFactory' &&
		!cfg.mock &&
		stepId === 'test-part-and-eye-review';
	if (!stepFailed && !needsCoordinatorRepair) {
		return { coordinatorReviewPending };
	}
	const canTrigger =
		cfg.spec.name === 'UIBuildFactory' &&
		!cfg.mock &&
		isVisualRepairTriggerStep(stepId) &&
		!isLimitStepFailure(lastReceipt);
	if (!canTrigger) {
		return { stoppedAt: stepFailed ? stepId : undefined, coordinatorReviewPending };
	}
	const baseError = stepFailed ? (lastReceipt?.error ?? `${stepId} failed`) : '';
	const initialError =
		coordinatorReviewPending && coordinatorFindings
			? baseError
				? `Coordinator review:\n${coordinatorFindings}\n\nFresh ${stepId} findings:\n${baseError}`
				: `Coordinator review:\n${coordinatorFindings}`
			: baseError;
	coordinatorReviewPending = false;
	const loopRes = await runUiVisualRepairLoop({
		triggerStep: stepId,
		initialError,
		...(coordinatorFindings ? { coordinatorFindings } : {}),
		bag: ctx.bag,
		runStep: async (targetId) => {
			const targetStep = cfg.spec.steps.find((s) => s.id === targetId);
			if (!targetStep) return { failed: true, error: `Unknown step ${targetId}` };
			const visualBrief = ctx.bag._uiVisualRepair as { preferFallbackModel?: boolean } | undefined;
			const canTakeoverHydrogen =
				targetId === 'code-part' &&
				visualBrief?.preferFallbackModel === true &&
				cfg.modelLadder?.[0]?.model === 'muse-ember-1.1' &&
				(cfg.maxModel === 'gemini-4-hydrogen' ||
					cfg.modelLadder.some((r) => r.model === 'gemini-4-hydrogen'));
			const stepCfg = canTakeoverHydrogen
				? {
						...cfg,
						modelLadder: [{ model: 'gemini-4-hydrogen' as const, effort: 'high' as const }],
						pinnedModel: false
					}
				: cfg;
			const repairFailed = await runStepFn(stepCfg, ctx, targetStep, options);
			const rec = ctx.receipts[ctx.receipts.length - 1];
			return { failed: repairFailed, error: rec?.error };
		}
	});
	if (loopRes.rounds.length) {
		ctx.tally.visualRepairRounds = [...(ctx.tally.visualRepairRounds ?? []), ...loopRes.rounds];
	}
	return { stoppedAt: loopRes.recovered ? undefined : stepId, coordinatorReviewPending };
}
