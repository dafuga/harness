// @harness-uid u_sbz3zzk4fx
import type { CheckQueue } from './checkQueue';
import type { CandidateTree, CheckResult } from './sharedCheck.types';
import type { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import type { IsolatedResult } from '../../src/utils/reports-media/run-isolated/runIsolated';
import type { CheckObservation, CheckPlan, SharedCheck } from './sharedCheck.types';

export type CheckOutcome = Omit<CheckResult, 'batch'>;

export type CheckAttempt = IsolatedResult & Pick<CheckObservation, 'shardLogs' | 'timeoutRetry'>;

export interface CheckFailure {
	detail: string;
	kind?: CheckResult['failureKind'];
	check?: SharedCheck;
	log?: string;
}

export interface ConfirmBaseFailureInput {
	queue: Pick<CheckQueue, 'home' | 'cached' | 'cache'>;
	candidate: CandidateTree;
	plan: CheckPlan;
	failed?: CheckFailure;
	signal: AbortSignal;
	now?: () => number;
	runOnBase?: (baseCandidate: CandidateTree, check: SharedCheck) => Promise<CheckAttempt>;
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
