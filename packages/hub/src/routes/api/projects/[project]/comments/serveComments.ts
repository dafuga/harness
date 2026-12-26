import { version } from '$app/environment';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../../configs/development-tooling/hubEnvConfig';
import {
	applyStatusIntent,
	checkScopedAccess,
	commentsGateway,
	deriveCommentIntentKey,
	deriveProgressStage,
	makeTaskIntent,
	projectComments
} from '../../../../../lib/factories/CommentsServerFactory';
import type { StoredCommentRecord } from '../../../../../lib/factories/CommentsServerFactory.types';
import type { HubApiFactoryEvent } from '../../../../../lib/factories/hubApiFactoryDispatch.types';
import { overviewSessions } from '../../../tracker-overview/trackerOverviewPolicy';
import { createProvisionedOwnerCommentsStore } from './serveCommentsProject';
import {
	applyReplyIfNeeded,
	checkCommentsRequest,
	commentsErrorResponse,
	commentsJson,
	readCreateBody,
	readListSelection,
	readReplyBody,
	readResolveBody,
	resolveCommentsActor,
	toCommentRecord
} from './serveCommentsGuard';
import {
	collectCommentReceipts,
	refreshCommentReceipts,
	sendCommentBundleToTracker
} from './serveCommentsRelay';
import { CommentsStoreConflictError } from './serveCommentsStore';
import type {
	CommentsRouteAction,
	CommentsRouteCtx,
	CommentsServerDeps,
	CreateCommentBody,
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
	const { partId, pageId, versionId, host, refresh } = readListSelection(new URL(request.url));
	const access = checkScopedAccess({
		requester: ctx.actor,
		project: ctx.project,
		selection: { partId, pageId, versionId, host, write: false }
	});
	if (!access.ok) return commentsErrorResponse(access);
	const stored = await ctx.store.listComments(ctx.project.id);
	const comments = refresh ? await refreshCommentReceipts(stored, ctx) : stored;
	const projected = projectComments({
		scopedAccess: access.data,
		comments,
		selection: { partId, pageId, versionId }
	});
	if (!projected.ok) return commentsErrorResponse(projected);
	const receipts = collectCommentReceipts(projected.data.comments);
	return commentsJson(
		Object.keys(receipts).length ? { ...projected.data, receipts } : projected.data
	);
}

async function persistBundle(
	record: StoredCommentRecord,
	bundle: Awaited<ReturnType<typeof makeTaskIntent>>,
	body: Pick<CreateCommentBody, 'sendToSession' | 'compareVersion'>,
	ctx: CommentsRouteCtx
): Promise<Response> {
	if (!bundle.ok) {
		if (bundle.code === 'NO_AGENT_FREE') await ctx.store.saveComment?.(record);
		return commentsErrorResponse(bundle);
	}
	if (body.sendToSession === true) {
		return sendCommentBundleToTracker(record, bundle.data, body.compareVersion, ctx);
	}
	if (ctx.store.createOnce) {
		const saved = await ctx.store.createOnce(record, bundle.data);
		return commentsJson(saved, saved.bundle.replayed ? 200 : 202);
	}
	if (!bundle.data.replayed) {
		await ctx.store.saveComment?.(record);
		await ctx.store.saveBundle?.(bundle.data);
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
	return persistBundle(record, bundle, body, ctx);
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
	const stage = deriveProgressStage(updated.comment, updated.comment.taskReceipt);
	const saved = stage ? { ...updated.comment, progressStage: stage } : updated.comment;
	await ctx.store.saveComment?.(saved);
	return commentsJson({ comment: saved, status: result.data, replayed: updated.replayed }, 200);
}

/** Serves CommentsServerFactory routes with private-no-store, same-origin POST, and 404 masking. */
export async function serveCommentsServer(
	request: Request,
	action: CommentsRouteAction,
	deps: CommentsServerDeps,
	params?: Record<string, string | undefined>
): Promise<Response> {
	try {
		const resolved = await resolveCommentsActor(request, deps);
		if (!resolved) return commentsJson({ error: 'not-found' }, 404);
		const { actor, native } = resolved;
		const target = checkCommentsRequest(request, action, params, native);
		if (target instanceof Response) return target;
		if (!deps.store) return commentsJson({ error: 'unavailable' }, 503);
		const project = await deps.store.getProject(target.projectId);
		if (!project) return commentsJson({ error: 'not-found' }, 404);
		const ctx: CommentsRouteCtx = { actor, project, store: deps.store, relay: deps.relay };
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
	const privateEnv: Record<string, unknown> = { ...env, ...event.platform?.env };
	const config = hubEnvConfig(privateEnv);
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() ?? '';
	if (!ownerId) return Promise.resolve(commentsJson({ error: 'not-found' }, 404));
	const gateway = commentsGateway(privateEnv.HARNESS_TRACKER_COMMENTS_GATEWAY);
	const now = Date.now();
	const bucket = config.CACHE;
	const store = bucket
		? createProvisionedOwnerCommentsStore({ bucket, ownerId, config, hubVersion: version, now })
		: null;
	const relay = { gateway, fetcher: fetch, now };
	return serveCommentsServer(
		event.request,
		action,
		{ ownerId, sessions: overviewSessions(config), store, relay },
		event.params
	);
}
