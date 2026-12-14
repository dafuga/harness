// @harness-uid u_kw7hf3onif
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryOutsideAdapter,
	FactoryRunModelHistoryEntry,
	FactoryRunSpec,
	FactoryRunStepReceipt,
	FactoryRunTally
} from './factoryRun.types';
import type { FactoryPaidModelContext } from './factoryRunModel.types';

export interface FactoryRunConfig {
	root: string;
	mock: boolean;
	spec: FactoryRunSpec;
	stepsDir: string;
	outDir: string;
	model?: string;
	modelReason?: string;
	modelHistory?: FactoryRunModelHistoryEntry[];
	modelLadder?: FactoryAiLadderRung[];
	pinnedModel?: boolean;
	maxModel?: string;
	disabledProviders?: ReadonlySet<string>;
	env?: Record<string, string | undefined>;
}

/** The run's shared state: the data bag every step reads, receipts so far and the paid/host paths. */
export interface FactoryRunContext {
	tally: FactoryRunTally;
	paid: FactoryPaidModelContext;
	outsideAdapter: FactoryOutsideAdapter;
	bag: Record<string, unknown>;
	receipts: FactoryRunStepReceipt[];
	sleep: (ms: number) => Promise<void>;
}

export interface FactoryRunReceiptParts {
	name: string;
	flow: string;
	stoppedAt?: string;
	receipts: FactoryRunStepReceipt[];
	tally: FactoryRunTally;
}
