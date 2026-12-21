import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryRunOptions,
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';

export interface BuildDesignMatchHookInput {
	cfg: FactoryRunConfig;
	ctx: FactoryRunContext;
	options: FactoryRunOptions;
	step: FactoryRunStepSpec;
	rerunCodePart: (
		lockedRung?: FactoryAiLadderRung
	) => Promise<{ receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> }>;
}
