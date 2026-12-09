// @harness-uid u_qoyaywfkzk
import type { z } from 'zod';
import type { FactoryModelScript } from './factoryBuild.types';

/** One paid structured model call for an AI step (structuredDesignCall by default). */
export interface FactoryRunModelRequest {
	stepId: string;
	model: string;
	effort: string;
	prompt: string;
	schema: z.ZodType;
	maxBudgetUsd: number;
}

export type FactoryRunModelCaller = (
	request: FactoryRunModelRequest
) => Promise<{ model: string; costUsd: number; data: unknown }>;

/** The parts of a factory.json step the run reads. */
export interface FactoryRunStepSpec {
	id: string;
	inputs?: string[];
	outputs?: string[];
	kind?: 'code' | 'ai';
	outsideActions?: string[];
	retries?: { maxAttempts?: number; backoffMs?: number };
	failurePolicy?: string;
	ai?: { model?: string; effort?: string; spendCap?: { perRunUsd?: number } };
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

/** A live outside action: `family`, `action` and its request, answered by the host. */
export type FactoryOutsideAdapter = (
	family: string,
	action: string,
	request: Record<string, unknown>
) => Promise<Record<string, unknown>>;

export interface FactoryRunOptions {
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
	env?: Record<string, string | undefined>;
	/** Live structured model call; default structuredDesignCall. Never called in mock. */
	modelCaller?: FactoryRunModelCaller;
	/** Live outside actions; default the host adapters. Never called in mock. */
	outsideAdapter?: FactoryOutsideAdapter;
	sleep?: (ms: number) => Promise<void>;
}

export interface FactoryRecordedAction {
	stepId: string;
	action: string;
	request: Record<string, unknown>;
	mock: boolean;
}

export type FactoryRunStepStatus = 'passed' | 'failed' | 'skipped';

export interface FactoryRunStepReceipt {
	stepId: string;
	status: FactoryRunStepStatus;
	attempts: number;
	costUsd: number;
	outputs: string[];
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
	actions: FactoryRecordedAction[];
	receiptPath: string;
}

/** Per-run counters the deps write to. */
export interface FactoryRunTally {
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
	actions: Record<string, FactoryModelScript>;
	paidModel: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<unknown>;
	outsideAdapter: FactoryOutsideAdapter;
}

export interface FactoryRunCliOptions {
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
	out: string;
	json?: boolean;
}
