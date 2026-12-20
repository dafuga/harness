import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import { readCaller } from '../protocol/hubGate';
import { hubErrorResponse, rawPathAndQuery, readTrackerHubBody } from '../protocol/hubHttp';
import type { CommentTasksDeps } from './commentTasks.types';
import {
	createCommentTask,
	hashCommentTaskIntent,
	readCommentTaskReceipt
} from './commentTasksStore';
import {
	parseCommentTaskLookup,
	parseCommentTaskPayload,
	parseProjectMap
} from './commentTasksValidation';

/** Owner route path matching CommentsServerFactory.relay.ts. */
export const COMMENT_TASKS_OWNER_PATH = '/sync/owner/comment-tasks';

const COMMENT_TASK_BODY_LIMIT = 16 * 1024;
const NO_STORE_HEADERS = {
	'content-type': 'application/json; charset=utf-8',
	'cache-control': 'no-store'
};

/** Returns true when the raw path targets the signed owner comment-tasks endpoint. */
export function isCommentTasksPath(pathAndQuery: string): boolean {
	return pathAndQuery.split('?', 1)[0] === COMMENT_TASKS_OWNER_PATH;
}

/**
 * Dispatches GET and POST /sync/owner/comment-tasks inside the Durable Object.
 * Requires a verified, non-revoked scoped owner node and an explicit project mapping.
 */
export async function dispatchCommentTasks(
	request: Request,
	ctx: { state: DurableObjectState; env: TrackerHubEnv } & Omit<CommentTasksDeps, 'storage'>
): Promise<Response> {
	try {
		const pathAndQuery = rawPathAndQuery(request.url);
		const queryStart = pathAndQuery.indexOf('?');
		const query = new URLSearchParams(queryStart < 0 ? '' : pathAndQuery.slice(queryStart));
		const body =
			request.method === 'POST' ? await readTrackerHubBody(request, COMMENT_TASK_BODY_LIMIT) : '';
		request.signal?.throwIfAborted();
		const gate = authorizeOwner(request, ctx.env, ctx.isRevoked);
		if (gate) return gate;
		return await ctx.state.blockConcurrencyWhile(() =>
			handleAuthorized(request.method, query, body, {
				storage: ctx.state.storage,
				hubNode: ctx.hubNode,
				env: ctx.env,
				onOpApplied: ctx.onOpApplied,
				now: ctx.now
			})
		);
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

function authorizeOwner(
	request: Request,
	env: TrackerHubEnv,
	isRevoked: (fingerprint: string) => boolean
): Response | null {
	const caller = readCaller(request);
	if (!caller || caller.verified !== 'node' || isRevoked(caller.key)) {
		return jsonReply(401, { error: 'unauthorized' });
	}
	const ownerNode = readEnvString(env.TRACKER_COMMENT_OWNER_NODE);
	const peer = request.headers.get('x-tracker-node')?.trim() || '';
	if (!ownerNode || peer !== ownerNode) {
		return jsonReply(403, { error: 'owner node required' });
	}
	return null;
}

async function handleAuthorized(
	method: string,
	query: URLSearchParams,
	body: string,
	ctx: {
		storage: DurableObjectStorage;
		hubNode: string;
		env: TrackerHubEnv;
		onOpApplied?: () => void;
		now?: () => number;
	}
): Promise<Response> {
	const projectMap = parseProjectMap(ctx.env.TRACKER_COMMENT_PROJECTS);
	if (method === 'GET') {
		return handleReadback(ctx.storage.sql, query, projectMap);
	}
	if (method === 'POST') {
		return handleCreate(ctx, body, projectMap);
	}
	return jsonReply(405, { error: 'method not allowed' });
}

function handleReadback(
	sql: SqlStorage,
	query: URLSearchParams,
	projectMap: ReadonlyMap<string, string>
): Response {
	const parsed = parseCommentTaskLookup(query);
	if (!parsed.ok) return jsonReply(400, { error: parsed.error });
	if (!projectMap.has(parsed.value.projectId)) {
		return jsonReply(403, { error: 'project access denied' });
	}
	const receipt = readCommentTaskReceipt(sql, parsed.value.projectId, parsed.value.idempotencyKey);
	if (!receipt) return jsonReply(404, { error: 'not found' });
	return jsonReply(200, receipt);
}

async function handleCreate(
	ctx: {
		storage: DurableObjectStorage;
		hubNode: string;
		onOpApplied?: () => void;
		now?: () => number;
	},
	body: string,
	projectMap: ReadonlyMap<string, string>
): Promise<Response> {
	const parsed = parseCommentTaskPayload(body);
	if (!parsed.ok) return jsonReply(400, { error: parsed.error });
	const trackerProject = projectMap.get(parsed.value.projectId);
	if (!trackerProject) return jsonReply(403, { error: 'project access denied' });
	const payloadHash = await hashCommentTaskIntent(parsed.value);
	const { result, created } = createCommentTask(ctx.storage, {
		intent: parsed.value,
		trackerProject,
		payloadHash,
		hubNode: ctx.hubNode,
		now: (ctx.now ?? Date.now)()
	});
	if (created) ctx.onOpApplied?.();
	if (result.status === 409) return jsonReply(409, { error: result.error });
	return jsonReply(result.status, result.receipt);
}

function readEnvString(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function jsonReply(status: number, payload: unknown): Response {
	return new Response(JSON.stringify(payload), { status, headers: NO_STORE_HEADERS });
}
