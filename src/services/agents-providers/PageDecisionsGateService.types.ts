import type {
	FactoryBuildIssue,
	FactoryIssueOpener
} from '../../commands/development-tooling/factory-command/factoryBuild.types';
import type { GeminiDecisionsOptions } from './gemini-decisions-service/geminiDecisions.types';

export type PageViewport = 'desktop' | 'tablet' | 'phone';

export interface PageViewportShot {
	viewport: PageViewport;
	builtPngBase64: string;
	prototypePngBase64: string;
}

export interface PageGateInput {
	pageId: string;
	pageName: string;
	route: string;
	state?: string;
	contractSummary: string;
	viewports: readonly PageViewportShot[];
}

export type PageDefectCode =
	| 'none'
	| 'layout_or_overflow'
	| 'missing_contract_section'
	| 'wrong_page_or_state'
	| 'style_or_copy_drift'
	| 'broken_or_blank_render'
	| 'low_confidence';

export interface PageGateVerdict {
	pageId: string;
	pageName: string;
	route: string;
	state: string;
	passed: boolean;
	yesNo: 'yes' | 'no';
	probability: number;
	confidence: number;
	defectCode: PageDefectCode;
	reason: string;
	fixItem?: FactoryBuildIssue;
	inputTokens: number;
	estimatedUsd: number;
	latencyMs: number;
	mock: boolean;
}

export interface PageGateSummary {
	passed: boolean;
	mock: boolean;
	totalPages: number;
	passedPages: number;
	failedPages: number;
	totalInputTokens: number;
	totalEstimatedUsd: number;
	monthlySpendUsd: number;
	verdicts: PageGateVerdict[];
	fixItems: FactoryBuildIssue[];
}

export interface PageDecisionsGateOptions extends GeminiDecisionsOptions {
	passThreshold?: number;
	minConfidence?: number;
	fileFixItems?: boolean;
	issueOpener?: FactoryIssueOpener;
	trial?: string;
}
