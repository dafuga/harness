// @harness-uid u_bktgueskya
import type {
	FactoryModelRung,
	FactoryOptimizationEntry,
	FactoryOptimizationVerdict,
	FactoryStepMetrics,
	FactoryStepPick
} from '../../../../packages/factory-runtime/src';
import type {
	FactoryPrResult,
	FactoryPrRunner
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr.types';

/** One trial model call: the step's own rows run once on the cheaper setting. */
export interface FactoryTrialRequest extends FactoryModelRung {
	factory: string;
	stepId: string;
	trial: number;
}

/** What one trial model call cost and took; `paid` is false for the mock model. */
export interface FactoryTrialReply {
	model: string;
	costUsd: number;
	durationMs: number;
	paid: boolean;
}

/** The trial model path; v1 has only the mock one, whose figures come from a fixture. */
export type FactoryTrialModelCaller = (request: FactoryTrialRequest) => Promise<FactoryTrialReply>;

/** One trial: whether every test row passed, and its cost and time. */
export interface FactoryTrialResult {
	trial: number;
	passed: boolean;
	failedRows: string[];
	costUsd: number;
	durationMs: number;
	paid: boolean;
}

/** Cost and time of a trial as a share of the step's recorded average, per ladder rung. */
export interface FactoryMockTrialFigure {
	costRatio: number;
	timeRatio: number;
}

/** Options of `harness optimize factory <Name> --pass`. */
export interface FactoryOptimizePassOptions {
	root: string;
	/** Mock is the default and the only mode in v1. */
	mock?: boolean;
	/** Refused in v1: trials run only on the mock model. */
	live?: boolean;
	trialCaller?: FactoryTrialModelCaller;
	prRunner?: FactoryPrRunner;
}

/** What one pass did: the step it tried, its trials, the verdict and what it recorded. */
export interface FactoryOptimizePassReport {
	factory: string;
	mode: 'mock';
	message: string;
	pick?: FactoryStepPick;
	trials: FactoryTrialResult[];
	paidCalls: number;
	before?: FactoryStepMetrics;
	after?: FactoryStepMetrics;
	verdict?: FactoryOptimizationVerdict;
	entry?: FactoryOptimizationEntry;
	lesson?: string;
	pr?: FactoryPrResult;
}
