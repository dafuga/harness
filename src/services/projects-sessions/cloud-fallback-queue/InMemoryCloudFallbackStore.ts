// @harness-uid u_cldfllbqta
import type { CloudFallbackState, CloudFallbackStore } from '../CloudFallbackQueueService.types';
import type { TrackerHubJournalEntry, TrackerHubOperation } from '../TrackerHubSyncService.types';

/** Deterministic in-memory store for mock-mode cloud fallback queue and failover testing. */
export class InMemoryCloudFallbackStore implements CloudFallbackStore {
	private currentState: CloudFallbackState;
	private readonly mirrored = new Map<string, TrackerHubJournalEntry>();
	private readonly queued: TrackerHubJournalEntry[] = [];
	private readonly seenOpIds = new Set<string>();
	private highestSeq = 0;

	constructor(initial: { primaryNode: string; dbId: string; baseSeq?: number }) {
		const baseSeq = initial.baseSeq ?? 0;
		this.highestSeq = baseSeq;
		this.currentState = {
			mode: 'primary',
			ownerNode: initial.primaryNode,
			primaryNode: initial.primaryNode,
			dbId: initial.dbId,
			epoch: 1,
			baseSeq,
			queuedCount: 0,
			fencedAt: null,
			preservedSpokeCursors: {}
		};
	}

	readState(): CloudFallbackState {
		return this.currentState;
	}

	writeState(next: CloudFallbackState): void {
		this.currentState = next;
	}

	mirrorPrimaryOps(entries: readonly TrackerHubJournalEntry[]): void {
		for (const entry of entries) {
			if (this.seenOpIds.has(entry.op_id)) continue;
			this.seenOpIds.add(entry.op_id);
			this.mirrored.set(entry.op_id, entry);
			if (entry.seq > this.highestSeq) this.highestSeq = entry.seq;
		}
	}

	readMirrorAndQueue(since: number, limit: number): readonly TrackerHubJournalEntry[] {
		const combined = [...this.mirrored.values(), ...this.queued].sort((a, b) => a.seq - b.seq);
		return combined.filter((entry) => entry.seq > since).slice(0, limit);
	}

	maxSeq(): number {
		return this.highestSeq;
	}

	appendFallbackOps(operations: readonly TrackerHubOperation[]) {
		let applied = 0;
		let skippedDuplicates = 0;
		for (const op of operations) {
			if (this.seenOpIds.has(op.op_id)) {
				skippedDuplicates += 1;
				continue;
			}
			this.seenOpIds.add(op.op_id);
			this.highestSeq += 1;
			this.queued.push({ ...op, seq: this.highestSeq });
			applied += 1;
		}
		return { applied, skippedDuplicates, last: this.highestSeq };
	}

	queuedFallbackOps(): readonly TrackerHubOperation[] {
		return this.queued.map(({ seq: _seq, ...op }) => op);
	}

	clearFallbackQueue(): void {
		for (const entry of this.queued) this.mirrored.set(entry.op_id, entry);
		this.queued.length = 0;
	}
}
