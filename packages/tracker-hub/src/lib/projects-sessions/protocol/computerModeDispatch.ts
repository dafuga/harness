import type {
	TrackerHubEnv,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';
import type { ComputerModeCaller } from './computerMode.types';
import { routeComputerMode } from './computerModeRoutes';
import { readCaller } from './hubGate';
import { hubErrorResponse, rawPathAndQuery, readTrackerHubBody } from './hubHttp';

const MODE_PATH = /^\/api\/computers\/([^/]+)\/mode$/;

/** Returns true when the path targets the computer projection or mode routes. */
export function isComputerModePath(pathAndQuery: string): boolean {
	const path = pathAndQuery.split('?', 1)[0];
	return path === '/api/computers' || MODE_PATH.test(path);
}

/**
 * Dispatch GET /api/computers and POST /api/computers/:id/mode inside the Durable Object.
 * Uses the Worker's verified identity headers and persists state in DO SQLite storage.
 */
export async function dispatchComputerMode(
	request: Request,
	ctx: { state: DurableObjectState; store: TrackerHubStore; env: TrackerHubEnv }
): Promise<Response> {
	try {
		const pathAndQuery = rawPathAndQuery(request.url);
		const queryStart = pathAndQuery.indexOf('?');
		const path = queryStart < 0 ? pathAndQuery : pathAndQuery.slice(0, queryStart);
		const query = new URLSearchParams(queryStart < 0 ? '' : pathAndQuery.slice(queryStart));
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : undefined;
		request.signal?.throwIfAborted();
		const caller = resolveComputerModeCaller(request, ctx.env);
		return await ctx.state.blockConcurrencyWhile(async () => {
			const response = routeComputerMode(
				{
					storage: ctx.state.storage,
					isRevoked: (key) => ctx.store.isRevoked(key),
					now: Date.now
				},
				{ method: request.method, path, query, body, caller }
			);
			return response ?? new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
		});
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

function resolveComputerModeCaller(
	request: Request,
	env: TrackerHubEnv
): ComputerModeCaller | undefined {
	const caller = readCaller(request);
	if (!caller) return undefined;
	if (caller.verified === 'admin') {
		return { verified: 'admin', key: caller.key, actor: 'admin' };
	}
	if (caller.verified === 'shared') {
		return { verified: 'shared', key: caller.key };
	}
	const peer = request.headers.get('x-tracker-node')?.trim() || '';
	const ownerNode = readEnvString(env.TRACKER_AGENT_OWNER_NODE);
	const ownerActor = readEnvString(env.TRACKER_AGENT_OWNER_ID);
	if (ownerNode && ownerActor && peer === ownerNode) {
		return { verified: 'admin', key: caller.key, actor: ownerActor };
	}
	return { verified: 'node', key: caller.key, actor: peer };
}

function readEnvString(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
