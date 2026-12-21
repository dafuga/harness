// @harness-uid u_rzpjc6wqqy
import type { TrackerProviderSelection } from '../../utils/agents-providers/parseTrackerModelSpec.types';

import type { TrackerRunReceipt } from './tracker-dispatcher-service/runReceipt.types';
import type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchCosAlert
} from './tracker-dispatcher-service/capabilityPreflight.types';
import type {
	TrackerDispatchItem,
	TrackerLaunchIntent,
	TrackerLaunchOptions,
	TrackerLaunchPick,
	TrackerLaunchRung,
	TrackerLaunchSource,
	TrackerRetryAttempt
} from './TrackerDispatchItem.types';
export type {
	TrackerCapabilityPreflightFailure,
	TrackerDispatchCosAlert
} from './tracker-dispatcher-service/capabilityPreflight.types';
export type {
	TrackerDispatchEvent,
	TrackerReceiptUsage,
	TrackerRunReceipt,
	TrackerSessionEvidence,
	TrackerStartupPhase
} from './tracker-dispatcher-service/runReceipt.types';
export type {
	TrackerDispatchItem,
	TrackerDispatchItemModel,
	TrackerDispatchOutcome,
	TrackerItemStatus,
	TrackerLaunchIntent,
	TrackerLaunchOptions,
	TrackerLaunchPick,
	TrackerLaunchRung,
	TrackerLaunchSource,
	TrackerRetryAttempt
} from './TrackerDispatchItem.types';

/** The service calls these synchronous decisions within the store transaction. */
export interface TrackerDispatchPolicy {
	node: string;
	hub?: boolean;
	enabled?: boolean;
	recoverDroppedSessions?: boolean;
	/** Live operator setting for unattended launches. Explicit launches use the host safety setting. */
	automaticEnabled?(): boolean;
	allowDelegatedAdapterDue?: boolean;
	timezone: string;
	now(): number;
	/** Resolve custom aliases and known nodes. Built-in fleet aliases are resolved locally. */
	resolveHost?(computer: string): string | null;
	chooseHost(
		item: TrackerDispatchItem,
		scope: { source: TrackerLaunchSource; requestedNode: string | null }
	): { node: string | null; why: string };
	/** Whether the requesting computer has an approved execution directory. */
	localRepoAvailable?(item: TrackerDispatchItem): boolean;
	opsWorkdirAvailable?(item: TrackerDispatchItem): boolean;
	/** A null rung allows capacity to be checked for an invalid model request. */
	admit(
		item: TrackerDispatchItem,
		intent: TrackerLaunchIntent,
		rung: TrackerLaunchRung | null
	): string | null;
	/** Verify required read-only input and host capabilities before dispatch or provider fallback. */
	preflightCapabilities?(
		item: TrackerDispatchItem,
		target: { node: string; rung: TrackerLaunchRung | null }
	): TrackerCapabilityPreflightFailure | null;
	/** Why this computer may not start the provider now. */
	providerHold?(cli: string, model?: string): string | null;
	pickModel(item: TrackerDispatchItem, target?: string): TrackerLaunchPick | { error: string };
	/** The item's task type, recorded on each run for analytics. */
	taskType?(item: TrackerDispatchItem): string;
	retryModel(item: TrackerDispatchItem, run: TrackerRetryAttempt): TrackerLaunchRung | null;
	/** A map fallback is bounded independently of generic dispatcher or watchdog retries. */
	mapFallback?(
		item: TrackerDispatchItem,
		run: TrackerRunReceipt
	): TrackerLaunchPick | null | undefined;
	/** The replacement for an earlier choice the operator's provider preference now rules out. */
	redirectPick?(
		item: TrackerDispatchItem,
		rung: Pick<TrackerLaunchRung, 'cli' | 'model' | 'effort'>
	): TrackerLaunchPick | null;
	maxRetries?: number;
	maxRunMinutes?: number;
	stallMinutes?: number;
	defaultEtaMinutes?: number;
	dueIntervalMs?: number;
}

export interface TrackerDuePolicy {
	enabled: boolean;
	paused: boolean;
	localDue?: boolean;
	hubAllowsLocal?: boolean;
	adapterDue?: boolean;
}

export interface TrackerDueGrant {
	token: string;
	node: string;
	decision: 'granted' | 'denied' | 'unreachable';
}

export interface TrackerDispatchSnapshot {
	item: TrackerDispatchItem | null;
	/** Include all claims for this item, including imported peers and completed attempts. */
	runs: readonly TrackerRunReceipt[];
	/** Allocate atomically across all items for the local node. */
	nextRunId: number;
	/** A trusted session index matched live or recently active work without a run receipt. */
	openSession?: boolean;
	/** Managed session keys from the runner, including sessions for finished receipts. */
	activeSessionKeys?: readonly string[];
	due?: TrackerDuePolicy;
	lastDueStartAt?: number;
}

export interface TrackerDispatchWrites {
	item?: Partial<Omit<TrackerDispatchItem, 'id'>> & { appendNote?: string };
	runs?: readonly TrackerRunReceipt[];
	lastDueStartAt?: number;
	/** A run abandoned by a launch failure, rather than a cancellation, which is announced. */
	failedRunId?: number;
	/** The watchdog will report the incident if it cannot recover the ended session. */
	recoveryPending?: boolean;
	/** One deduplicated owner/CoS handoff alert recorded atomically with the dispatch decision. */
	cosAlert?: TrackerDispatchCosAlert;
}

export type TrackerDispatchResult =
	| { status: 'requested' | 'existing'; intent: TrackerLaunchIntent }
	| { status: 'held' | 'conflict' | 'ignored'; reason: string }
	| { status: 'start'; run: TrackerRunReceipt; key: string; selection: TrackerProviderSelection }
	| { status: 'recorded'; run: TrackerRunReceipt; retry?: TrackerRunReceipt };

export interface TrackerDispatchDecision {
	result: TrackerDispatchResult;
	writes?: TrackerDispatchWrites;
}

export interface TrackerDispatchStore {
	/**
	 * Read the current item, policy and receipts and commit all writes as one serializable change.
	 * Return the result only after commit. Enforce uniqueness of (item, token, attempt) across
	 * claimants with an authoritative store or exclusive token ownership. A rolled-back
	 * decision must never release a start instruction. After losing a committed reservation,
	 * reconcile by its runner key before reporting a confirmed startup failure.
	 */
	update(
		itemId: string,
		decide: (snapshot: TrackerDispatchSnapshot) => TrackerDispatchDecision
	): Promise<TrackerDispatchResult>;
}

export type TrackerLaunchRequest =
	| {
			source: 'manual';
			token: string;
			options?: TrackerLaunchOptions;
	  }
	| { source: 'automatic'; token: string; unchangedSince: number }
	| { source: 'due'; token: string }
	| { source: 'recovery'; token: string; expectedAuto: string | null; rung?: TrackerLaunchRung };

export interface TrackerAttemptVersion {
	id: number;
	revision: number;
}
