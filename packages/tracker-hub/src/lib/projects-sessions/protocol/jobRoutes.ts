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
import { parseBody, receiveJournalPush, recordFleetTelemetry } from './hubRoutes';

const paths = new Set([
	'/sync/area-claim',
	'/sync/landing',
	'/admin/job-owner',
	'/sync/job-fence',
	'/sync/permit-due',
	'/sync/permit-automatic',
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
		return authorized(store, { path, body, peer: request.headers.get('x-tracker-node') }, caller);
	} catch (error) {
		return hubErrorResponse(request, error);
	}
}

function scopedJob(store: JobStore, path: string, body: string, peer: string) {
	const input = parseBody(body);
	if (path === '/sync/job-fence')
		return trackerHubResponse(200, store.jobs.request(peer, input, store.dbId));
	const { id, token } = input;
	const automatic = path === '/sync/permit-automatic';
	const allowed =
		typeof id === 'string' &&
		!!id.trim() &&
		typeof token === 'string' &&
		!!token.trim() &&
		store.jobs.run('starts', (sql, now, generation) =>
			permit(sql, now, generation, { id, token, peer, automatic })
		) === true;
	return trackerHubResponse(200, { allowed });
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
	{ path, body, peer }: { path: string; body: string; peer: string },
	key: string
) {
	if (path === '/sync/machine') return machine(store, body, peer, key);
	if (path === '/sync/push') {
		const response = receiveJournalPush(store, body, peer);
		if (response.ok) placeStarts(store);
		return response;
	}
	return areaLandingRoutes(store, path, body, peer) ?? scopedJob(store, path, body, peer);
}

function authorized(
	store: JobStore,
	{ path, body, peer }: { path: string; body: string; peer: string | null },
	caller: HubCaller
) {
	if (path === '/admin/job-owner' && caller.verified === 'admin')
		return trackerHubResponse(200, store.jobs.select(parseBody(body), coordinationDrained));

	if (!peer || caller.verified !== 'node')
		return trackerHubResponse(401, { error: 'unauthorized' });
	return dispatch(store, { path, body, peer }, caller.key);
}
