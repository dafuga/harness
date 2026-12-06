// @harness-uid u_sbz3zzk4fx
import type { CheckQueue } from './checkQueue';
import type { CandidateTree, CheckObservation, CheckResult } from './sharedCheck.types';
import type { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';

export type CheckOutcome = Omit<CheckResult, 'batch'>;

export type OutcomeFinish = (
	status: CheckOutcome['status'],
	checks: CheckObservation[],
	detail?: string
) => CheckOutcome;

export interface CheckExecutionOptions {
	signal: AbortSignal;
	readOnly?: boolean;
	primaryWorker?: boolean;
}

export interface CheckSnapshot {
	candidate: CandidateTree;
	directory: string;
	queue: CheckQueue;
	signal: AbortSignal;
	env: Record<string, string | undefined>;
	resources: ResourceQueueService;
	beforeStart: () => Promise<void>;
	waitTimeoutMs?: number;
}
