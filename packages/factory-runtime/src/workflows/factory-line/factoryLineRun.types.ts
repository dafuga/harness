// @harness-uid u_5b5ebs2fng
import type {
	FactoryParallelGroup,
	FactorySpec,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryEventBus } from './FactoryEventBus';
import type {
	FactoryBranchView,
	FactoryClock,
	FactoryDataBag,
	FactoryExitCheck,
	FactoryReceiptStore,
	FactoryStepGuard,
	FactoryStepContext,
	FactoryStepImplementation
} from './FactoryLineRunner.types';
import type { FactorySpendLedger } from './FactorySpendLedger';

/** Everything one run shares across its steps. */
export interface FactoryLineRun {
	runId: string;
	spec: FactorySpec;
	steps: Record<string, FactoryStepImplementation>;
	guard: FactoryStepGuard;
	clock: FactoryClock;
	checks: Record<string, FactoryExitCheck>;
	stepTimeoutMs: Record<string, number>;
	receipts: FactoryReceiptStore;
	ledger: FactorySpendLedger;
	events: FactoryEventBus;
	controller: AbortController;
	failure?: string;
}

/** One branch of a step: the step itself, or one item of a run-time fan-out. */
export interface FactoryBranchTask {
	key: string;
	index?: number;
	item?: unknown;
	inputs: FactoryDataBag;
	branches: FactoryBranchView[];
}

export interface FactoryAttemptsOutcome {
	status: 'passed' | 'failed' | 'cancelled';
	output: FactoryDataBag;
	costUsd: number;
	attempts: number;
	error?: string;
}

/** The line as the runner walks it: each step's upstream steps and its parallel group. */
export interface FactoryLinePlan {
	steps: Map<string, FactoryStep>;
	upstream: Map<string, string[]>;
	groupOf: Map<string, FactoryParallelGroup>;
}

export type FactoryCallContext = Omit<FactoryStepContext, 'signal' | 'waitForEvent'>;

export interface FactoryAttemptResult {
	output: FactoryDataBag;
	costUsd: number;
}

export interface FactoryReceiptTiming {
	inputsHash: string;
	startedAt: number;
}
