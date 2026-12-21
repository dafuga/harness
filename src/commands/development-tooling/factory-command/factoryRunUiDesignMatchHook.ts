// @harness-uid u_kw7hf3onif
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryRunOptions,
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { runBuildDesignMatchLoop } from './factoryRunUiDesignMatchLoop';

export interface BuildDesignMatchHookInput {
	cfg: FactoryRunConfig;
	ctx: FactoryRunContext;
	options: FactoryRunOptions;
	step: FactoryRunStepSpec;
	rerunCodePart: (
		lockedRung?: FactoryAiLadderRung
	) => Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }>;
}

function resolveDefaultRung(input: BuildDesignMatchHookInput) {
	const rung = input.cfg.modelLadder?.[0];
	return {
		defaultModel: rung?.model ?? input.step.ai?.model ?? 'gpt-6-luna',
		defaultEffort: rung?.effort ?? input.step.ai?.effort
	};
}

/** Runner hook: runs the design-match loop right after `UIBuildFactory/code-part` succeeds. */
export async function maybeRunBuildDesignMatch(input: BuildDesignMatchHookInput): Promise<void> {
	if (input.cfg.spec.name !== 'UIBuildFactory' || input.step.id !== 'code-part') return;
	const last = input.ctx.receipts[input.ctx.receipts.length - 1];
	if (last?.status !== 'passed') return;
	const reports = await runBuildDesignMatchLoop({
		root: input.options.uiProjectRoot ?? input.cfg.root,
		outDir: input.cfg.outDir,
		mock: input.cfg.mock,
		bag: input.ctx.bag,
		initialReceipt: last,
		...resolveDefaultRung(input),
		rerunCodePart: input.rerunCodePart,
		renderer: input.options.designMatchRenderer,
		trackerWriter: input.options.designMatchTrackerWriter
	});
	if (reports?.length) input.ctx.tally.designMatch = reports;
}
