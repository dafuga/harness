// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { FactoryJudgeLane, FactoryPlanReceipt, FactoryPlannedPart } from './factoryPlan.types';

export type FactoryBuildModelId = 'claude-haiku-5-5';
export type FactoryBuildEffortLevel = 'max';
export type FactoryBuildModelRole = 'code' | 'retry' | 'contradiction-review';

export interface FactoryAiReplayTranscript {
	scenario: 'success' | 'refused-action' | 'model-failure';
	toolsCalled: string[];
	toolInputs: Record<string, Record<string, unknown>>;
	output: Record<string, unknown>;
	wording?: string;
}

export interface FactoryJudgeRowVerdict {
	rowId: string;
	lane: FactoryJudgeLane;
	passed: boolean;
	reason: string;
}

export interface FactoryWorkloadEvidence {
	durationMs: number;
	memoryBytes: number;
	gated: false;
}

export interface FactoryFailureSort {
	spentStep: 'Spent 2' | 'Spent 3' | 'Spent 4' | 'Spent 5' | 'Spent 6' | 'Spent 7' | 'Spent 8';
	bucket: string;
	skippedPictureSteps: true;
	handFixed: false;
}

export interface FactoryToolFixItem {
	target: 'plan-writer';
	unitId: string;
	rowId: string;
	reason: string;
	model: FactoryBuildModelId;
	effort: FactoryBuildEffortLevel;
	openedAt: string;
}

export interface FactoryBuiltStepResult {
	wave: number;
	name: string;
	stepId: string;
	unitId: string;
	status: 'passed' | 'failed';
	attempts: number;
	lanes: FactoryJudgeLane[];
	verdicts: FactoryJudgeRowVerdict[];
	failedLane?: FactoryJudgeLane;
	workload: FactoryWorkloadEvidence;
	modulePath: string;
	judgeRowsPath: string;
	publishedToRegistry: boolean;
	failureSort?: FactoryFailureSort;
	toolFixItem?: FactoryToolFixItem;
}

export interface FactoryBuildModelRequest {
	role: FactoryBuildModelRole;
	unitId: string;
	model: FactoryBuildModelId;
	effort: FactoryBuildEffortLevel;
	prompt: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
}

export interface FactoryBuildModelResponse {
	model: string;
	costUsd: number;
	data: unknown;
}

export type FactoryBuildModelCaller = (
	request: FactoryBuildModelRequest
) => Promise<FactoryBuildModelResponse>;

export interface FactoryInjectedFailure {
	stepId: string;
	lane: FactoryJudgeLane;
	reason: string;
}

export interface FactoryBuildOptions {
	root?: string;
	budgetUsd?: number;
	outDir?: string;
	mock?: boolean;
	env?: Record<string, string | undefined>;
	plan?: FactoryPlanReceipt;
	injectFailure?: FactoryInjectedFailure;
	modelCaller?: FactoryBuildModelCaller;
}

export interface FactoryBuildCliOptions {
	budgetUsd?: string;
	out?: string;
	mock?: boolean;
	json?: boolean;
}

export interface FactoryBuildReceipt {
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryBuildModelId;
	effort: FactoryBuildEffortLevel;
	status: 'complete' | 'failed';
	costUsd: number;
	paidCalls: number;
	judgeHash: string;
	waves: string[][];
	steps: FactoryBuiltStepResult[];
	receiptPath: string;
	factoriesBuilt: number;
}

export interface FactoryBuildStatusStore {
	schemaVersion: 1;
	factoriesBuilt: string[];
}

export interface FactoryStepBuildContext {
	root: string;
	outDir: string;
	factoryName: string;
	mock: boolean;
	budgetUsd: number;
	specJson: string;
	injectFailure?: FactoryInjectedFailure;
	caller?: FactoryBuildModelCaller;
	part: FactoryPlannedPart;
	wave: number;
}
