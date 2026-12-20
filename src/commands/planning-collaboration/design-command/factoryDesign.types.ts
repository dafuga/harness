// @harness-uid u_mivrfzcqpq
import type { z } from 'zod';
import type {
	FactoryAiLadderRung,
	FactorySpec,
	FactoryValidationIssue,
	MuseMetaAdapter
} from '../../../../packages/factory-runtime/src';
import type {
	AskNotifier,
	CommitAndAskResult
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk.types';

export type FactoryDesignModelId = string;
export type FactoryDesignEffortLevel = string;

export interface FactoryDesignExample {
	inputs?: Record<string, unknown>;
	outputs?: Record<string, unknown>;
	error?: string;
}

export interface FactoryDesignCheckOptions {
	examples?: FactoryDesignExample[];
}

export interface FactoryDesignSelfCheckResult {
	valid: boolean;
	issues: FactoryValidationIssue[];
	spec?: FactorySpec;
}

export interface FactoryDesignDiagrams {
	line: string;
	states: string;
	flows: string;
	data: string;
}

export type FactoryDesignModelRole = 'draw' | 'self-fix';

export interface FactoryDesignModelRequest {
	role: FactoryDesignModelRole;
	model: FactoryDesignModelId;
	effort: FactoryDesignEffortLevel;
	prompt: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
}

export interface FactoryDesignModelResponse {
	model: string;
	costUsd: number;
	data: unknown;
}

export type FactoryDesignModelCaller = (
	request: FactoryDesignModelRequest
) => Promise<FactoryDesignModelResponse>;

export interface FactoryDesignModelCall {
	role: FactoryDesignModelRole;
	model: FactoryDesignModelId;
	effort: FactoryDesignEffortLevel;
	costUsd: number;
	/** True only for the live provider; --mock and injected fakes are never paid. */
	paid: boolean;
}

export interface FactoryDesignDrawInput {
	name: string;
	brief: string;
	budgetUsd: number;
	caller: FactoryDesignModelCaller;
	paid: boolean;
	ladder?: FactoryAiLadderRung[];
	examples?: FactoryDesignExample[];
}

export interface FactoryDesignDrawResult {
	spec: FactorySpec;
	model: FactoryDesignModelId;
	effort: FactoryDesignEffortLevel;
	costUsd: number;
	selfFixRounds: number;
	modelCalls: FactoryDesignModelCall[];
}

export interface FactoryDesignSheet {
	path: string | null;
	width: number;
	scrollWidth: number | null;
}

export interface FactoryDesignOptions {
	root?: string;
	goal?: string;
	from?: string;
	specPath?: string;
	budgetUsd?: number;
	outDir?: string;
	mock?: boolean;
	reviewUrl?: string;
	env?: Record<string, string | undefined>;
	examples?: FactoryDesignExample[];
	skipPngRender?: boolean;
	modelCaller?: FactoryDesignModelCaller;
	museAdapter?: MuseMetaAdapter;
	model?: string;
	maxModel?: string;
	modelLadder?: FactoryAiLadderRung[];
	item?: string;
	notifier?: AskNotifier;
}

export interface FactoryDesignCliOptions {
	goal?: string;
	from?: string;
	spec?: string;
	budgetUsd?: string;
	model?: string;
	maxModel?: string;
	out?: string;
	mock?: boolean;
	reviewUrl?: string;
	item?: string;
	approve?: string;
	json?: boolean;
}

export interface FactoryDesignReceipt {
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryDesignModelId;
	effort: FactoryDesignEffortLevel;
	modelLadder: FactoryAiLadderRung[];
	factoryPath: string;
	blob: string;
	costUsd: number;
	paidCalls: number;
	modelCalls: FactoryDesignModelCall[];
	selfFixRounds: number;
	selfCheck: FactoryDesignSelfCheckResult;
	diagramPaths: FactoryDesignDiagrams;
	sheetHtmlPath: string;
	sheetPngPaths: { desktop: string | null; phone: string | null };
	sheet: FactoryDesignSheet;
	ask: CommitAndAskResult;
}
