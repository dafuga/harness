import type { FactoryAiLadderRung, FactorySpec } from '../../../../packages/factory-runtime/src';
import type { CommitAndAskResult } from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';
import type { ApprovalRecord } from '../../../services/planning-collaboration/factory-review-service/recordApproval.types';
import type { writePartContracts } from './factoryPlanContracts';
import type {
	FactoryPlanApprovalDiff,
	FactoryPlanCoverage,
	FactoryPlanEffortLevel,
	FactoryPlanModelCall,
	FactoryPlanModelId,
	FactoryPlanReviewResult,
	FactoryPlannedPart
} from './factoryPlan.types';
import type { FactorySharedModule } from './factoryPlanShared.types';

export interface FactoryPlanCliOptions {
	budgetUsd?: string;
	out?: string;
	mock?: boolean;
	json?: boolean;
	item?: string;
	approve?: string;
	maxModel?: string;
	model?: string;
	approver?: string;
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
	/** `approved` is set when a coordinator approved the plan in the same run (--approver coordinator). */
	ask: CommitAndAskResult & { approved?: ApprovalRecord };
}

/** Who approves the plan: omitted asks Chief of Staff; `coordinator` self-approves after the plan self-check. */
export type FactoryPlanApprover = 'coordinator';
