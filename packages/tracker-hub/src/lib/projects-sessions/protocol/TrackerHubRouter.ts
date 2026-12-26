import { routePhoneReplica } from '../phone-replica/phoneReplicaRoutes';
import type {
	PhoneReplicaCaller,
	PhoneReplicaRouteContext
} from '../phone-replica/phoneReplica.types';
import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { routeChiefSync } from '../chief/chiefRoutes';
import type { ChiefAlertsService } from '../chief/ChiefAlertsService';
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

/**
 * Bind task operations to the verified caller for one request. Only the legacy shared
 * sync authority can relay multiple nodes. Phone writes always require a scoped peer.
 */
export function TasksServerFactory(store: TrackerHubStore, caller: PhoneReplicaCaller) {
	const { peer, scoped } = caller;
	return {
		push(body: string) {
			if (scoped && (!peer || peer === '?')) return unauthorized();
			return receiveJournalPush(store, body, scoped ? peer : undefined);
		},
		pull(polls: TrackerHubPolls, query: URLSearchParams, signal: AbortSignal) {
			return readJournalPage(store, polls, query, signal);
		},
		phone(
			input: { request: Request; pathAndQuery: string; body: string },
			context: PhoneReplicaRouteContext
		) {
			if (!scoped || !peer || peer === '?') return unauthorized();
			return routePhoneReplica({ ...input, caller: { peer, scoped } }, context);
		}
	};
}

/** Serves the Tracker sync protocol inside the Durable Object, for callers the Worker verified. */
export class TrackerHubRouter {
	readonly #store: TrackerHubStore;
	readonly #polls: TrackerHubPolls;
	readonly #seen = new Map<string, string>();
	readonly #now: () => number;
	readonly #chief?: ChiefAlertsService;

	constructor(store: TrackerHubStore, now: () => number = Date.now, chief?: ChiefAlertsService) {
		this.#store = store;
		this.#polls = new TrackerHubPolls((wake) => store.subscribe(wake));
		this.#now = now;
		this.#chief = chief;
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

	private async route(
		request: Request,
		pathAndQuery: string,
		body: string,
		sender: { peer: string; scoped: boolean }
	): Promise<Response> {
		const queryStart = pathAndQuery.indexOf('?');
		const path = queryStart < 0 ? pathAndQuery : pathAndQuery.slice(0, queryStart);
		const query = new URLSearchParams(queryStart < 0 ? '' : pathAndQuery.slice(queryStart));
		if (this.#chief && path.startsWith('/sync/chief/')) {
			const chiefResponse = await routeChiefSync({
				chief: this.#chief,
				method: request.method,
				path,
				query,
				body,
				peer: sender.peer,
				ownKey: sender.scoped
			});
			if (chiefResponse) return chiefResponse;
		}
		return routeSync(this.#store, this.#polls, { request, path, query, body, sender });
	}
}

function routeSync(
	store: TrackerHubStore,
	polls: TrackerHubPolls,
	ctx: {
		request: Request;
		path: string;
		query: URLSearchParams;
		body: string;
		sender: { peer: string; scoped: boolean };
	}
): Response | Promise<Response> {
	switch (`${ctx.request.method} ${ctx.path}`) {
		case 'POST /sync/push':
			return TasksServerFactory(store, ctx.sender).push(ctx.body);
		case 'GET /sync/pull':
			return TasksServerFactory(store, ctx.sender).pull(polls, ctx.query, ctx.request.signal);
		case 'GET /sync/health':
			return trackerHubResponse(200, {
				ok: true,
				hub: store.node,
				db_id: store.dbId,
				max: store.maxSeq()
			});
		case 'POST /sync/permit-automatic':
		case 'POST /sync/permit-due':
			return grantDuePermission(ctx.body, ctx.path.endsWith('automatic'));
		case 'POST /sync/machine':
			return recordFleetTelemetry(store, ctx.body, ctx.sender.peer);
		default:
			return trackerHubResponse(404, { error: 'not found' });
	}
}

function unauthorized(): Response {
	return trackerHubResponse(401, { error: 'unauthorized' });
}
