// @harness-uid u_kw7hf3onif
import type { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type {
	FactoryRunModelCaller,
	FactoryRunModelRequest,
	FactoryRunSpec,
	FactoryRunTally
} from './factoryRun.types';

export interface FactoryPaidModelContext {
	spec: FactoryRunSpec;
	ledger: FactorySpendLedger;
	caller: FactoryRunModelCaller;
	tally: FactoryRunTally;
	testBudgetUsd?: number;
}

/** Only the transient CLI request carries the original base64 data, in prompt reference order. */
export interface FactorySubscriptionRequest extends FactoryRunModelRequest {
	images?: readonly string[];
}
