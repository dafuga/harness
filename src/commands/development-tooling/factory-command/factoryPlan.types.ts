// @harness-uid u_kw7hf3onif
import type { FactoryRunStepReceipt as HostReceipt } from '../../../../packages/factory-runtime/src';
import type { z } from 'zod';
import type {
	FactoryAiEffort,
	FactoryAiLadderRung
} from '../../../../packages/factory-runtime/src';
import type { AskNotifier } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import type { FactoryPlanApprover, FactoryPlanReceipt } from './factoryPlanReceipt.types';

export type {
	Design,
	FactoryPlanCliOptions,
	FactoryPlanEmitContext,
	FactoryPlanReceipt,
	FactoryPlanApprover,
	FactoryPlanRunResult,
	Written
} from './factoryPlanReceipt.types';

export type FactoryPlanModelId = string;
export type FactoryPlanEffortLevel = FactoryAiEffort;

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
	/** Synthetic replies keyed by outside action for rows that should finish. */
	actionReplies?: Record<string, Record<string, unknown>>;
	id: string;
	lane: FactoryJudgeLane;
	description: string;
	scenario: 'success' | 'refused-action' | 'model-failure' | 'failure' | 'transition';
	checkMode: 'contract' | 'tools-inputs-shape';
	/** Part inputs the row feeds in; only the part's own inputs are allowed. */
	inputs?: string[];
	expectedTools?: string[];
	expectedOutputFields?: string[];
	fixture?: string;
	/** The exact input the row runs with, in place of the builder's sample. */
	input?: Record<string, unknown>;
	/** The exact outputs or error code the run must give. */
	expect?: ({ output: Record<string, unknown> } | { error: string }) & {
		requests?: FactoryRequest[];
	};
	/** Never shown to the builder. */
	heldOut?: boolean;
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

export type FactoryPlanModelRole = 'part-contract';

export interface FactoryPlanModelRequest {
	role: FactoryPlanModelRole;
	/** Part the call writes the contract and test rows for. */
	unitId: string;
	model: FactoryPlanModelId;
	effort: FactoryPlanEffortLevel;
	prompt: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
}

/** What one part-contract call returns; rows may use only the part's inputs and outputs. */
export type FactoryPartContractReply = {
	inputs: string[];
	outputs: string[];
	errors: string[];
	testRows: Array<FactoryJudgeRow & { inputs: string[] }>;
};

export interface FactoryPlanModelCall {
	role: FactoryPlanModelRole;
	unitId: string;
	model: FactoryPlanModelId;
	effort: FactoryPlanEffortLevel;
	costUsd: number;
	/** False only for the --mock fake model. */
	paid: boolean;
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
	onReceipt?: (receipt: HostReceipt) => void;
	root?: string;
	budgetUsd?: number;
	outDir?: string;
	mock?: boolean;
	env?: Record<string, string | undefined>;
	skipPngRender?: boolean;
	previousPlan?: FactoryPlanReceipt;
	modelCaller?: FactoryPlanModelCaller;
	/** Ordered model ladder; defaults to factoryAiModelLadder (Ember -> Haiku max -> Sonnet med). */
	modelLadder?: FactoryAiLadderRung[];
	/** Cap the ladder at this model (e.g. `muse-ember-1.1` to prohibit Claude fallback). */
	maxModel?: string;
	/** Pin a single model rung (`model` or `model:effort`). */
	model?: string;
	/** Tracker item that receives the review question. */
	item?: string;
	notifier?: AskNotifier;
	/** `coordinator`: approve plan.json after the self-check and note it on the item instead of asking. */
	approver?: FactoryPlanApprover;
}

/** One outside call a step makes: `family:action`, `tools:name` or `callFactory`, and what it sends. */
export type FactoryRequest = { action: string; input: Record<string, unknown> };
