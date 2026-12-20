/** Verified evidence kinds accepted when advancing a comment to a new app/prototype version. */
export type CommentEvidenceKind = 'commit' | 'build' | 'release' | 'run' | 'prototype';

/** Progress steps matching the canonical Compare prototype step list. */
export type CommentProgressStage = 'sent' | 'working' | 'version-ready' | 'shown-in-compare';

/** Lifecycle states returned by the signed Tracker owner relay for a comment task. */
export type CommentRelayStatus =
	| 'queued'
	| 'working'
	| 'updated'
	| 'answered'
	| 'refused'
	| 'unconfirmed';

/** Server-verified evidence binding a produced version to the exact comment task and revision. */
export interface CommentVersionEvidence {
	kind: CommentEvidenceKind;
	ref: string;
	verifiedAt: string;
	verified: true;
	version: string;
	taskId: string;
	projectId: string;
	commentId: string;
	revision: string;
}

/** Verified receipt returned by the trusted Tracker work intake owner endpoint. */
export interface CommentTaskReceipt {
	receiptId: string;
	taskId: string;
	idempotencyKey: string;
	projectId: string;
	commentId: string;
	revision: string;
	state: CommentRelayStatus;
	replayed: boolean;
	recordedAt: string;
	compareVersion?: string;
	version?: string;
	evidence?: CommentVersionEvidence;
	reason?: string;
}

/** Strict allowlist payload sent to Tracker; never carries arbitrary commands or overrides. */
export interface CommentTaskRelayPayload {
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

/** Parsed JSON configuration for the signed Tracker comments owner gateway. */
export interface CommentsGatewayConfig {
	origin: string;
	node: string;
	key: string;
	access?: { id: string; secret: string };
}

/** Runtime dependencies for signing and sending owner-scoped comment relay requests. */
export interface CommentsRelayDeps {
	gateway: CommentsGatewayConfig | null;
	fetcher: typeof fetch;
	now: number;
}

/** Expected scope values verified against a Tracker relay receipt or evidence object. */
export interface ExpectedCommentReceipt {
	idempotencyKey: string;
	projectId: string;
	commentId: string;
	revision: string;
	taskId?: string;
}

/** Error codes produced by the signed Tracker comments relay layer. */
export type CommentsRelayErrorCode =
	| 'TRACKER_UNAVAILABLE'
	| 'RECEIPT_INVALID'
	| 'EVIDENCE_REQUIRED'
	| 'RELAY_REFUSED'
	| 'RELAY_UNCONFIRMED';

export type CommentsRelayOutcome =
	| { ok: true; receipt: CommentTaskReceipt }
	| {
			ok: false;
			code: CommentsRelayErrorCode;
			message: string;
			status: number;
			receipt?: CommentTaskReceipt;
	  };
