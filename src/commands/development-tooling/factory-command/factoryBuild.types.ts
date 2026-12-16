// @harness-uid u_kw7hf3onif
export type FactoryJsonValue = unknown;
export type FactoryJsonRecord = Record<string, unknown>;
export type FactoryStepCall = () => Promise<unknown>;
export interface FactoryTaskPromptOptions {
	upstreamOutputs?: FactoryJsonRecord;
	outsideActions?: string[];
}
import type { FactoryRunStepReceipt as HostReceipt } from '../../../../packages/factory-runtime/src';
import type { FactoryBuildSheetPaths } from './factoryBuildSheet.types';
import type { z } from 'zod';
import type {
	FactoryAiLadderRung,
	FactoryRunSummary
} from '../../../../packages/factory-runtime/src';
import type { FactoryJudgeLane, FactoryPlannedPart } from './factoryPlan.types';
import type {
	FactoryPrResult,
	FactoryPrRunner
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr.types';

export type FactoryBuildModelId = string;
export type FactoryBuildEffortLevel = string;
export type FactoryBuildModelRole = 'code' | 'retry';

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
	/** Input values the row was run with: the build model's written sample, or name placeholders. */
	sample?: Record<string, unknown>;
}

/** Input values per judge row id, written by the build model beside the code. */
export type FactoryRowSamples = Record<string, Record<string, unknown>>;

/** What the build model replies for one part: the code and its per-row sample inputs. */
export interface FactoryStepReply {
	code: string;
	samples?: FactoryRowSamples;
}

export interface FactoryWorkloadEvidence {
	durationMs: number;
	memoryBytes: number;
	gated: false;
}

export interface FactoryStepJudgement {
	verdicts: FactoryJudgeRowVerdict[];
	workload: FactoryWorkloadEvidence;
	/** Concrete output object produced by the first passing success row, for downstream wave seam checks. */
	sampleOutputs?: Record<string, unknown>;
}

export interface FactoryJudgeOptions {
	/** Text the scripted fake model puts in its reply; the judge never compares it. */
	wording?: string;
	/** Sample input values per row id; a row without one gets name placeholders. */
	samples?: FactoryRowSamples;
	/** Concrete outputs produced by upstream steps in earlier waves, used to verify inter-step seams. */
	upstreamOutputs?: Record<string, unknown>;
	/** Step's declared outsideActions from factory.json (overrides plan coverage rows). */
	outsideActions?: string[];
}

export interface FactoryFailureSort {
	spentStep: 'Spent 2' | 'Spent 3' | 'Spent 4' | 'Spent 5' | 'Spent 6' | 'Spent 7' | 'Spent 8';
	bucket: string;
	skippedPictureSteps: true;
	handFixed: false;
}

/** A tracker item opened when a part fails its second attempt. */
export interface FactoryBuildIssue {
	id: string;
	title: string;
	text: string;
}

/** Opens the one tracker item for a twice-failed part; the fake one records it (--mock, tests). */
export interface FactoryIssueOpener {
	kind: 'tracker' | 'fake';
	opened: FactoryBuildIssue[];
	open(title: string, text: string): Promise<FactoryBuildIssue>;
}

export interface FactoryBuiltStepResult {
	wave: number;
	name: string;
	stepId: string;
	unitId: string;
	status: 'passed' | 'failed';
	attempts: number;
	costUsd: number;
	startedAt: number;
	finishedAt: number;
	lanes: FactoryJudgeLane[];
	verdicts: FactoryJudgeRowVerdict[];
	failedLane?: FactoryJudgeLane;
	workload: FactoryWorkloadEvidence;
	modulePath: string;
	/** SHA-256 of the generated step bytes, absent on historical receipts. */
	codeSha256?: string;
	judgeRowsPath: string;
	/** samples.json: the input values the build model wrote per row, kept for review. */
	samplesPath: string;
	publishedToRegistry: boolean;
	failureSort?: FactoryFailureSort;
	issue?: FactoryBuildIssue;
}

export interface FactoryBuildModelRequest {
	role: FactoryBuildModelRole;
	/** Part the call writes code for. */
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

export interface FactoryBuildModelCall {
	role: FactoryBuildModelRole;
	unitId: string;
	model: FactoryBuildModelId;
	effort: FactoryBuildEffortLevel;
	costUsd: number;
	/** False only for the --mock fake model. */
	paid: boolean;
}

export interface FactoryBuildOptions {
	onReceipt?: (receipt: HostReceipt) => void;
	root?: string;
	budgetUsd?: number;
	outDir?: string;
	/** Build only the first n parts in wave order (a small live run); opens no PR. */
	parts?: number;
	mock?: boolean;
	/** Reuse already-built steps in outDir that still pass every judge row right now. */
	resume?: boolean;
	env?: Record<string, string | undefined>;
	modelCaller?: FactoryBuildModelCaller;
	issueOpener?: FactoryIssueOpener;
	prRunner?: FactoryPrRunner;
	/** Also render build-sheet.png and build-sheet.phone.png (the CLI does; tests keep HTML only). */
	sheetPng?: boolean;
	modelLadder?: FactoryAiLadderRung[];
	model?: string;
	maxModel?: string;
}

export interface FactoryBuildCliOptions {
	budgetUsd?: string;
	parts?: string;
	out?: string;
	model?: string;
	maxModel?: string;
	mock?: boolean;
	resume?: boolean;
	json?: boolean;
}

export interface FactoryBuildReceipt {
	factory: 'FactoryBuildFactory';
	mode: 'MOCK' | 'LIVE';
	name: string;
	model: FactoryBuildModelId;
	effort: FactoryBuildEffortLevel;
	/** partial: every part built so far passed, but --parts stopped before the last. */
	status: 'complete' | 'partial' | 'failed';
	costUsd: number;
	paidCalls: number;
	modelCalls: FactoryBuildModelCall[];
	judgeHash: string;
	waves: string[][];
	steps: FactoryBuiltStepResult[];
	receiptPath: string;
	factoriesBuilt: number;
	run: FactoryRunSummary;
	/** Set only when every part passed. */
	pr?: FactoryPrResult;
	/** The build sheet: each plan tile beside the part built from it. */
	sheet: FactoryBuildSheetPaths;
}

export interface FactoryBuildStatusStore {
	schemaVersion: 1;
	factoriesBuilt: string[];
}

export interface FactoryStepBuildContext {
	root: string;
	outDir: string;
	factoryName: string;
	budgetUsd: number;
	paid: boolean;
	resume?: boolean;
	modelLadder: FactoryAiLadderRung[];
	caller: FactoryBuildModelCaller;
	issueOpener: FactoryIssueOpener;
	part: FactoryPlannedPart;
	wave: number;
	/** Concrete outputs produced by upstream steps in earlier waves. */
	upstreamOutputs?: Record<string, unknown>;
	/** Step's declared outsideActions from factory.json. */
	outsideActions?: string[];
}

export interface FactoryStepBuildOutcome {
	step: FactoryBuiltStepResult;
	modelCalls: FactoryBuildModelCall[];
	sampleOutputs?: Record<string, unknown>;
}

/** Everything a part build needs except the part and its wave. */
export type FactoryWaveBase = Omit<FactoryStepBuildContext, 'part' | 'wave'>;

/** A part module's `execute<Name>` export as the judge calls it. */
export type FactoryStepFn = (input: Record<string, unknown>, deps?: unknown) => Promise<unknown>;

/** What one judged call returned or threw. */
export interface FactoryRowOutcome {
	value?: unknown;
	error?: { message: string; code?: unknown };
}

/** What a judged AI part did with its scripted deps. */
/** A failure row's scripted model answer: the reply deps.model returns, or the error code it throws. */
export interface FactoryModelScript {
	reply?: unknown;
	error?: string;
}

export interface FactoryScriptedDeps {
	toolsCalled: string[];
	toolInputs: Record<string, Record<string, unknown>>;
	modelCalls: number;
	/** What deps.model returned, in call order, so the build can keep the reply in samples.json. */
	modelReplies: unknown[];
	actionsCalled: { action: string; request: Record<string, unknown> }[];
}
