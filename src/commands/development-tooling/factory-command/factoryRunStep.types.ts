// @harness-uid u_kw7hf3onif
import type { FactoryStepDepsContext } from './factoryRun.types';
import type { FactoryLoadedStep } from './factoryRunLoad.types';

export interface FactoryStepRun {
	loaded: FactoryLoadedStep;
	deps: Omit<FactoryStepDepsContext, 'model' | 'actions'>;
	input: Record<string, unknown>;
	sleep: (ms: number) => Promise<void>;
}
