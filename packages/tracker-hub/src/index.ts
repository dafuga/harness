import { jobRoutes } from './lib/projects-sessions/protocol/jobRoutes';
import { JobFence } from './lib/projects-sessions/store/jobFence';
import type { JobStore } from './lib/projects-sessions/store/jobFence.types';
import { DurableObject } from 'cloudflare:workers';
import { forwardVerified } from './lib/projects-sessions/protocol/hubGate';
import { TrackerHubRouter } from './lib/projects-sessions/protocol/TrackerHubRouter';
import { TrackerHubSqlStore } from './lib/projects-sessions/store/TrackerHubSqlStore';
import type { TrackerHubEnv } from './models/projects-sessions/TrackerHub.types';

/** Single authoritative SQLite-backed Tracker hub Durable Object. */
export class TrackerHubObject extends DurableObject<TrackerHubEnv> {
	readonly #store: JobStore;
	readonly #router: TrackerHubRouter;

	constructor(state: DurableObjectState, env: TrackerHubEnv) {
		super(state, env);
		const store = new TrackerHubSqlStore(state.storage, {
			node: env.TRACKER_HUB_NODE,
			dbId: env.TRACKER_HUB_DB_ID
		});
		this.#store = Object.assign(store, {
			jobs: new JobFence(
				state.storage,
				Date.now,
				typeof env.TRACKER_JOBS_NODE === 'string' ? env.TRACKER_JOBS_NODE : undefined
			)
		});
		this.#router = new TrackerHubRouter(store);
	}

	fetch(request: Request): Promise<Response> {
		return jobRoutes(this.#store, request, () => this.#router.handle(request));
	}
}

/** Public Worker entrypoint: verifies callers with current secrets, then uses the hub object. */
export default {
	fetch(request: Request, env: TrackerHubEnv): Promise<Response> {
		const name = env.TRACKER_HUB_DO_NAME || 'authoritative';
		return forwardVerified(request, env, () =>
			env.TRACKER_HUB.get(env.TRACKER_HUB.idFromName(name))
		);
	}
} satisfies ExportedHandler<TrackerHubEnv>;
