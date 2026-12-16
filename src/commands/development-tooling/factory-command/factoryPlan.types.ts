// @harness-uid u_kw7hf3onif
import type { FactoryRunStepReceipt as HostReceipt } from '../../../../packages/factory-runtime/src';
import type { writePartContracts } from './factoryPlanContracts';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import type { z } from 'zod';
import type {
	FactoryAiEffort,
	FactoryAiLadderRung
} from '../../../../packages/factory-runtime/src';
import type {
	AskNotifier,
	CommitAndAskResult
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import type { FactorySharedModule } from './factoryPlanShared.types';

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
}

export interface FactoryPlanCliOptions {
	budgetUsd?: string;
	out?: string;
	mock?: boolean;
	json?: boolean;
	item?: string;
	approve?: string;
	maxModel?: string;
	model?: string;
}

export interface FactoryPlanEmitContext {
	name: string;
	root: string;
	mock: boolean;
	designPath: string;
	modelLadder: FactoryAiLadderRung[];
	costUsd: number;
	modelCalls: FactoryPlanModelCall[];
	sharedModules: FactorySharedModule[];
}

export interface FactoryPlanReceipt {
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryPlanModelId;
	effort: FactoryPlanEffortLevel;
	modelLadder?: FactoryAiLadderRung[];
	designPath: string;
	costUsd: number;
	parts: FactoryPlannedPart[];
	/** Shared modules the factory needs, each marked exists, move or new. */
	sharedModules: FactorySharedModule[];
	coverage: FactoryPlanCoverage;
	approvalHash: string;
	judgeContentHash: string;
	approvalDiff: FactoryPlanApprovalDiff | null;
	tableMarkdown: string;
	planPath: string;
	tableHtmlPath: string;
	tablePngPath: string | null;
	/** Phone-width (390px) picture of the same sheet; null when pictures are skipped. */
	phonePngPath?: string | null;
	review: FactoryPlanReviewResult;
	modelCalls: FactoryPlanModelCall[];
	paidCalls: number;
}

/** plan.json plus the review commit and question (the ask is not stored in plan.json). */
export type Design = FactorySpec;
export type Written = Awaited<ReturnType<typeof writePartContracts>>;
export interface FactoryPlanRunResult extends FactoryPlanReceipt {
	factory: 'FactoryPlanFactory';
	ask: CommitAndAskResult;
}
