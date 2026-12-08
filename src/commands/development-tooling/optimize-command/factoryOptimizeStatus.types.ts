// @harness-uid u_oukyjlhffq
import type { FactoryStepOptimizeState } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryOptimization.types';

/** One step's row in `harness optimize factory`: what it runs on and its optimizer status. */
export interface FactoryOptimizeRow extends FactoryStepOptimizeState {
	kind: 'code' | 'ai';
	model?: string;
	effort?: string;
}

/** The whole `harness optimize factory <Name>` report. */
export interface FactoryOptimizeReport {
	factory: string;
	runs: number;
	tried: number;
	needsOptimization: number;
	rows: FactoryOptimizeRow[];
}
