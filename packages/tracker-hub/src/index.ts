import { DurableObject } from 'cloudflare:workers';
import { TrackerHubRouter } from './lib/projects-sessions/protocol/TrackerHubRouter';
import { TrackerHubSqlStore } from './lib/projects-sessions/store/TrackerHubSqlStore';
import type { TrackerHubEnv } from './models/projects-sessions/TrackerHub.types';

/** Single authoritative SQLite-backed Tracker hub Durable Object. */
export class TrackerHubObject extends DurableObject<TrackerHubEnv> {
	readonly #router: TrackerHubRouter;

	constructor(state: DurableObjectState, env: TrackerHubEnv) {
		super(state, env);
		const store = new TrackerHubSqlStore(state.storage, {
			node: env.TRACKER_HUB_NODE,
			dbId: env.TRACKER_HUB_DB_ID
		});
		this.#router = new TrackerHubRouter(env, store);
	}

	fetch(request: Request): Promise<Response> {
		return this.#router.handle(request);
	}
}

/** Public Worker entrypoint forwarding requests to the authoritative TrackerHubObject. */
export default {
	fetch(request: Request, env: TrackerHubEnv): Promise<Response> {
		const name = env.TRACKER_HUB_DO_NAME || 'authoritative';
		const id = env.TRACKER_HUB.idFromName(name);
		return env.TRACKER_HUB.get(id).fetch(request);
	}
} satisfies ExportedHandler<TrackerHubEnv>;
