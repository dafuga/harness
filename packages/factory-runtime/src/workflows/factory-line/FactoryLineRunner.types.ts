// @harness-uid u_rqeozlznyx
import type { FactoryAiReplay } from './ScriptedFactoryAi.types';
import type {
	FactoryActionAudit,
	FactoryActions,
	FactoryPermissionOptions
} from './FactoryPermissionGuard.types';
import type {
	FactoryAiEffort,
	FactoryAiLadderRung,
	FactoryCallFactoryMode,
	FactoryPlacement,
	FactorySpec,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';

/** Named values a step reads (its declared `inputs`) and writes (its declared `outputs`). */
export type FactoryDataBag = Record<string, unknown>;

export type FactoryBranchStatus = 'passed' | 'failed' | 'cancelled';

/** One finished upstream branch as the join (or any dependent) sees it. */
export interface FactoryBranchView {
	key: string;
	stepId: string;
	index?: number;
	status: FactoryBranchStatus;
	output: FactoryDataBag;
	error?: string;
}

/** The clock every wait, timeout and receipt time goes through, so tests can fake it. */
export interface FactoryClock {
	now(): number;
	sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export interface FactoryGuardRequest {
	factory: string;
	step: FactoryStep;
	branchKey: string;
	attempt: number;
}

/** An optional admission hook may veto an attempt. It cannot provide outside adapters. */
export type FactoryGuardDecision = { allowed: true } | { allowed: false; reason: string };

/** The one hook every step attempt passes through. */
export interface FactoryStepGuard {
	enter(request: FactoryGuardRequest): FactoryGuardDecision | Promise<FactoryGuardDecision>;
}

export interface FactoryStepContext {
	runId: string;
	step: FactoryStep;
	branchKey: string;
	inputs: FactoryDataBag;
	item?: unknown;
	branchIndex?: number;
	branches: FactoryBranchView[];
	attempt: number;
	round: number;
	rung?: FactoryAiLadderRung;
	rungIndex?: number;
	feedback?: string;
	signal: AbortSignal;
	actions: FactoryActions;
	waitForEvent(name: string): Promise<unknown>;
}

/** What a step implementation gives back: its declared outputs and what it spent. */
export interface FactoryStepOutcome {
	/** Charge reported spend before failing this invocation and discarding its output. */
	failure?: string;
	output?: FactoryDataBag;
	costUsd?: number;
}

export type FactoryStepImplementation = (
	context: FactoryStepContext
) => FactoryStepOutcome | void | Promise<FactoryStepOutcome | void>;

/** A named exit check for a fix loop: true accepts the output, a string is the feedback for the next round. */
export type FactoryExitCheck = (output: FactoryDataBag) => true | string | Promise<true | string>;

export type FactoryReceiptResult = 'passed' | 'failed' | 'cancelled';

/** Record of one model ladder rung tried during an AI step execution. */
export interface FactoryRungAttemptRecord {
	rungIndex: number;
	model: string;
	effort: FactoryAiEffort;
	status: 'passed' | 'failed';
	costUsd: number;
	error?: string;
}

/** The durable record of one step branch; a resumed run reuses passed receipts with the same inputs hash. */
export interface FactoryRunStepReceipt {
	runId: string;
	factory: string;
	key: string;
	stepId: string;
	index?: number;
	inputsHash: string;
	output: FactoryDataBag;
	costUsd: number;
	attempts: number;
	passedRung?: FactoryAiLadderRung;
	passedRungIndex?: number;
	rungHistory?: FactoryRungAttemptRecord[];
	startedAt: number;
	finishedAt: number;
	durationMs: number;
	result: FactoryReceiptResult;
	error?: string;
}

export interface FactoryReceiptStore {
	read(runId: string): Promise<FactoryRunStepReceipt[]>;
	write(receipt: FactoryRunStepReceipt): Promise<void>;
}

/** Request passed to a sub-factory caller when executing a typed `call-factory` step. */
export interface FactorySubFactoryRequest {
	factory: string;
	flow?: string;
	modes?: FactoryCallFactoryMode[];
	budgetUsd?: number;
	inputs: FactoryDataBag;
	signal: AbortSignal;
}

export type FactorySubFactoryCaller = (
	request: FactorySubFactoryRequest
) => Promise<FactoryStepOutcome>;

export interface FactoryLineRunnerOptions {
	scriptedAi?: FactoryAiReplay;
	spec: FactorySpec;
	placements?: readonly FactoryPlacementAdapter[];
	steps: Record<string, FactoryStepImplementation>;
	callFactory?: FactorySubFactoryCaller;
	receipts?: FactoryReceiptStore;
	guard?: FactoryStepGuard;
	permissions?: FactoryPermissionOptions;
	clock?: FactoryClock;
	checks?: Record<string, FactoryExitCheck>;
	stepTimeoutMs?: Record<string, number>;
}

export interface FactoryRunRequest {
	runId: string;
	inputs?: FactoryDataBag;
}

export type FactoryRunStatus = 'passed' | 'failed' | 'cancelled';

export interface FactoryRunResult {
	runId: string;
	status: FactoryRunStatus;
	data: FactoryDataBag;
	receipts: FactoryRunStepReceipt[];
	spentUsd: number;
	error?: string;
}

export interface FactoryRunHandle {
	runId: string;
	result: Promise<FactoryRunResult>;
	readonly actionAudit: readonly FactoryActionAudit[];
	deliver(event: string, payload?: unknown): void;
	cancel(reason?: string): void;
}

export interface FactoryPlacementAdapter {
	readonly placement: FactoryPlacement;
	bind(runId: string): FactoryStepImplementation;
}

export type FactoryHostCall = Omit<FactoryStepContext, 'actions' | 'signal' | 'waitForEvent'> & {
	mode: 'native' | 'docker';
};

export interface FactoryHostReceipt extends Pick<FactoryStepOutcome, 'output' | 'costUsd'> {
	runId: string;
	branchKey: string;
	attempt: number;
	result: 'passed' | 'failed';
	error?: string;
}

export interface FactoryHostTransport {
	withLease(
		host: string,
		signal: AbortSignal,
		work: () => Promise<FactoryHostReceipt>
	): Promise<FactoryHostReceipt>;
	ssh(host: string, call: FactoryHostCall, signal: AbortSignal): Promise<FactoryHostReceipt>;
}
