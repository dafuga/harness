import { checkOwnComputerKey } from '@dafuga01/factory-runtime/modules/checkOwnComputerKey';
import { ComputersServerFactory } from './ComputersServerFactory';
import { areaLandingRoutes } from './areaLandingRoutes';
import type { HubCaller } from './hubGate.types';
import type { JobStore } from '../store/jobFence.types';
import { permit } from '../store/startPermits';
import { placeStarts } from '../store/startPlacement';
import { readCaller } from './hubGate';
import {
	hubErrorResponse,
	rawPathAndQuery,
	readTrackerHubBody,
	trackerHubResponse
} from './hubHttp';
import { TasksServerFactory } from './TrackerHubRouter';
import { parseBody } from './hubRoutes';

const paths = new Set([
	'/sync/area-claim',
	'/sync/landing',
	'/admin/job-owner',
	'/sync/job-fence',
	'/sync/permit-due',
	'/sync/permit-automatic',
	'/sync/starts/poll',
	'/sync/starts/result',
	'/sync/push',
	'/sync/machine'
]);

/** Dispatch only job-sensitive POSTs, using the Worker's verified identity after body reads. */
export async function jobRoutes(
	store: JobStore,
	request: Request,
	fallback: () => Promise<Response>
) {
	const path = rawPathAndQuery(request.url).split('?')[0];
	if (request.method !== 'POST' || !paths.has(path)) return fallback();
	const caller = readCaller(request);
	if (caller?.verified === 'shared') return fallback();
	try {
		const body = await readTrackerHubBody(request);
		request.signal?.throwIfAborted();
		if (!caller || store.isRevoked(caller.key))
			return trackerHubResponse(401, { error: 'unauthorized' });
		const req = {
			path,
			body,
			peer: request.headers.get('x-tracker-node'),
			signal: request.signal
		};
		return await authorized(store, req, caller);
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

async function scopedJob(
	store: JobStore,
	{ path, body, peer, signal }: { path: string; body: string; peer: string; signal?: AbortSignal },
	key: string
): Promise<Response> {
	const input = parseBody(body);
	if (path === '/sync/starts/poll') {
		const reply = (await store.startsRelay?.poll(store, peer, input, signal)) ?? {
			active: false,
			requests: []
		};
		return jsonReply(reply);
	}
	if (path === '/sync/starts/result') {
		const reply = store.startsRelay?.submitResult(store, peer, input) ?? {
			accepted: false,
			allowed: false,
			reason: 'stale'
		};
		return jsonReply(reply);
	}
	return startPermit(store, { path, input, peer, key, signal });
}

function jsonReply(payload: unknown): Response {
	const body = JSON.stringify(payload);
	return new Response(body, {
		status: 200,
		headers: {
			'content-type': 'application/json',
			'content-length': String(new TextEncoder().encode(body).byteLength)
		}
	});
}

async function startPermit(
	store: JobStore,
	{
		path,
		input,
		peer,
		key,
		signal
	}: {
		path: string;
		input: Record<string, unknown>;
		peer: string;
		key: string;
		signal?: AbortSignal;
	}
): Promise<Response> {
	const { id, token } = input;
	if (typeof id !== 'string' || !id.trim() || typeof token !== 'string' || !token.trim())
		return trackerHubResponse(200, { allowed: false });
	const automatic = path === '/sync/permit-automatic';
	const worker = store.jobs.run('starts', (sql, now, generation) =>
		permit(sql, now, generation, { id, token, peer, automatic })
	);
	if (typeof worker === 'boolean') return trackerHubResponse(200, { allowed: worker });
	if (!store.startsRelay) return trackerHubResponse(200, { allowed: false });
	const outcome = await store.startsRelay.requestPermit(store, {
		scope: automatic ? 'automatic' : 'due',
		id,
		token,
		peer,
		callerKey: key,
		signal
	});
	if (outcome === 'revoked') return trackerHubResponse(401, { error: 'unauthorized' });
	return trackerHubResponse(200, { allowed: outcome === 'granted' });
}

function dispatch(
	store: JobStore,
	req: { path: string; body: string; peer: string; signal?: AbortSignal },
	key: string
) {
	if (req.path === '/sync/push') {
		const response = TasksServerFactory(store, { peer: req.peer, scoped: true }).push(req.body);
		if (response.ok) placeStarts(store);
		return response;
	}
	return areaLandingRoutes(store, req.path, req.body, req.peer) ?? scopedJob(store, req, key);
}

function authorized(
	store: JobStore,
	req: { path: string; body: string; peer: string | null; signal?: AbortSignal },
	caller: HubCaller
) {
	const response = new ComputersServerFactory(store).handle(req, caller);
	if (response) return response;

	const own = checkOwnComputerKey((key) => store.isRevoked(key))(caller, req.peer);
	if (!own.allowed) return trackerHubResponse(401, { error: 'unauthorized' });
	return dispatch(store, { ...req, peer: own.computer }, caller.key);
}
