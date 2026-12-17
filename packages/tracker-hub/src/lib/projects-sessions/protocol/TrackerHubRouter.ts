import { resolveHubAuth } from '../auth/trackerSyncAuth';
import type {
	TrackerHubEnv,
	TrackerHubStore
} from '../../../models/projects-sessions/TrackerHub.types';
import { rawPathAndQuery, readTrackerHubBody, trackerHubResponse } from './hubHttp';
import { handleAdminImport } from './hubAdminRoutes';
import {
	grantDuePermission,
	readJournalPage,
	receiveJournalPush,
	recordFleetTelemetry
} from './hubRoutes';
import { TrackerHubInputError } from './TrackerHubInputError';
import { TrackerHubPolls } from './TrackerHubPolls';

/** Serves the Tracker sync protocol inside the authoritative Durable Object. */
export class TrackerHubRouter {
	readonly #env: TrackerHubEnv;
	readonly #store: TrackerHubStore;
	readonly #polls: TrackerHubPolls;
	readonly #seen = new Map<string, string>();
	readonly #now: () => number;

	constructor(env: TrackerHubEnv, store: TrackerHubStore, now: () => number = Date.now) {
		this.#env = env;
		this.#store = store;
		this.#polls = new TrackerHubPolls((wake) => store.subscribe(wake));
		this.#now = now;
	}

	async handle(request: Request): Promise<Response> {
		const pathAndQuery = rawPathAndQuery(request.url);
		if (request.method === 'GET' && pathAndQuery === '/health') {
			return trackerHubResponse(200, { ok: true, service: 'tracker-hub' });
		}
		try {
			return await this.dispatch(request, pathAndQuery);
		} catch (error) {
			request.signal?.throwIfAborted();
			if (error instanceof TrackerHubInputError) {
				return trackerHubResponse(error.status, { error: error.message });
			}
			return trackerHubResponse(500, { error: 'internal server error' });
		}
	}

	private async dispatch(request: Request, pathAndQuery: string): Promise<Response> {
		request.signal?.throwIfAborted();
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : '';
		request.signal?.throwIfAborted();
		const queryStart = pathAndQuery.indexOf('?');
		const path = queryStart < 0 ? pathAndQuery : pathAndQuery.slice(0, queryStart);
		if (path.startsWith('/admin/import')) {
			return handleAdminImport({ env: this.#env, store: this.#store }, request, path, body);
		}
		return this.authenticateAndRoute(request, pathAndQuery, body);
	}

	peers(): Readonly<Record<string, string>> {
		return Object.fromEntries(this.#seen);
	}

	private async authenticateAndRoute(
		request: Request,
		pathAndQuery: string,
		body: string
	): Promise<Response> {
		const now = this.#now();
		const authorization = request.headers.get('authorization') ?? undefined;
		const label = request.headers.get('x-tracker-node') ?? '';
		const peer = label === '' ? '?' : label;
		const resolved = resolveHubAuth(this.#env, peer);
		if (
			!resolved ||
			!(await resolved.auth.verify(
				{ method: request.method, pathAndQuery, body },
				authorization,
				now
			))
		) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		this.#seen.set(peer, new Date(now).toISOString());
		return this.route(request, pathAndQuery, body, { peer, scoped: resolved.scoped });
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
