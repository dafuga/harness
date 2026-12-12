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
	/** Host-only replacement facts for UIBuildFactory code-part. */
	uiCodeFacts?: (facts: Record<string, unknown>) => Record<string, unknown>;
	/** Host-bound tester images and design for UI eye review only. */
	uiEyeFacts?: (facts: Record<string, unknown>) => Record<string, unknown>;
}

/** Only the transient CLI request carries the original base64 data, in prompt reference order. */
export interface FactorySubscriptionRequest extends FactoryRunModelRequest {
	images?: readonly string[];
}
