import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../../configs/development-tooling/hubEnvConfig';
import {
	applyStatusIntent,
	checkScopedAccess,
	deriveCommentIntentKey,
	makeTaskIntent,
	projectComments
} from '../../../../../lib/factories/CommentsServerFactory';
import type { StoredCommentRecord } from '../../../../../lib/factories/CommentsServerFactory.types';
import type { HubApiFactoryEvent } from '../../../../../lib/factories/hubApiFactoryDispatch.types';
import { overviewSessions } from '../../../tracker-overview/trackerOverviewPolicy';
import {
	applyReplyIfNeeded,
	checkCommentsRequest,
	commentsErrorResponse,
	commentsJson,
	readCreateBody,
	readReplyBody,
	readResolveBody,
	resolveCommentsActor
} from './serveCommentsGuard';
import { CommentsStoreConflictError, createOwnerCommentsStore } from './serveCommentsStore';
import type {
	CommentsRouteAction,
	CommentsRouteCtx,
	CommentsRouteStore,
	CommentsServerDeps,
	ReplyCommentBody
} from './serveComments.types';

const OP_MAP: Record<string, CommentsRouteAction> = {
	default: 'list',
	'comments-list': 'list',
	'comments-create': 'create',
	'comments-reply': 'reply',
	'comments-resolve': 'resolve'
};

async function handleList(request: Request, ctx: CommentsRouteCtx): Promise<Response> {
	const url = new URL(request.url);
	const access = checkScopedAccess({
		requester: ctx.actor,
		project: ctx.project,
		selection: {
			partId: url.searchParams.get('part') ?? undefined,
			pageId: url.searchParams.get('page') ?? undefined,
			versionId: url.searchParams.get('version') ?? undefined,
			host: url.searchParams.get('host') ?? undefined,
			write: false
		}
	});
	if (!access.ok) return commentsErrorResponse(access);
	const projected = projectComments({
		scopedAccess: access.data,
		comments: await ctx.store.listComments(ctx.project.id),
		selection: {
			partId: url.searchParams.get('part') ?? undefined,
			pageId: url.searchParams.get('page') ?? undefined,
			versionId: url.searchParams.get('version') ?? undefined
		}
	});
	return projected.ok ? commentsJson(projected.data) : commentsErrorResponse(projected);
}

function toCommentRecord(
	body: NonNullable<Awaited<ReturnType<typeof readCreateBody>>>,
	ctx: CommentsRouteCtx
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

async function persistBundle(
	record: StoredCommentRecord,
	bundle: Awaited<ReturnType<typeof makeTaskIntent>>,
	store: CommentsRouteStore
): Promise<Response> {
	if (!bundle.ok) {
		if (bundle.code === 'NO_AGENT_FREE') await store.saveComment?.(record);
		return commentsErrorResponse(bundle);
	}
	if (!bundle.data.replayed) {
		await store.saveComment?.(record);
		await store.saveBundle?.(bundle.data);
	}
	return commentsJson({ comment: record, bundle: bundle.data }, bundle.data.replayed ? 200 : 202);
}

async function handleCreate(request: Request, ctx: CommentsRouteCtx): Promise<Response> {
	const body = await readCreateBody(request);
	if (!body) return commentsJson({ error: 'invalid-input' }, 400);
	const { partId, pageId, versionId, host, expectedRevision } = body;
	const access = checkScopedAccess({
		requester: ctx.actor,
		project: ctx.project,
		selection: { partId, pageId, versionId, host, expectedRevision, write: true }
	});
	if (!access.ok) return commentsErrorResponse(access);
	const record = toCommentRecord(body, ctx);
	const key = deriveCommentIntentKey(
		ctx.project.id,
		ctx.project.revision,
		[record.id],
		body.idempotencyKey
	);
	const prior = ctx.store.getBundle ? await ctx.store.getBundle(key) : null;
	const bundle = makeTaskIntent({
		scopedAccess: access.data,
		project: ctx.project,
		selection: { partId, pageId, versionId, write: true },
		comments: [record],
		idempotencyKey: key,
		existingBundles: prior ? { [prior.idempotencyKey]: prior } : undefined
	});
	return persistBundle(record, bundle, ctx.store);
}

function resolveDesiredStatus(
	action: 'reply' | 'resolve',
	kind: CommentsRouteCtx['actor']['kind']
) {
	if (action === 'resolve') return 'resolved' as const;
	return kind === 'agent' ? ('answered' as const) : ('updated' as const);
}

async function handleStatusAction(
	request: Request,
	action: 'reply' | 'resolve',
	commentId: string,
	ctx: CommentsRouteCtx
): Promise<Response> {
	const body = action === 'reply' ? await readReplyBody(request) : await readResolveBody(request);
	if (!body) return commentsJson({ error: 'invalid-input' }, 400);
	const access = checkScopedAccess({
		requester: ctx.actor,
		project: ctx.project,
		selection: { host: body.host, expectedRevision: body.expectedRevision, write: true }
	});
	if (!access.ok) return commentsErrorResponse(access);
	const existing = (await ctx.store.listComments(ctx.project.id)).find((c) => c.id === commentId);
	if (!existing) return commentsJson({ error: 'not-found' }, 404);
	const desiredStatus = resolveDesiredStatus(action, ctx.actor.kind);
	const result = applyStatusIntent({
		scopedAccess: access.data,
		comment: existing,
		desiredStatus,
		expectedRevision: body.expectedRevision
	});
	if (!result.ok) return commentsErrorResponse(result);
	const replyPayload: Partial<ReplyCommentBody> =
		action === 'reply' ? (body as ReplyCommentBody) : {};
	const updated = applyReplyIfNeeded(existing, ctx.actor, replyPayload, result.data.status);
	await ctx.store.saveComment?.(updated.comment);
	return commentsJson(
		{ comment: updated.comment, status: result.data, replayed: updated.replayed },
		200
	);
}

/** Serves CommentsServerFactory routes with private-no-store, same-origin POST, and 404 masking. */
export async function serveCommentsServer(
	request: Request,
	action: CommentsRouteAction,
	deps: CommentsServerDeps,
	params?: Record<string, string | undefined>
): Promise<Response> {
	try {
		const actor = await resolveCommentsActor(request, deps);
		if (!actor) return commentsJson({ error: 'not-found' }, 404);
		const target = checkCommentsRequest(request, action, params);
		if (target instanceof Response) return target;
		if (!deps.store) return commentsJson({ error: 'unavailable' }, 503);
		const project = await deps.store.getProject(target.projectId);
		if (!project) return commentsJson({ error: 'not-found' }, 404);
		const ctx: CommentsRouteCtx = { actor, project, store: deps.store };
		if (action === 'list') return await handleList(request, ctx);
		if (action === 'create') return await handleCreate(request, ctx);
		return await handleStatusAction(request, action, target.commentId!, ctx);
	} catch (err) {
		if (err instanceof CommentsStoreConflictError) {
			return commentsJson({ error: 'REVISION_CONFLICT', message: err.message }, 409);
		}
		return commentsJson({ error: 'unavailable' }, 503);
	}
}

/** Dispatches a registered Hub factory operation to CommentsServerFactory with an owner-scoped R2 store. */
export function handleCommentsOperation(
	event: HubApiFactoryEvent,
	operation = 'default'
): Promise<Response> {
	const action = OP_MAP[operation];
	if (!action) return Promise.resolve(new Response(null, { status: 404 }));
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() ?? '';
	if (!ownerId) return Promise.resolve(commentsJson({ error: 'not-found' }, 404));
	const store = config.CACHE ? createOwnerCommentsStore(config.CACHE, ownerId) : null;
	return serveCommentsServer(
		event.request,
		action,
		{ ownerId, sessions: overviewSessions(config), store },
		event.params
	);
}
