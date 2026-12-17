// @harness-uid u_cldfllbqta
import type {
	CloudFallbackActivationInput,
	CloudFallbackLease,
	CloudFallbackPullResult,
	CloudFallbackPushResult,
	CloudFallbackQueueOptions,
	CloudFallbackReconcileResult,
	CloudFallbackState,
	ReconcilablePrimaryStore
} from './CloudFallbackQueueService.types';
import type { TrackerHubOperation } from './TrackerHubSyncService.types';
import { CloudFallbackFenceError } from './cloud-fallback-queue/CloudFallbackFenceError';
import {
	assertActiveCloudLease,
	assertCanActivateFallback,
	assertCanReconcilePrimary
} from './cloud-fallback-queue/assertFallbackRules';
import { validateSpokeOps } from './cloud-fallback-queue/validateSpokeOps';

const defaultOfflineGraceMs = 5 * 60_000;
const maxPullLimit = 5000;

/**
 * Coordinates the cloud-reachable Tracker fallback queue and monotonic split-brain fence
 * so a cloud spoke (`claude-cloud`) can work while the primary Mac hub is offline and
 * reconcile cleanly when it wakes.
 */
export class CloudFallbackQueueService {
	private readonly offlineGraceMs: number;
	private readonly now: () => number;

	constructor(private readonly options: CloudFallbackQueueOptions) {
		this.offlineGraceMs = options.offlineGraceMs ?? defaultOfflineGraceMs;
		this.now = options.now ?? (() => Date.now());
	}

	state(): CloudFallbackState {
		return this.options.store.readState();
	}

	activateFallback(input: CloudFallbackActivationInput): CloudFallbackState {
		const current = this.options.store.readState();
		assertCanActivateFallback(current, input, this.offlineGraceMs);
		const next: CloudFallbackState = {
			...current,
			mode: 'cloud-fallback',
			ownerNode: 'cloud-hub',
			epoch: current.epoch + 1,
			baseSeq: Math.max(current.baseSeq, input.baseSeq),
			fencedAt: new Date(this.now()).toISOString(),
			preservedSpokeCursors: { ...(input.preservedSpokeCursors ?? {}) }
		};
		this.options.store.writeState(next);
		return next;
	}

	assertPrimaryCanWrite(epoch: number): void {
		const current = this.options.store.readState();
		if (current.mode !== 'primary' || epoch !== current.epoch) {
			throw new CloudFallbackFenceError(
				409,
				'stale-hub-epoch',
				`primary hub epoch ${epoch} is fenced; reconcile epoch ${current.epoch} first`
			);
		}
	}

	pullForSpoke(lease: CloudFallbackLease, since = 0, limit = 1000): CloudFallbackPullResult {
		assertActiveCloudLease(lease, this.now());
		const current = this.options.store.readState();
		const bounded = Math.max(1, Math.min(limit, maxPullLimit));
		const ops = this.options.store.readMirrorAndQueue(Math.max(0, since), bounded);
		const max = this.options.store.maxSeq();
		return {
			ops,
			last: ops.at(-1)?.seq ?? Math.min(Math.max(0, since), max),
			max,
			dbId: current.dbId,
			epoch: current.epoch,
			mode: current.mode
		};
	}

	pushFromSpoke(
		lease: CloudFallbackLease,
		operations: readonly TrackerHubOperation[]
	): CloudFallbackPushResult {
		assertActiveCloudLease(lease, this.now());
		const current = this.options.store.readState();
		if (current.mode !== 'cloud-fallback') {
			throw new CloudFallbackFenceError(
				409,
				'fallback-not-active',
				'cloud fallback queue is not active'
			);
		}
		validateSpokeOps(operations, lease.node);
		const result = this.options.store.appendFallbackOps(operations);
		this.options.store.writeState({
			...current,
			queuedCount: this.options.store.queuedFallbackOps().length
		});
		return { ...result, epoch: current.epoch, dbId: current.dbId };
	}

	reconcilePrimary(
		primaryStore: ReconcilablePrimaryStore,
		expectedEpoch: number
	): CloudFallbackReconcileResult {
		const current = this.options.store.readState();
		assertCanReconcilePrimary(current, primaryStore.dbId, expectedEpoch);
		const queued = this.options.store.queuedFallbackOps();
		const applied = primaryStore.applyOps(queued);
		this.options.store.clearFallbackQueue();
		const baseSeq = primaryStore.maxSeq();
		const nextEpoch = current.epoch + 1;
		this.options.store.writeState({
			...current,
			mode: 'primary',
			ownerNode: current.primaryNode,
			epoch: nextEpoch,
			baseSeq,
			queuedCount: 0,
			fencedAt: null
		});
		return {
			applied,
			skippedDuplicates: queued.length - applied,
			reconciledOps: queued.length,
			nextEpoch,
			baseSeq
		};
	}
}
