import type { FactoryModelScript, FactoryStepFn } from './factoryBuild.types';

export interface FactoryLoadedStep {
	fn: FactoryStepFn;
	model?: FactoryModelScript;
	actions: Record<string, FactoryModelScript>;
}
