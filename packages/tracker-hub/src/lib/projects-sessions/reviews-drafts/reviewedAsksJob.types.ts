import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import type { TrackerJobFence } from './jobFence.types';

export type ChiefReviewMode = 'approved' | 'review' | 'chief-only';

export interface ChiefReviewRecord {
	mode: ChiefReviewMode;
	generation: string;
	at: string;
	actor?: string | null;
	fields: Readonly<Record<string, unknown>>;
}

export interface RejectedAskReview {
	itemId: string;
	reason:
		| 'unreviewed'
		| 'held-review'
		| 'held-chief-only'
		| 'invalid-review'
		| 'changed'
		| 'duplicate';
}

export interface PublishedAskReview {
	itemId: string;
	generation: string;
	opId: string;
	hlc: string;
}

export interface ReviewedAsksTickResult {
	skipped?: 'quiet-hours' | 'fence-denied';
	nextWindowAt?: number;
	generation?: number;
	published: readonly PublishedAskReview[];
	rejected: readonly RejectedAskReview[];
}

export interface ReviewedAsksDeps {
	sql: SqlStorage;
	store: TrackerHubStore;
	fence: TrackerJobFence;
	now: () => number;
	holder: string;
	owner?: 'worker' | 'mac';
}

export interface ItemRow {
	id: string;
	state: string;
	clocks: string;
	[key: string]: SqlStorageValue;
}

export interface ReviewCandidate {
	itemId: string;
	rawReview: string;
	review: ChiefReviewRecord;
	clocks: Readonly<Record<string, string>>;
}
