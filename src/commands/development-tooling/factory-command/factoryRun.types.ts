// @harness-uid u_qoyaywfkzk
import type { FactoryTokenCall, FactoryTokenReport, FactoryTokens } from './factoryRunModel.types';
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
import type { FactoryModelScript } from './factoryBuild.types';
import type { BuildLandingSummary } from './factoryRunUiBuildLand';
import type {
	DesignMatchCandidateRenderer,
	DesignMatchPartReport
} from './factoryRunUiDesignDiff.types';
import type { TrackerNoteWriter } from './factoryRunUiDesignMatchStore';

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
	images?: readonly string[];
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
	/** The public UI host admits a fresh request before the first receipt is written. */
	deferInitialReceipt?: boolean;
	root?: string;
	/** factory.json path; default designs/factories/<Name>/factory.json. */
	planPath?: string;
	/** Built steps folder; default output/built-factories/<Name>/steps. */
	stepsDir?: string;
	flow?: string;
	outDir: string;
	mock?: boolean;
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
	/** Cap the AI model ladder at this model (or set HARNESS_FACTORY_MAX_MODEL). */
	maxModel?: string;
	/** Live outside actions; default the host adapters. Never called in mock. */
	outsideAdapter?: FactoryOutsideAdapter;
	/** Replay host actions from samples while allowing explicitly bound local test actions. */
	testActions?: ReadonlySet<string>;
	onStepOutput?: (stepId: string, outputs: Record<string, unknown>) => void;
	/** Optional override for `call-factory` steps ("one factory using another"). */
	callFactory?: FactoryCallFactoryCaller;
	/** Optional renderer override for UIBuildFactory design-match iterations (defaults to warm pool). */
	designMatchRenderer?: DesignMatchCandidateRenderer;
	/** Optional tracker note writer for UIBuildFactory design-match round reporting. */
	designMatchTrackerWriter?: TrackerNoteWriter;
	sleep?: (ms: number) => Promise<void>;
}

export interface FactoryRecordedAction {
	stepId: string;
	action: string;
	request: Record<string, unknown>;
	mock: boolean;
}

export type FactoryRunStepStatus = 'passed' | 'failed' | 'skipped';

export interface FactoryRunRungRecord {
	rungIndex: number;
	model: string;
	effort: string;
	status: 'passed' | 'failed';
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
	rungHistory?: FactoryRunRungRecord[];
	error?: string;
	errorCode?: string;
}

export interface FactoryRunReceipt {
	name: string;
	flow: string;
	mode: 'mock' | 'live';
	status: 'passed' | 'failed';
	stoppedAt?: string;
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
	designMatch?: DesignMatchPartReport[];
	landing?: BuildLandingSummary;
	receiptPath: string;
}

/** Per-run counters the deps write to. */
export interface FactoryRunTally {
	tokenCalls?: FactoryTokenCall[];
	uiWiring?: FactoryRunReceipt['uiWiring'];
	designMatch?: DesignMatchPartReport[];
	costUsd: number;
	paidCalls: number;
	modelCalls: number;
	actions: FactoryRecordedAction[];
}

/** What a step's deps need from the run. */
export interface FactoryStepDepsContext {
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
	/** True when --model pinned a single rung explicitly. */
	pinnedModel?: boolean;
	actions: Record<string, FactoryModelScript>;
	paidModel: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	paidModelForRung?: (
		rung?: FactoryAiLadderRung
	) => (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	outsideAdapter: FactoryOutsideAdapter;
	testActions?: ReadonlySet<string>;
	callFactory?: FactoryCallFactoryCaller;
}

export interface FactoryRunCliOptions {
	prepareUiBranch?: boolean;
	flow?: string;
	steps?: string;
	plan?: string;
	mock?: boolean;
	budgetUsd?: string;
	goal?: string;
	spec?: string;
	from?: string;
	trackerItem?: string;
	input?: string[];
	inputs?: string;
	fixture?: string;
	model?: string;
	maxModel?: string;
	out: string;
	json?: boolean;
}
