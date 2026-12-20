import type {
	CommentProgressStage,
	CommentTaskReceipt,
	CommentVersionEvidence
} from './CommentsServerFactory.relay.types';

/** Error codes declared by the approved CommentsServerFactory contract. */
export type CommentsServerErrorCode =
	| 'PROJECT_FORBIDDEN'
	| 'SCOPE_UNAUTHORIZED'
	| 'REVISION_CONFLICT'
	| 'NO_AGENT_FREE'
	| 'AGENT_RESOLVE_FORBIDDEN';

export type CommentServerStatus = 'waiting' | 'working' | 'updated' | 'answered' | 'resolved';
export type CommentActorKind = 'person' | 'agent';

export type CommentsServerResult<T> =
	| { ok: true; data: T }
	| {
			ok: false;
			code: CommentsServerErrorCode;
			message: string;
			status?: CommentServerStatus;
	  };

export interface CommentServerRequester {
	id: string;
	kind?: CommentActorKind;
	roles?: readonly string[];
	allowedHosts?: readonly string[];
}

export interface CommentProjectAgentRecord {
	id: string;
	projectId: string;
	available: boolean;
	forbidden?: boolean;
}

export interface CommentProjectRecord {
	id: string;
	ownerId: string;
	memberIds: readonly string[];
	allowedHosts?: readonly string[];
	revision: string;
	agents?: readonly CommentProjectAgentRecord[];
	agentResolveForbidden?: boolean;
}

export interface CommentSelection {
	partId?: string;
	pageId?: string;
	versionId?: string;
	host?: string;
	expectedRevision?: string;
	write?: boolean;
	commentIds?: readonly string[];
}

export interface CheckScopedAccessInput {
	requester: CommentServerRequester | null | undefined;
	project: CommentProjectRecord | null | undefined;
	selection: CommentSelection;
}

export interface CommentsScopedAccess {
	authorized: true;
	requesterId: string;
	actorKind: CommentActorKind;
	projectId: string;
	host: string | null;
	revision: string;
	expectedRevision: string | null;
	write: boolean;
}

export interface StoredCommentReply {
	id: string;
	commentId: string;
	projectId: string;
	partId: string;
	pageId: string;
	versionId: string;
	authorId: string;
	authorKind: CommentActorKind;
	body: string;
	visible: boolean;
	createdAt: string;
}

export interface StoredCommentRecord {
	id: string;
	projectId: string;
	partId: string;
	pageId: string;
	versionId: string;
	authorId: string;
	authorKind?: CommentActorKind;
	title?: string;
	body: string;
	files?: readonly { name: string; contentRef: string }[];
	revision: string;
	status: CommentServerStatus;
	visible: boolean;
	createdAt: string;
	sequence?: number;
	replies?: readonly StoredCommentReply[];
	taskReceipt?: CommentTaskReceipt;
	updatedVersion?: string;
	verifiedEvidence?: CommentVersionEvidence;
	progressStage?: CommentProgressStage;
}

export interface ProjectCommentsInput {
	scopedAccess: CommentsScopedAccess | { authorized: false } | null | undefined;
	comments: readonly StoredCommentRecord[];
	selection: Pick<CommentSelection, 'partId' | 'pageId' | 'versionId'>;
}

export interface ProjectedCommentsResult {
	comments: readonly Omit<StoredCommentRecord, 'replies'>[];
	replies: readonly StoredCommentReply[];
}

export interface TaskIntentItem {
	id: string;
	idempotencyKey: string;
	kind: 'make-task-intent';
	factory: 'TasksServerFactory';
	projectId: string;
	commentId: string;
	partId: string;
	pageId: string;
	versionId: string;
	requesterId: string;
	revision: string;
	order: number;
	title: string;
	body: string;
	typedIntentOnly: true;
	liveCall: false;
}

export interface AgentWakeIntentItem {
	id: string;
	idempotencyKey: string;
	kind: 'agent-wake-intent';
	projectId: string;
	agentId: string;
	taskIntentId: string;
	commentId: string;
	partId: string;
	revision: string;
	order: number;
	typedIntentOnly: true;
	liveCall: false;
}

export interface CommentTaskBundle {
	idempotencyKey: string;
	projectId: string;
	revision: string;
	agentId: string;
	commentIds: readonly string[];
	taskIntents: readonly TaskIntentItem[];
	agentWakeIntents: readonly AgentWakeIntentItem[];
	replayed: boolean;
	typedIntentOnly: true;
	liveCall: false;
}

export interface MakeTaskIntentInput {
	scopedAccess: CommentsScopedAccess;
	project: CommentProjectRecord;
	selection: CommentSelection;
	comments: readonly StoredCommentRecord[];
	idempotencyKey?: string;
	existingBundles?: Readonly<Record<string, CommentTaskBundle>>;
}

export interface ApplyStatusIntentInput {
	scopedAccess: CommentsScopedAccess;
	comment: StoredCommentRecord;
	replies?: readonly StoredCommentReply[];
	desiredStatus?: CommentServerStatus;
	expectedRevision?: string;
	noAgentFree?: boolean;
	updatedVersion?: string;
	verifiedEvidence?: CommentVersionEvidence;
	taskReceipt?: CommentTaskReceipt;
}

export interface AppliedCommentStatus {
	commentId: string;
	status: CommentServerStatus;
	previousStatus: CommentServerStatus;
	changed: boolean;
	by: CommentActorKind;
	revision: string;
}
