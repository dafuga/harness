// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from '../factory-command/factoryBuild.types';
import type {
	FactoryRunStepReceipt,
	FactoryRunStepSpec
} from '../factory-command/factoryRun.types';

export type DesignDevice = 'desktop' | 'tablet' | 'phone';

export type RecheckOutcome = { receipt: FactoryRunStepReceipt; outputs: FactoryJsonRecord };

export type RedrawRecheckParams = {
	bag: FactoryJsonRecord;
	step: FactoryRunStepSpec;
	outputs: FactoryJsonRecord;
	receipts: FactoryRunStepReceipt[];
	runStep: (id: string) => Promise<RecheckOutcome>;
};

export type DesignRecheckCall = {
	factoryName: string;
	bag: FactoryJsonRecord;
	receipts: FactoryRunStepReceipt[];
	step: FactoryRunStepSpec;
	runStep: (id: string) => Promise<RecheckOutcome>;
};
