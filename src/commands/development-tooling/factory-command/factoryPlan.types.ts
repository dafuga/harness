// @harness-uid u_kw7hf3onif
import type { z } from 'zod';

export type FactoryPlanModelId = 'claude-haiku-5-5';
export type FactoryPlanEffortLevel = 'max';

export type FactoryUnitKind =
	| 'service'
	| 'endpoint'
	| 'job'
	| 'store'
	| 'adapter'
	| 'helper'
	| 'model';

export type FactoryReuseMark =
	| 'reuse-existing'
	| 'reuse-planned'
	| 'new-shared'
	| 'factory-specific';

export type FactoryJudgeLane =
	| 'call'
	| 'cli'
	| 'transition'
	| 'flow-replay'
	| 'failure'
	| 'ai-replay';

export interface FactoryPartContract {
	responsibility: string;
	inputs: string[];
	outputs: string[];
	errors: string[];
}

export interface FactoryJudgeRow {
	id: string;
	lane: FactoryJudgeLane;
	description: string;
	scenario: 'success' | 'refused-action' | 'model-failure' | 'failure' | 'transition';
	checkMode: 'contract' | 'tools-inputs-shape';
	expectedTools?: string[];
	expectedOutputFields?: string[];
	fixture?: string;
}

export interface FactoryPlannedPart {
	name: string;
	stepId: string;
	unitId: string;
	unitKind: FactoryUnitKind;
	reuseMark: FactoryReuseMark;
	contract: FactoryPartContract;
	dependsOn: string[];
	designRowsCovered: string[];
	judgeRows: FactoryJudgeRow[];
	proof: string;
}

export interface FactoryPlanCoverage {
	complete: boolean;
	requiredRows: string[];
	coveredRows: string[];
	uncoveredRows: string[];
}

export interface FactoryPlanRegistryEntry {
	unitId: string;
	unitKind: FactoryUnitKind;
	status: 'planned' | 'built';
	firstWriter: string;
	owners: string[];
	reuseMark: FactoryReuseMark;
	contract: FactoryPartContract;
}

export interface FactoryPlanRegistry {
	schemaVersion: 1;
	parts: Record<string, FactoryPlanRegistryEntry>;
}

export type FactoryPlanModelRole = 'split' | 'part-contract' | 'plan-review';

export interface FactoryPlanModelRequest {
	role: FactoryPlanModelRole;
	model: FactoryPlanModelId;
	effort: FactoryPlanEffortLevel;
	prompt: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
	defaultData: unknown;
}

export interface FactoryPlanModelResponse {
	model: string;
	costUsd: number;
	data: unknown;
}

export type FactoryPlanModelCaller = (
	request: FactoryPlanModelRequest
) => Promise<FactoryPlanModelResponse>;

export interface FactoryPlanReviewResult {
	question: string;
	approvalHash: string;
	mode: 'MOCK' | 'LIVE';
}

export interface FactoryPlanApprovalDiff {
	needsReapproval: boolean;
	previousApprovalHash: string;
	currentApprovalHash: string;
	judgeOnlyChanges: Array<{ unitId: string; name: string; reason: string }>;
}

export interface FactoryPlanOptions {
	root?: string;
	budgetUsd?: number;
	outDir?: string;
	mock?: boolean;
	env?: Record<string, string | undefined>;
	skipPngRender?: boolean;
	previousPlan?: FactoryPlanReceipt;
	modelCaller?: FactoryPlanModelCaller;
	reviewGate?: (payload: {
		factoryName: string;
		question: string;
		approvalHash: string;
		tableMarkdown: string;
		tablePngPath: string | null;
	}) => Promise<FactoryPlanReviewResult>;
}

export interface FactoryPlanCliOptions {
	budgetUsd?: string;
	out?: string;
	mock?: boolean;
	json?: boolean;
}

export interface FactoryPlanEmitContext {
	name: string;
	root: string;
	mock: boolean;
	designPath: string;
	costUsd: number;
	reviewNotes: string[];
}

export interface FactoryPlanReceipt {
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryPlanModelId;
	effort: FactoryPlanEffortLevel;
	designPath: string;
	costUsd: number;
	parts: FactoryPlannedPart[];
	coverage: FactoryPlanCoverage;
	approvalHash: string;
	judgeContentHash: string;
	approvalDiff: FactoryPlanApprovalDiff | null;
	tableMarkdown: string;
	planPath: string;
	tableHtmlPath: string;
	tablePngPath: string | null;
	review: FactoryPlanReviewResult;
	reviewNotes: string[];
}
