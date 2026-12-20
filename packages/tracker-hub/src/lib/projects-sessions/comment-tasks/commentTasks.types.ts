/** Verified evidence kinds accepted for version-ready progression. */
export type CommentTaskEvidenceKind = 'commit' | 'build' | 'release' | 'run' | 'prototype';

/** Lifecycle states matching CommentsServerFactory.relay.types.ts. */
export type CommentTaskRelayState =
	| 'queued'
	| 'working'
	| 'updated'
	| 'answered'
	| 'refused'
	| 'unconfirmed';

/** Strict verified evidence bound to the exact task and immutable comment scope. */
export interface CommentTaskEvidence {
	kind: CommentTaskEvidenceKind;
	ref: string;
	verifiedAt: string;
	verified: true;
	version: string;
	taskId: string;
	projectId: string;
	commentId: string;
	revision: string;
}

/** Strict receipt matching z.strictObject receiptSchema in CommentsServerFactory.relay.ts. */
export interface CommentTaskReceipt {
	receiptId: string;
	taskId: string;
	idempotencyKey: string;
	projectId: string;
	commentId: string;
	revision: string;
	state: CommentTaskRelayState;
	replayed: boolean;
	recordedAt: string;
	compareVersion?: string;
	version?: string;
	evidence?: CommentTaskEvidence;
	reason?: string;
}

/** Validated strict allowlist payload accepted on POST /sync/owner/comment-tasks. */
export interface CommentTaskIntentInput {
	kind: 'comment-task-intent';
	idempotencyKey: string;
	projectId: string;
	commentId: string;
	partId: string;
	pageId: string;
	versionId: string;
	revision: string;
	requesterId: string;
	agentId: string;
	title: string;
	summary: string;
	compareVersion?: string;
}

/** Validated query parameters accepted on GET /sync/owner/comment-tasks. */
export interface CommentTaskLookupQuery {
	projectId: string;
	idempotencyKey: string;
}

/** Result wrapper returned by comment-task validation helpers. */
export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Stored receipt row binding an idempotency key to immutable comment/task references. */
export type StoredCommentTaskReceipt = {
	idempotency_key: string;
	project_id: string;
	tracker_project: string;
	comment_id: string;
	revision: string;
	part_id: string;
	page_id: string;
	version_id: string;
	requester_id: string;
	agent_id: string;
	compare_version: string | null;
	payload_hash: string;
	receipt_id: string;
	task_id: string;
	recorded_at: string;
};

/** Dependencies required to execute comment-task intake and readback inside the DO. */
export interface CommentTasksDeps {
	storage: DurableObjectStorage;
	hubNode: string;
	isRevoked: (fingerprint: string) => boolean;
	onOpApplied?: () => void;
	now?: () => number;
}

/** Outcome of durable idempotent task creation. */
export type CommentTaskCreateResult =
	| { status: 202 | 200; receipt: CommentTaskReceipt }
	| { status: 409; error: string };
