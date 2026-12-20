import { areaLandingRoutes, coordinationDrained } from './areaLandingRoutes';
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
import { parseBody, recordFleetTelemetry } from './hubRoutes';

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
	if (path === '/sync/job-fence')
		return trackerHubResponse(200, store.jobs.request(peer, input, store.dbId));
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

function machine(store: JobStore, body: string, peer: string, key: string) {
	const response = recordFleetTelemetry(store, body, peer);
	const { sample } = parseBody(body);
	if (sample) {
		store.jobs.run('starts', (sql, now) => {
			sql.exec(
				"INSERT INTO start_peers(node,fingerprint,sample,received) VALUES (?,?,?,?) ON CONFLICT(node) DO UPDATE SET fingerprint=excluded.fingerprint,sample=excluded.sample,received=excluded.received WHERE json_extract(excluded.sample,'$.at') >= json_extract(start_peers.sample,'$.at') OR json_extract(start_peers.sample,'$.at') IS NULL",
				peer,
				key,
				JSON.stringify(sample),
				now
			);
		});
		placeStarts(store);
	}
	return response;
}

function dispatch(
	store: JobStore,
	req: { path: string; body: string; peer: string; signal?: AbortSignal },
	key: string
) {
	if (req.path === '/sync/machine') return machine(store, req.body, req.peer, key);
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
	if (req.path === '/admin/job-owner' && caller.verified === 'admin')
		return trackerHubResponse(200, store.jobs.select(parseBody(req.body), coordinationDrained));

	if (!req.peer || caller.verified !== 'node')
		return trackerHubResponse(401, { error: 'unauthorized' });
	return dispatch(store, { ...req, peer: req.peer }, caller.key);
}
