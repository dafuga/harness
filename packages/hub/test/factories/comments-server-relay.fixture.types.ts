import type { CommentTaskReceipt } from '../../src/lib/factories/CommentsServerFactory.relay.types';

/** Mutable in-memory state held by the signed Tracker owner relay test fixture. */
export interface FixtureState {
	receipts: Map<string, CommentTaskReceipt>;
	postBodies: Record<string, unknown>[];
	postCount: number;
	getCount: number;
	nextPostFailure: number | null;
}
