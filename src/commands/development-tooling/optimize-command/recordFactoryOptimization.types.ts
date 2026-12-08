// @harness-uid u_r7ckjrfetw
import type {
	FactoryOptimizationVerdict,
	FactorySpec,
	FactoryStepMetrics,
	FactoryStepPick
} from '../../../../packages/factory-runtime/src';
import type { FactoryPrRunner } from '../../../services/development-tooling/factory-pr-service/openFactoryPr.types';

/** What one pass records: the picked change, its before/after metrics and the verdict. */
export interface RecordFactoryOptimizationInput {
	root: string;
	spec: FactorySpec;
	pick: FactoryStepPick;
	before: FactoryStepMetrics;
	after: FactoryStepMetrics;
	verdict: FactoryOptimizationVerdict;
	prRunner?: FactoryPrRunner;
}
