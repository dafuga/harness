import type {
	FactoryAiLadderRung,
	MockLadderScript
} from '../../../../packages/factory-runtime/src';
import type { FactoryModelScript } from './factoryBuild.types';
import type {
	FactoryCallFactoryCaller,
	FactoryOutsideAdapter,
	FactoryRunStepSpec,
	FactoryRunTally
} from './factoryRun.types';

/** What a step's deps need from the run. */
export interface FactoryStepDepsContext {
	step: FactoryRunStepSpec;
	mock: boolean;
	tally: FactoryRunTally;
	/** The step's own scripted `$model` and `$actions` from samples.json or the fixture. */
	model?: FactoryModelScript;
	/** Optional per-rung mock ladder script for AI steps in mock mode. */
	ladder?: MockLadderScript;
	/** Active ladder rung for the current AI step call. */
	rung?: FactoryAiLadderRung;
	rungIndex?: number;
	/** Allowed model ladder override/cap from --model, --max-model, or HARNESS_FACTORY_MAX_MODEL. */
	modelLadder?: FactoryAiLadderRung[];
	/** True when --model pinned a single rung explicitly. */
	pinnedModel?: boolean;
	actions: Record<string, FactoryModelScript>;
	paidModel: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	paidModelForRung?: (
		rung?: FactoryAiLadderRung
	) => (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	outsideAdapter: FactoryOutsideAdapter;
	testActions?: ReadonlySet<string>;
	callFactory?: FactoryCallFactoryCaller;
}

export interface FactoryRunCliOptions {
	prepareUiBranch?: boolean;
	flow?: string;
	steps?: string;
	plan?: string;
	mock?: boolean;
	budgetUsd?: string;
	goal?: string;
	spec?: string;
	from?: string;
	trackerItem?: string;
	input?: string[];
	inputs?: string;
	fixture?: string;
	model?: string;
	maxModel?: string;
	out: string;
	json?: boolean;
}
