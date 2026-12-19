// @harness-uid u_sbz3zzk4fx
import type { CheckQueue } from './checkQueue';
import type { CandidateTree, CheckResult } from './sharedCheck.types';
import type { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import type { IsolatedResult } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CheckObservation } from './sharedCheck.types';

export type CheckOutcome = Omit<CheckResult, 'batch'>;

export type CheckAttempt = IsolatedResult & Pick<CheckObservation, 'shardLogs' | 'timeoutRetry'>;

export interface CheckFailure {
	detail: string;
	kind?: CheckResult['failureKind'];
}

export interface CheckSnapshot {
	candidate: CandidateTree;
	directory: string;
	queue: Pick<CheckQueue, 'home'>;
	signal: AbortSignal;
	env: Record<string, string | undefined>;
	resources: ResourceQueueService;
	beforeStart: () => Promise<void>;
	waitTimeoutMs?: number;
}
