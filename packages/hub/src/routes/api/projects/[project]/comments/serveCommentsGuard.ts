import { nativePreviewGrant } from '../projectPreviewOrigin';
import { z } from 'zod';
import type {
	CommentsServerErrorCode,
	CommentsServerResult,
	StoredCommentRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import type {
	CommentsActorContext,
	CommentsRouteAction,
	CommentsServerDeps,
	CreateCommentBody,
	ReplyCommentBody,
	ResolveCommentBody
} from './serveComments.types';
export const COMMENTS_HEADERS = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff'
};
export const COMMENTS_STATUS_BY_CODE: Record<CommentsServerErrorCode, number> = {
	PROJECT_FORBIDDEN: 404,
	SCOPE_UNAUTHORIZED: 403,
	REVISION_CONFLICT: 409,
	NO_AGENT_FREE: 503,
	AGENT_RESOLVE_FORBIDDEN: 403
};
const createBodySchema = z.strictObject({
	commentId: z.string().trim().min(1).max(120),
	partId: z.string().trim().min(1).max(120),
	pageId: z.string().trim().min(1).max(120),
	versionId: z.string().trim().min(1).max(64),
	title: z.string().trim().max(160).optional(),
	body: z.string().trim().min(1).max(4000),
	expectedRevision: z.string().trim().min(1).max(64),
	host: z.string().trim().max(160).optional(),
	idempotencyKey: z.string().trim().min(8).max(128).optional(),
	sendToSession: z.boolean().optional(),
	compareVersion: z.string().trim().min(1).max(80).optional()
});
const replyBodySchema = z.strictObject({
	body: z.string().trim().min(1).max(4000),
	expectedRevision: z.string().trim().min(1).max(64),
	host: z.string().trim().max(160).optional(),
	idempotencyKey: z.string().trim().min(8).max(128).optional()
});
const resolveBodySchema = z.strictObject({
	expectedRevision: z.string().trim().min(1).max(64),
	host: z.string().trim().max(160).optional()
});
export const commentsJson = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: COMMENTS_HEADERS });
export const commentsErrorResponse = (
	result: Extract<CommentsServerResult<unknown>, { ok: false }>
) =>
	commentsJson(
		{
			error: result.code,
			message: result.message,
			...(result.status ? { status: result.status } : {})
		},
		COMMENTS_STATUS_BY_CODE[result.code]
	);

const ownerMatches = (actorId: string, ownerId?: string) =>
	ownerId === undefined || (ownerId.trim().length > 0 && actorId === ownerId.trim());

const sessionKindAllowed = (session: { kind: string; resource?: string }) =>
	session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects');

const actorFromSession = (actor: { id: string; kind?: string; roles?: readonly string[] }) => ({
	id: actor.id,
	kind: actor.kind === 'agent' ? ('agent' as const) : ('person' as const),
	...(actor.roles ? { roles: actor.roles } : {})
});

export async function resolveCommentsActor(request: Request, deps: CommentsServerDeps) {
	if (deps.ownerId !== undefined && !deps.ownerId.trim()) return null;
	const session = await deps.sessions?.resolve(request);
	const actorId = session?.actor.id;
	if (
		!session ||
		!actorId ||
		!ownerMatches(actorId, deps.ownerId) ||
		!sessionKindAllowed(session)
	) {
		return null;
	}
	const actor = actorFromSession(
		session.actor as { id: string; kind?: string; roles?: readonly string[] }
	);
	return { actor, native: nativePreviewGrant(request, session) };
}

function checkCommentMutation(
	request: Request,
	action: Exclude<CommentsRouteAction, 'list'>,
	projectId: string,
	{ commentId, native }: { commentId?: string; native: boolean }
): { projectId: string; commentId?: string } | Response {
	if (request.method !== 'POST') return commentsJson({ error: 'method-denied' }, 405);
	if (
		(!native || action === 'resolve') &&
		request.headers.get('origin') !== new URL(request.url).origin
	)
		return commentsJson({ error: 'origin-denied' }, 403);
	if (action === 'create') return { projectId };
	return commentId ? { projectId, commentId } : commentsJson({ error: 'not-found' }, 404);
}

export function checkCommentsRequest(
	request: Request,
	action: CommentsRouteAction,
	params?: Record<string, string | undefined>,
	native = false
): { projectId: string; commentId?: string } | Response {
	const projectId = params?.project?.trim() ?? '';
	if (!projectId) return commentsJson({ error: 'not-found' }, 404);
	if (action === 'list') {
		return request.method === 'GET' ? { projectId } : commentsJson({ error: 'method-denied' }, 405);
	}
	return checkCommentMutation(request, action, projectId, {
		commentId: params?.comment?.trim(),
		native
	});
}

export async function readCreateBody(request: Request): Promise<CreateCommentBody | null> {
	try {
		const parsed = createBodySchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export async function readReplyBody(request: Request): Promise<ReplyCommentBody | null> {
	try {
		const parsed = replyBodySchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export async function readResolveBody(request: Request): Promise<ResolveCommentBody | null> {
	try {
		const parsed = resolveBodySchema.safeParse(await request.json());
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export function readListSelection(url: URL) {
	const opt = (key: string) => url.searchParams.get(key) ?? undefined;
	return {
		partId: opt('part'),
		pageId: opt('page'),
		versionId: opt('version'),
		host: opt('host'),
		refresh: url.searchParams.get('refresh') === '1'
	};
}

export function toCommentRecord(
	body: CreateCommentBody,
	ctx: { actor: CommentsActorContext; project: { id: string; revision: string } }
): StoredCommentRecord {
	return {
		id: body.commentId,
		projectId: ctx.project.id,
		partId: body.partId,
		pageId: body.pageId,
		versionId: body.versionId,
		authorId: ctx.actor.id,
		authorKind: ctx.actor.kind,
		title: body.title,
		body: body.body,
		revision: ctx.project.revision,
		status: 'waiting',
		visible: true,
		createdAt: new Date().toISOString()
	};
}

export function applyReplyIfNeeded(
	existing: StoredCommentRecord,
	actor: CommentsActorContext,
	body: { body?: string; idempotencyKey?: string },
	status: StoredCommentRecord['status']
): { comment: StoredCommentRecord; replayed: boolean } {
	if (!body.body) return { comment: { ...existing, status }, replayed: false };
	const replies = existing.replies ?? [];
	const replyId = body.idempotencyKey
		? `reply-${body.idempotencyKey}`
		: `reply-${existing.id}-${replies.length + 1}`;
	if (replies.some((r) => r.id === replyId)) return { comment: existing, replayed: true };
	const reply = {
		id: replyId,
		commentId: existing.id,
		projectId: existing.projectId,
		partId: existing.partId,
		pageId: existing.pageId,
		versionId: existing.versionId,
		authorId: actor.id,
		authorKind: actor.kind,
		body: body.body,
		visible: true,
		createdAt: new Date().toISOString()
	};
	return { comment: { ...existing, status, replies: [...replies, reply] }, replayed: false };
}
