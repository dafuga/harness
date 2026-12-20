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
	getBundle?(key: string): Promise<CommentTaskBundle | null>;
	saveBundle?(bundle: CommentTaskBundle): Promise<void>;
	saveComment?(comment: StoredCommentRecord): Promise<void>;
}

export interface CommentsSessionResolver {
	resolve(request: Request): Promise<SessionRecord | null>;
}

export interface CommentsServerDeps {
	sessions: CommentsSessionResolver | null;
	store: CommentsRouteStore | null;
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
