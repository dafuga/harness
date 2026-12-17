// @harness-uid u_cldfllbqta
import type {
	TrackerHubJournalEntry,
	TrackerHubOperation,
	TrackerHubStore
} from './TrackerHubSyncService.types';

export type CloudFallbackMode = 'primary' | 'cloud-fallback';

export type CloudFallbackErrorCode =
	| 'primary-still-active'
	| 'missing-fence-proof'
	| 'stale-hub-epoch'
	| 'db-id-mismatch'
	| 'fallback-not-active'
	| 'lease-expired'
	| 'lease-revoked'
	| 'invalid-spoke-op';

export interface CloudFallbackState {
	readonly mode: CloudFallbackMode;
	readonly ownerNode: string;
	readonly primaryNode: string;
	readonly dbId: string;
	readonly epoch: number;
	readonly baseSeq: number;
	readonly queuedCount: number;
	readonly fencedAt: string | null;
	readonly preservedSpokeCursors: Readonly<Record<string, number>>;
}

export interface CloudFallbackActivationInput {
	readonly expectedEpoch: number;
	readonly dbId: string;
	readonly baseSeq: number;
	readonly primaryStopped: boolean;
	readonly primaryHeartbeatAgeMs?: number;
	readonly fenceRecorded: boolean;
	readonly preservedSpokeCursors?: Readonly<Record<string, number>>;
}

export interface CloudFallbackLease {
	readonly node: string;
	readonly expiresAt: number;
	readonly revoked: boolean;
}

export interface CloudFallbackPullResult {
	readonly ops: readonly TrackerHubJournalEntry[];
	readonly last: number;
	readonly max: number;
	readonly dbId: string;
	readonly epoch: number;
	readonly mode: CloudFallbackMode;
}

export interface CloudFallbackPushResult {
	readonly applied: number;
	readonly skippedDuplicates: number;
	readonly last: number;
	readonly epoch: number;
	readonly dbId: string;
}

export interface CloudFallbackReconcileResult {
	readonly applied: number;
	readonly skippedDuplicates: number;
	readonly reconciledOps: number;
	readonly nextEpoch: number;
	readonly baseSeq: number;
}

export interface CloudFallbackStore {
	readState(): CloudFallbackState;
	writeState(next: CloudFallbackState): void;
	mirrorPrimaryOps(entries: readonly TrackerHubJournalEntry[]): void;
	readMirrorAndQueue(since: number, limit: number): readonly TrackerHubJournalEntry[];
	maxSeq(): number;
	appendFallbackOps(operations: readonly TrackerHubOperation[]): {
		applied: number;
		skippedDuplicates: number;
		last: number;
	};
	queuedFallbackOps(): readonly TrackerHubOperation[];
	clearFallbackQueue(): void;
}

export interface CloudFallbackQueueOptions {
	readonly store: CloudFallbackStore;
	readonly offlineGraceMs?: number;
	readonly now?: () => number;
}

export type ReconcilablePrimaryStore = Pick<TrackerHubStore, 'dbId' | 'maxSeq' | 'applyOps'>;
