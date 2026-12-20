import type { FactoryRunModelCaller } from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import type { GateMode } from './checkTestFactory.types';

export interface TestTarget {
	root: string;
	outDir: string;
	name: string;
	path: string;
	mock: boolean;
	budgetUsd: number;
	model: string;
	modelCaller: FactoryRunModelCaller;
}

export type GateCase = Pick<TestTarget, 'root' | 'outDir' | 'budgetUsd'> & {
	factory: string;
	mode: GateMode;
	maxModel: string;
};
