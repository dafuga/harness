import type {
	CommentsRelayDeps,
	CommentTaskReceipt
} from '../../../../../lib/factories/CommentsServerFactory.relay.types';
import type {
	CommentActorKind,
	CommentProjectRecord,
	CommentTaskBundle,
	StoredCommentRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import type { SessionRecord } from '../../../../../models/accounts-access/HubAuthStore.types';

export type CommentsRouteAction = 'list' | 'create' | 'reply' | 'resolve';

export interface CommentsRouteStore {
	getProject(projectId: string): Promise<CommentProjectRecord | null>;
	listComments(projectId: string): Promise<readonly StoredCommentRecord[]>;
	createOnce?(
		comment: StoredCommentRecord,
		bundle: CommentTaskBundle
	): Promise<{ comment: StoredCommentRecord; bundle: CommentTaskBundle }>;
	getBundle?(key: string): Promise<CommentTaskBundle | null>;
	saveBundle?(bundle: CommentTaskBundle): Promise<void>;
	saveComment?(comment: StoredCommentRecord): Promise<void>;
	getReceipt?(key: string): Promise<CommentTaskReceipt | null>;
	saveReceipt?(receipt: CommentTaskReceipt): Promise<void>;
}

export interface CommentsSessionResolver {
	resolve(request: Request): Promise<SessionRecord | null>;
}

export interface CommentsServerDeps {
	sessions: CommentsSessionResolver | null;
	store: CommentsRouteStore | null;
	ownerId?: string;
	relay?: CommentsRelayDeps;
}

export interface CommentsBucketObject {
	text(): Promise<string>;
	etag?: string;
}

export interface CommentsBucket {
	get(key: string): Promise<CommentsBucketObject | null>;
	put(
		key: string,
		value: string,
		options?: {
			httpMetadata?: { contentType?: string };
			onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
		}
	): Promise<unknown>;
}

export interface StoredCommentsDocument {
	schemaVersion: 1;
	project: CommentProjectRecord;
	comments: readonly StoredCommentRecord[];
	bundles: Readonly<Record<string, CommentTaskBundle>>;
	receipts?: Readonly<Record<string, CommentTaskReceipt>>;
}

export interface CommentsActorContext {
	id: string;
	kind: CommentActorKind;
	roles?: readonly string[];
}

export interface CommentsRouteCtx {
	actor: CommentsActorContext;
	project: CommentProjectRecord;
	store: CommentsRouteStore;
	relay?: CommentsRelayDeps;
}

export interface CreateCommentBody {
	commentId: string;
	partId: string;
	pageId: string;
	versionId: string;
	title?: string;
	body: string;
	expectedRevision: string;
	host?: string;
	idempotencyKey?: string;
	sendToSession?: boolean;
	compareVersion?: string;
}

export interface ReplyCommentBody {
	body: string;
	expectedRevision: string;
	host?: string;
	idempotencyKey?: string;
}

export interface ResolveCommentBody {
	expectedRevision: string;
	host?: string;
}
