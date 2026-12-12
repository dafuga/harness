// @harness-uid u_5b5ebs2fng
import type { ScriptedFactoryAi } from './ScriptedFactoryAi';
import type {
	FactoryAiLadderRung,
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
	FactoryRungAttemptRecord,
	FactoryStepGuard,
	FactoryStepContext,
	FactoryStepImplementation,
	FactorySubFactoryCaller
} from './FactoryLineRunner.types';
import type { FactoryPermissionGuard } from './FactoryPermissionGuard';
import type { FactoryActionAudit, FactoryPermissionOptions } from './FactoryPermissionGuard.types';
import type { FactorySpendLedger } from './FactorySpendLedger';

/** Everything one run shares across its steps. */
export interface FactoryLineRun {
	scriptedAi?: ScriptedFactoryAi;
	runId: string;
	spec: FactorySpec;
	steps: Record<string, FactoryStepImplementation>;
	callFactory?: FactorySubFactoryCaller;
	guard: FactoryStepGuard;
	permissions?: FactoryPermissionOptions;
	actionAudit: FactoryActionAudit[];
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
	passedRung?: FactoryAiLadderRung;
	passedRungIndex?: number;
	rungHistory?: FactoryRungAttemptRecord[];
	error?: string;
}

/** The line as the runner walks it: each step's upstream steps and its parallel group. */
export interface FactoryLinePlan {
	steps: Map<string, FactoryStep>;
	upstream: Map<string, string[]>;
	groupOf: Map<string, FactoryParallelGroup>;
}

export type FactoryCallContext = Omit<FactoryStepContext, 'signal' | 'waitForEvent' | 'actions'>;

export interface FactoryAttemptResult {
	output: FactoryDataBag;
	costUsd: number;
	passedRung?: FactoryAiLadderRung;
	passedRungIndex?: number;
	rungHistory?: FactoryRungAttemptRecord[];
}

export interface FactoryReceiptTiming {
	inputsHash: string;
	startedAt: number;
}

export interface FactoryRungRunState {
	guard: FactoryPermissionGuard;
	attempt: number;
	tally: { costUsd: number; rungHistory: FactoryRungAttemptRecord[] };
	check: FactoryExitCheck;
	feedback?: string;
	rung?: FactoryAiLadderRung;
	rungIndex?: number;
}

export type FactorySingleRungResult =
	| { passed: true; output: FactoryDataBag; rungCostUsd: number }
	| { passed: false; feedback?: string; rungCostUsd: number; error: string };
