// @harness-uid u_mivrfzcqpq
import type { z } from 'zod';
import type { FactorySpec, FactoryValidationIssue } from '../../../../packages/factory-runtime/src';

export type FactoryDesignModelId = 'claude-haiku-5-5';
export type FactoryDesignEffortLevel = 'max';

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

export type FactoryDesignModelRole = 'draw' | 'self-fix' | 'final-reader';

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

export interface FactoryDesignReviewPayload {
	factoryName: string;
	factoryPath: string;
	blob: string;
	commit: string | null;
	question: string;
	version: string;
	sheetHtmlPath: string;
	sheetPngPaths: { desktop: string | null; phone: string | null };
}

export interface FactoryDesignReviewResult {
	question: string;
	pinnedPath: string;
	blob: string;
	mode: 'MOCK' | 'LIVE';
}

export type FactoryDesignReviewGate = (
	payload: FactoryDesignReviewPayload
) => Promise<FactoryDesignReviewResult>;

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
	reviewGate?: FactoryDesignReviewGate;
}

export interface FactoryDesignCliOptions {
	goal?: string;
	from?: string;
	spec?: string;
	budgetUsd?: string;
	out?: string;
	mock?: boolean;
	reviewUrl?: string;
	json?: boolean;
}

export interface FactoryDesignReceipt {
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryDesignModelId;
	effort: FactoryDesignEffortLevel;
	factoryPath: string;
	blob: string;
	commit: string | null;
	costUsd: number;
	selfFixRounds: number;
	selfCheck: FactoryDesignSelfCheckResult;
	diagramPaths: FactoryDesignDiagrams;
	sheetHtmlPath: string;
	sheetPngPaths: { desktop: string | null; phone: string | null };
	review: FactoryDesignReviewResult;
	finalReaderNotes: string[];
}
