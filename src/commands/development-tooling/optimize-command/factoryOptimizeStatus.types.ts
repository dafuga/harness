// @harness-uid u_oukyjlhffq
import type { FactoryStepKind } from '../../../../packages/factory-runtime/src';
import type { FactoryStepOptimizeState } from '../../../../packages/factory-runtime/src/workflows/factory-optimizer/FactoryOptimization.types';

/** One step's row in `harness optimize factory`: what it runs on and its optimizer status. */
export interface FactoryOptimizeRow extends FactoryStepOptimizeState {
	kind: FactoryStepKind;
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

/** `harness optimize factory <Name>` options: status by default, one optimizer pass with `pass`. */
export interface FactoryOptimizeCliOptions {
	root: string;
	json?: boolean;
	pass?: boolean;
	/** The default and only pass mode in v1. */
	mock?: boolean;
	/** Refused in v1. */
	live?: boolean;
}
