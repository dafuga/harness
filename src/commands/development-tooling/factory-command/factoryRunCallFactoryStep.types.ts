import type { FactoryCallFactoryCaller, FactoryRunOptions } from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';

/** Evidence one step owns while its child factories run; context shares the same object. */
export interface StepCallState {
	called: boolean;
	child?: Record<string, unknown>;
	verified?: Record<string, unknown>;
	moduleChild?: Record<string, unknown>;
	moduleInputs?: Record<string, unknown>;
	moduleVerified?: Record<string, unknown>;
}

/** Runner-owned step wiring shared by the step's callFactory and outside adapters. */
export interface StepCallDeps {
	cfg: FactoryRunConfig;
	ctx: FactoryRunContext;
	options: FactoryRunOptions;
	ui: boolean;
	state: StepCallState;
	caller: FactoryCallFactoryCaller;
	callFactory: FactoryCallFactoryCaller;
}
