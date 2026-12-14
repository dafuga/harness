import type { FactoryRunModelRequest } from './factoryRun.types';
import type { JudgeImageProof, JudgeImageProofEntry } from './factoryRunUiJudgeImages.types';

export type StateJudgeDuplicateAlias = {
	part: string;
	state: string;
	viewport: string;
	sha256: string;
	identicalTo: string;
};

export type StateJudgeStateRef = {
	part: string;
	state: string;
	target: string;
};

export type StateJudgeBatch = {
	batchIndex: number;
	states: StateJudgeStateRef[];
	images: JudgeImageProofEntry[];
	duplicateAliases: StateJudgeDuplicateAlias[];
};

export type StateJudgeVisualFailure = {
	part: string;
	state: string;
	viewport: string;
	selector: string;
	kind: 'missing' | 'wrong' | 'layout' | 'text';
	detail: string;
};

export type StateJudgeBatchResponse = {
	eyeReviewPassed: boolean;
	reviewedStates: string[];
	visibleDetails: string[];
	visualFailures: StateJudgeVisualFailure[];
};

export type StateJudgeModelCallResult = {
	model: string;
	costUsd: number;
	data: unknown;
	fallbackReason?: string;
};

export type StateJudgeModelCaller = (
	request: FactoryRunModelRequest,
	batch: StateJudgeBatch
) => Promise<StateJudgeModelCallResult>;

export type PostTestFactoryStateJudgeResult = {
	passed: boolean;
	proofs: JudgeImageProof[];
	reviewedStates: string[];
	failures: string[];
	planWarnings: string[];
	totalCostUsd: number;
	error?: string;
};
