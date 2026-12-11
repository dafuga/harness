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
