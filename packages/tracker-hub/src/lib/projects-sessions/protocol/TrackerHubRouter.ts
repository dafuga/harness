import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { routeAdminImport } from './hubAdminRoutes';
import { isAdminPath, readCaller } from './hubGate';
import type { HubCaller } from './hubGate.types';
import {
	hubErrorResponse,
	rawPathAndQuery,
	readTrackerHubBody,
	trackerHubResponse
} from './hubHttp';
import {
	grantDuePermission,
	readJournalPage,
	receiveJournalPush,
	recordFleetTelemetry
} from './hubRoutes';
import { TrackerHubPolls } from './TrackerHubPolls';

/** Serves the Tracker sync protocol inside the Durable Object, for callers the Worker verified. */
export class TrackerHubRouter {
	readonly #store: TrackerHubStore;
	readonly #polls: TrackerHubPolls;
	readonly #seen = new Map<string, string>();
	readonly #now: () => number;

	constructor(store: TrackerHubStore, now: () => number = Date.now) {
		this.#store = store;
		this.#polls = new TrackerHubPolls((wake) => store.subscribe(wake));
		this.#now = now;
	}

	async handle(request: Request): Promise<Response> {
		try {
			return await this.dispatch(request, rawPathAndQuery(request.url));
		} catch (error) {
			return hubErrorResponse(request, error);
		}
	}

	peers(): Readonly<Record<string, string>> {
		return Object.fromEntries(this.#seen);
	}

	private async dispatch(request: Request, pathAndQuery: string): Promise<Response> {
		const caller = readCaller(request);
		const admin = isAdminPath(pathAndQuery);
		if (!caller || admin !== (caller.verified === 'admin')) return unauthorized();
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : '';
		request.signal?.throwIfAborted();
		if (this.#store.isRevoked(caller.key)) return unauthorized();
		if (admin) {
			const path = pathAndQuery.split('?', 1)[0];
			if (path === '/admin/revoke') return this.revoke(request, caller);
			return routeAdminImport(this.#store, request.method, path, body);
		}
		const peer = request.headers.get('x-tracker-node') || '?';
		this.#seen.set(peer, new Date(this.#now()).toISOString());
		const sender = { peer, scoped: caller.verified === 'node' };
		const response = await this.route(request, pathAndQuery, body, sender);
		// A long poll can outlive its key, so check again before its answer leaves.
		return this.#store.isRevoked(caller.key) ? unauthorized() : response;
	}

	private revoke(request: Request, { revoke }: HubCaller): Response {
		if (request.method !== 'POST' || !revoke)
			return trackerHubResponse(404, { error: 'not found' });
		this.#store.revokeKey(revoke);
		return trackerHubResponse(200, { ok: true, revoked: true });
	}

	private route(
		request: Request,
		pathAndQuery: string,
		body: string,
		sender: { peer: string; scoped: boolean }
	): Response | Promise<Response> {
		const queryStart = pathAndQuery.indexOf('?');
		const path = queryStart < 0 ? pathAndQuery : pathAndQuery.slice(0, queryStart);
		switch (`${request.method} ${path}`) {
			case 'POST /sync/push':
				return receiveJournalPush(this.#store, body, sender.scoped ? sender.peer : undefined);
			case 'GET /sync/pull':
				return readJournalPage(
					this.#store,
					this.#polls,
					new URLSearchParams(queryStart < 0 ? '' : pathAndQuery.slice(queryStart)),
					request.signal
				);
			case 'GET /sync/health':
				return trackerHubResponse(200, {
					ok: true,
					hub: this.#store.node,
					db_id: this.#store.dbId,
					max: this.#store.maxSeq()
				});
			case 'POST /sync/permit-automatic':
			case 'POST /sync/permit-due':
				return grantDuePermission(body, path.endsWith('automatic'));
			case 'POST /sync/machine':
				return recordFleetTelemetry(this.#store, body, sender.peer);
			default:
				return trackerHubResponse(404, { error: 'not found' });
		}
	}
}

function unauthorized(): Response {
	return trackerHubResponse(401, { error: 'unauthorized' });
}
