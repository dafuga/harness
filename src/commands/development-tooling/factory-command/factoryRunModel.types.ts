// @harness-uid u_kw7hf3onif
import type { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type { FactoryRunModelCaller, FactoryRunSpec, FactoryRunTally } from './factoryRun.types';

export interface FactoryPaidModelContext {
	spec: FactoryRunSpec;
	ledger: FactorySpendLedger;
	caller: FactoryRunModelCaller;
	tally: FactoryRunTally;
	testBudgetUsd?: number;
}

/** Input includes cache hits. A missing counter is never reported as zero. */
export interface FactoryTokens {
	inputTokens: number | null;
	cachedInputTokens: number | null;
	outputTokens: number | null;
}
export interface FactoryTokenCall extends FactoryTokens {
	factory: string;
	stepId: string;
	model: string;
}
export interface FactoryTokenReport {
	calls: FactoryTokenCall[];
	missingCalls: number;
	totals: FactoryTokens & { totalTokens: number | null };
}
