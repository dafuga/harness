/** Error codes declared by the approved CommentsFactory contract. */
export type CommentsFactoryErrorCode =
	| 'MICROPHONE_NOT_ALLOWED'
	| 'PICKED_PART_GONE'
	| 'AGENT_CANNOT_MAKE_CHANGE';

export type CommentTargetResolution = 'design-version' | 'environment-app-version';
export type CommentAnchorKind = 'part' | 'page';
export type CommentThreadStatus =
	| 'unsent'
	| 'waiting'
	| 'open'
	| 'working'
	| 'updated'
	| 'answered'
	| 'resolved';

export interface CommentAttachment {
	id: string;
	name: string;
	uri?: string;
	mimeType?: string;
	kind?: 'photo' | 'file';
}

export interface CommentPickedPartInput {
	id: string;
	name?: string;
	pageId?: string;
	type?: string;
	status?: string;
	exists?: boolean;
	gone?: boolean;
	revision?: string | number;
}

export interface CommentTargetVersionInput {
	designVersion?: string;
	environment?: string;
	appVersion?: string;
	revision?: string | number;
}

export interface CommentProjectScopeInput {
	projectId: string;
	authorized: boolean;
	host?: string | null;
	allowedHosts?: readonly string[];
	expectedRevision?: string | number | null;
}

export interface ScopeCommentTargetInput {
	pickedPart: CommentPickedPartInput | null | undefined;
	target: CommentTargetVersionInput | null | undefined;
	scope: CommentProjectScopeInput | null | undefined;
	microphoneAllowed?: boolean;
	idempotencyKey?: string | null;
}

export interface CommentScopedTarget {
	id: string;
	partId: string;
	pageId: string | null;
	name: string;
	resolution: CommentTargetResolution;
	designVersion: string | null;
	environment: string | null;
	appVersion: string | null;
	projectId: string;
	host: string | null;
	revision: string | null;
	authorized: true;
	anchoredTo: CommentAnchorKind;
	fallbackReason: CommentsFactoryErrorCode | null;
	idempotencyKey: string | null;
}

export interface CommentDraftInput {
	text?: string;
	photos?: readonly CommentAttachment[];
	files?: readonly CommentAttachment[];
	microphoneAllowed?: boolean;
}

export interface CommentThreadInput {
	id: string;
	projectId?: string;
	partId?: string;
	pageId?: string | null;
	title?: string;
	text: string;
	photos?: readonly CommentAttachment[];
	files?: readonly CommentAttachment[];
	status?: CommentThreadStatus;
	sent?: boolean;
	localOnly?: boolean;
	storedOnDevice?: boolean;
	agentCanMakeChange?: boolean;
	reason?: string;
}

export interface CommentThread {
	id: string;
	projectId: string;
	partId: string;
	pageId: string | null;
	title: string;
	text: string;
	photos: readonly CommentAttachment[];
	files: readonly CommentAttachment[];
	status: CommentThreadStatus;
	sent: boolean;
	localOnly: boolean;
	storedOnDevice: boolean;
	agentCanMakeChange: boolean;
	reason: string;
}

export interface CommentMarker {
	id: string;
	threadId: string;
	partId: string;
	pageId: string | null;
	anchoredTo: CommentAnchorKind;
	designVersion: string | null;
	environment: string | null;
	appVersion: string | null;
	revision: string | null;
	label: string;
	status: CommentThreadStatus;
	sent: boolean;
	localOnly: boolean;
}

export interface CommentMarkerInput {
	id: string;
	threadId: string;
	partId?: string;
	pageId?: string | null;
	picked?: boolean;
	exists?: boolean;
	label?: string;
}

export interface CommentTaskInput {
	id: string;
	sourceThreadId?: string;
	title: string;
	status?: string;
	waitingFor?: string;
	reason?: string;
}

export interface WaitingWorkItem {
	id: string;
	kind: 'task' | 'thread';
	title: string;
	reason: string;
	status: 'waiting-for-you';
	sourceThreadId?: string;
}

export interface ProjectCommentThreadInput {
	scopedTarget: CommentScopedTarget | null | undefined;
	draft?: CommentDraftInput | null;
	comments: readonly CommentThreadInput[];
}

export interface ProjectCommentThreadResult {
	commentThreads: readonly CommentThread[];
	markers: readonly CommentMarker[];
	unsentOnDevice: CommentThread | null;
	openKeyboard: boolean;
}

export interface ProjectWaitingWorkInput {
	commentThreads: readonly Pick<
		CommentThread,
		'id' | 'title' | 'text' | 'status' | 'agentCanMakeChange' | 'reason'
	>[];
	markers: readonly CommentMarkerInput[];
	tasksMadeFromThem: readonly CommentTaskInput[];
	strict?: boolean;
}

export interface ProjectCommentsViewInput extends ScopeCommentTargetInput {
	draft?: CommentDraftInput | null;
	comments: readonly CommentThreadInput[];
	tasksMadeFromThem?: readonly CommentTaskInput[];
}

export interface CommentsViewProjection {
	scopedTarget: CommentScopedTarget;
	commentThreads: readonly CommentThread[];
	markers: readonly CommentMarker[];
	whatWaitsForYou: readonly WaitingWorkItem[];
	unsentOnDevice: CommentThread | null;
	openKeyboard: boolean;
}
