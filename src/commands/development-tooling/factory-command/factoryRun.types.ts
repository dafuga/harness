// @harness-uid u_qoyaywfkzk
import type { FactoryTokenCall, FactoryTokenReport, FactoryTokens } from './factoryRunModel.types';
import type { JudgeImageProof } from './factoryRunUiJudgeImages.types';
import type { StateJudgeModelCaller } from './factoryRunUiStateJudge.types';
import type { z } from 'zod';
import type {
	FactoryAiEffort,
	FactoryAiLadderRung,
	FactoryCallFactoryConfig,
	FactoryCallFactoryMode,
	MockLadderScript,
	MuseMetaAdapter,
	MuseOutputMode
} from '../../../../packages/factory-runtime/src';
import type {
	FactoryRunFallbackRecord,
	FactoryRunFallbackSummary,
	FactoryRunTargetCounts,
	GeminiQuotaCheckResult
} from './factoryRunFallback.types';

export type {
	FactoryRunFallbackRecord,
	FactoryRunFallbackSummary,
	FactoryRunTargetCounts,
	GeminiQuotaCheckResult
} from './factoryRunFallback.types';

/** One paid structured model call for an AI step (structuredDesignCall by default). */
export interface FactoryRunModelRequest {
	onUsage?: (model: string, usage?: FactoryTokens) => void;
	stepId: string;
	model: string;
	effort: string;
	prompt: string;
	systemPrompt?: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
	maxTokens?: number;
	temperature?: number;
	outputMode?: MuseOutputMode;
	imagePaths?: readonly string[];
}

export type FactoryRunModelCaller = (
	request: FactoryRunModelRequest
) => Promise<{ model: string; costUsd: number; data: unknown; usage?: FactoryTokens }>;

/** The parts of a factory.json step the run reads. */
export interface FactoryRunStepSpec {
	id: string;
	inputs?: string[];
	outputs?: string[];
	kind?: 'code' | 'ai' | 'call-factory';
	callFactory?: FactoryCallFactoryConfig;
	outsideActions?: string[];
	retries?: { maxAttempts?: number; backoffMs?: number };
	failurePolicy?: string;
	ai?: {
		model?: string;
		effort?: FactoryAiEffort;
		fallbackOrder?: string[];
		modelLadder?: FactoryAiLadderRung[];
		spendCap?: { perRunUsd?: number };
	};
}

export interface FactoryRunFlow {
	name: string;
	steps: string[];
	description?: string;
}

export interface FactoryRunSpec {
	name: string;
	budget?: { maxRunUsd?: number; reserveBeforeCallUsd?: number };
	steps: FactoryRunStepSpec[];
	flows?: FactoryRunFlow[];
}

/** Request passed to `deps.callFactory` or the runner's sub-factory handler. */
export interface FactoryCallFactoryRequest {
	factory: string;
	flow?: string;
	modes?: FactoryCallFactoryMode[];
	budgetUsd?: number;
	inputs: Record<string, unknown>;
}

export type FactoryCallFactoryCaller = (
	request: FactoryCallFactoryRequest
) => Promise<Record<string, unknown>>;

/** A live outside action: `family`, `action` and its request, answered by the host. */
export type FactoryOutsideAdapter = (
	family: string,
	action: string,
	request: Record<string, unknown>
) => Promise<Record<string, unknown>>;

export interface FactoryRunOptions {
	uiProjectRoot?: string;
	root?: string;
	stateJudgeCaller?: StateJudgeModelCaller;
	/** factory.json path; default designs/factories/<Name>/factory.json. */
	planPath?: string;
	/** Stop right before the first AI model call (or test-part if no model needed); 0 model calls. */
	stopBeforeModel?: boolean;
	/** Built steps folder; default output/built-factories/<Name>/steps. */
	stepsDir?: string;
	flow?: string;
	outDir: string;
	mock?: boolean;
	/** Resume from a step stopped only by a model/rate limit, reusing prior passed steps. */
	resume?: boolean;
	/** Explicit step id to reopen from when resuming (e.g. test-part-and-eye-review). */
	resumeFrom?: string;
	/** Explicit rejected attempt folder (e.g. rejected/5) to use as starting base for code-part. */
	baseDir?: string;
	/** Path to coordinator review findings file injected verbatim into the first repair round. */
	findingsFile?: string;
	/** Explicit --review-findings <file> alias for resume rounds (marked source: 'coordinator' in receipt). */
	reviewFindings?: string;
	budgetUsd?: number;
	/** Initial run inputs (goal, spec, from, trackerItem, ...). */
	inputs?: Record<string, unknown>;
	/** Mock model replies keyed by step id; wins over the step's samples.json `$model`. */
	fixture?: Record<string, FactoryModelScript>;
	/** Mock per-rung ladder scripts keyed by step id; used in mock mode to exercise ladder climbing. */
	ladderFixture?: Record<string, MockLadderScript>;
	env?: Record<string, string | undefined>;
	/** Live structured model call; default structuredDesignCall / MuseMetaAdapter. Never called in mock. */
	modelCaller?: FactoryRunModelCaller;
	/** Optional Muse/Meta adapter for muse-* models in live mode. */
	museAdapter?: MuseMetaAdapter;
	/** Pin a single AI model rung (`model` or `model:effort`). */
	model?: string;
	/** Reason for selecting a non-Ember model (defaults to HARNESS_MODEL_REASON). */
	modelReason?: string;
	/** Cap the AI model ladder at this model (or set HARNESS_FACTORY_MAX_MODEL). */
	maxModel?: string;
	/** Providers disabled for this run (e.g. 'gemini', 'claude', 'muse'). */
	disabledProviders?: ReadonlySet<string> | readonly string[];
	/** Optional Gemini quota check override for deterministic testing. */
	geminiQuotaCheck?: () => GeminiQuotaCheckResult | Promise<GeminiQuotaCheckResult>;
	/** Live outside actions; default the host adapters. Never called in mock. */
	outsideAdapter?: FactoryOutsideAdapter;
	/** Replay host actions from samples while allowing explicitly bound local test actions. */
	testActions?: ReadonlySet<string>;
	onStepOutput?: (stepId: string, outputs: Record<string, unknown>) => void;
	/** Optional override for `call-factory` steps ("one factory using another"). */
	callFactory?: FactoryCallFactoryCaller;
	sleep?: (ms: number) => Promise<void>;
}

export interface FactoryRecordedAction {
	stepId: string;
	action: string;
	request: Record<string, unknown>;
	mock: boolean;
}

import type { FactoryModelScript } from './factoryBuild.types';

export type FactoryRunStepStatus = 'passed' | 'failed' | 'skipped' | 'command fault';

export interface FactoryRunRungRecord {
	rungIndex: number;
	model: string;
	effort: string;
	status: 'passed' | 'failed' | 'command fault';
	costUsd: number;
	error?: string;
}

export interface FactoryRunStepReceipt {
	stepId: string;
	status: FactoryRunStepStatus;
	attempts: number;
	costUsd: number;
	outputs: string[];
	passedRung?: { model: string; effort: string };
	passedRungIndex?: number;
	winningModel?: string;
	fallback?: FactoryRunFallbackRecord;
	rungHistory?: FactoryRunRungRecord[];
	judgeImageProof?: JudgeImageProof;
	judgeImageProofs?: JudgeImageProof[];
	judgePlanWarnings?: string[];
	testHost?: string;
	codeSha256?: string;
	planSha256?: string;
	planCommit?: string;
	error?: string;
	errorCode?: string;
}

export interface FactoryRunModelHistoryEntry {
	model: string;
	reason?: string;
	resumed?: boolean;
}

export interface FactoryRunReceipt {
	name: string;
	flow: string;
	mode: 'mock' | 'live';
	status: 'passed' | 'failed' | 'command fault' | 'smoke';
	stoppedAt?: string;
	buildHost?: string;
	ranOn?: string;
	model?: string;
	modelReason?: string;
	modelHistory?: FactoryRunModelHistoryEntry[];
	steps: FactoryRunStepReceipt[];
	costUsd: number;
	paidCalls: number;
	modelCalls: number;
	tokenUsage?: FactoryTokenReport;
	uiWiring?: {
		path: string;
		sheet: string;
		sheetPng?: string;
		model?: string;
		sha256: string;
		issues: string[];
		missingFactories?: string[];
		adapter?: string;
	};
	actions: FactoryRecordedAction[];
	reusedComponents?: Array<{
		part: string;
		path: string;
		componentName: string;
		commit: string;
		blob?: string;
	}>;
	targetCounts?: Record<string, FactoryRunTargetCounts>;
	fallbackSummary?: FactoryRunFallbackSummary;
	visualRepairRounds?: Array<{
		round: number;
		triggerStep: 'test-part-and-eye-review' | 'run-test-factory';
		kind: 'visual-repair' | 'transport-retry';
		failingPart?: string;
		reason: string;
		effort?: 'medium' | 'high';
		outcome: 'passed' | 'failed';
	}>;
	resumed?: {
		fromStep: string;
		reason: string;
		coordinatorReview?: string;
		oldCommit?: string;
		newCommit?: string;
		verifiedHashes?: { planSha256?: string; planCommit?: string; codeSha256?: string };
	};
	findingsFile?: {
		file: string;
		sha256: string;
		source?: 'coordinator';
	};
	findingsInPrompts?: Array<'code-part' | 'eye-review' | 'run-test-factory'>;
	callersToBeUpdated?: Array<{
		target: string;
		addedProps: string[];
		removedProps: string[];
		callers: string[];
	}>;
	lockedBuildingBlocks?: Array<{
		name: string;
		path: string;
		sha256: string;
		sourceBuild: string;
	}>;
	rebuildAffectedCards?: {
		block: string;
		affectedBlocks: string[];
		affectedCards: string[];
	};
	codePartBase?: {
		base: string;
		codeSha256: string;
		origin: 'explicit-base' | 'auto-best-rejected';
		initialFindings: number;
	};
	normalized?: Array<{
		path: string;
		from: string;
		to: string;
	}>;
	smokeStop?: {
		reason: 'would-call-model' | 'ready-for-test-part';
		nextStep: string;
		message: string;
		passedSteps: string[];
	};
	receiptPath: string;
}

/** Per-run counters the deps write to. */
export interface FactoryRunTally extends Pick<
	FactoryRunReceipt,
	| 'uiWiring'
	| 'costUsd'
	| 'paidCalls'
	| 'modelCalls'
	| 'actions'
	| 'reusedComponents'
	| 'visualRepairRounds'
	| 'resumed'
	| 'findingsFile'
	| 'findingsInPrompts'
	| 'callersToBeUpdated'
	| 'lockedBuildingBlocks'
	| 'rebuildAffectedCards'
	| 'codePartBase'
	| 'normalized'
> {
	tokenCalls?: FactoryTokenCall[];
}

/** What a step's deps need from the run. */
export interface FactoryStepDepsContext extends Pick<
	FactoryRunOptions,
	'maxModel' | 'env' | 'geminiQuotaCheck' | 'testActions' | 'callFactory' | 'stopBeforeModel'
> {
	step: FactoryRunStepSpec;
	mock: boolean;
	tally: FactoryRunTally;
	/** The step's own scripted `$model` and `$actions` from samples.json or the fixture. */
	model?: FactoryModelScript;
	/** Optional per-rung mock ladder script for AI steps in mock mode. */
	ladder?: MockLadderScript;
	/** Active ladder rung for the current AI step call. */
	rung?: FactoryAiLadderRung;
	rungIndex?: number;
	/** Allowed model ladder override/cap from --model, --max-model, or HARNESS_FACTORY_MAX_MODEL. */
	modelLadder?: FactoryAiLadderRung[];
	/** Name of the owning factory (e.g. UIBuildFactory, TestFactory). */
	factoryName?: string;
	/** True when --model pinned a single rung explicitly. */
	pinnedModel?: boolean;
	/** Providers disabled for this run. */
	disabledProviders?: ReadonlySet<string>;
	/** Per-step cache of completed write actions to prevent duplicate external writes on fallback. */
	stepActionCache?: Map<number, { signature: string; result?: Record<string, unknown> }>;
	actions: Record<string, FactoryModelScript>;
	paidModel: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	paidModelForRung?: (
		rung?: FactoryAiLadderRung
	) => (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	outsideAdapter: FactoryOutsideAdapter;
}

export interface FactoryRunCliOptions extends Pick<
	FactoryRunOptions,
	'flow' | 'mock' | 'resume' | 'findingsFile' | 'reviewFindings' | 'model' | 'modelReason' | 'maxModel'
> {
	steps?: string;
	plan?: string;
	budgetUsd?: string;
	goal?: string;
	spec?: string;
	from?: string;
	base?: string;
	trackerItem?: string;
	input?: string[];
	inputs?: string;
	fixture?: string;
	out?: string;
	buildHost?: string;
	prepareHost?: string;
	commit?: string;
	dryRun?: boolean;
	probe?: boolean;
	smoke?: boolean;
	prepareUiBranch?: boolean;
	json?: boolean;
}
