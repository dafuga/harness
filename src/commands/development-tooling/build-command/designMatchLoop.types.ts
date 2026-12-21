// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from '../factory-command/factoryBuild.types';
import type {
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from '../factory-command/factoryRun.types';

export type DesignMatchOutcome = { receipt: FactoryRunStepReceipt; outputs: FactoryJsonRecord };

export type DesignMatchCall = {
	factoryName: string;
	bag: FactoryJsonRecord;
	receipts: FactoryRunStepReceipt[];
	step: FactoryRunStepSpec;
	runStep: (id: string) => Promise<DesignMatchOutcome>;
};
