import { backfillStarts } from './lib/projects-sessions/store/trackerHubSchema';
import type { TimerDispatcherOptions } from './lib/projects-sessions/timers/timerInternals.types';
import { DurableObject } from 'cloudflare:workers';
import {
	ChiefAlertsService,
	readChiefConfig
} from './lib/projects-sessions/chief/ChiefAlertsService';
import { SqlChiefJobFence } from './lib/projects-sessions/chief/SqlChiefJobFence';
import {
	dispatchCommentTasks,
	isCommentTasksPath
} from './lib/projects-sessions/comment-tasks/commentTasksRoutes';
import {
	dispatchComputerMode,
	isComputerModePath
} from './lib/projects-sessions/protocol/computerModeDispatch';
import { forwardVerified } from './lib/projects-sessions/protocol/hubGate';
import { rawPathAndQuery } from './lib/projects-sessions/protocol/hubHttp';
import { jobRoutes } from './lib/projects-sessions/protocol/jobRoutes';
import { MacStartPermitRelay } from './lib/projects-sessions/protocol/macStartPermits';
import { TrackerHubRouter } from './lib/projects-sessions/protocol/TrackerHubRouter';
import { workerJobs } from './lib/projects-sessions/protocol/workerJobs';
import { jobsEnabled, scheduledJobs } from './lib/projects-sessions/protocol/workerSchedule';
import { JobFence } from './lib/projects-sessions/store/jobFence';
import type { JobStore } from './lib/projects-sessions/store/jobFence.types';
import { TrackerHubSqlStore } from './lib/projects-sessions/store/TrackerHubSqlStore';
import type { TrackerHubEnv } from './models/projects-sessions/TrackerHub.types';

/** Single authoritative SQLite-backed Tracker hub Durable Object. */
export class TrackerHubObject extends DurableObject<TrackerHubEnv> {
	readonly #store: JobStore;
	readonly #router: TrackerHubRouter;
	readonly #chief: ChiefAlertsService;

	constructor(state: DurableObjectState, env: TrackerHubEnv) {
		super(state, env);
		const store = new TrackerHubSqlStore(state.storage, {
			node: env.TRACKER_HUB_NODE,
			dbId: env.TRACKER_HUB_DB_ID
		});
		const startsRelay = new MacStartPermitRelay();
		const jobs = new JobFence(
			state.storage,
			Date.now,
			typeof env.TRACKER_JOBS_NODE === 'string' ? env.TRACKER_JOBS_NODE : undefined,
			(job) => startsRelay.invalidate(job)
		);
		this.#store = Object.assign(store, { jobs, startsRelay });
		this.#chief = new ChiefAlertsService({
			storage: state.storage,
			node: store.node,
			config: readChiefConfig(env),
			fence: new SqlChiefJobFence(state.storage, jobs, Date.now)
		});
		this.#router = new TrackerHubRouter(store, Date.now, this.#chief);
	}

	#indexing = false;
	#indexed = false;

	async #indexStarts() {
		this.#indexing = true;
		try {
			for (let i = 0; i < 50; i++) {
				if (!backfillStarts(this.ctx.storage)) {
					this.#indexed = true;
					return;
				}
				await new Promise((resolve) => setTimeout(resolve, 30));
			}
		} finally {
			this.#indexing = false;
		}
	}

	async fetch(request: Request): Promise<Response> {
		if (!this.#indexed && !this.#indexing) this.ctx.waitUntil(this.#indexStarts());
		if (isComputerModePath(rawPathAndQuery(request.url))) {
			return dispatchComputerMode(request, {
				state: this.ctx,
				store: this.#store,
				env: this.env
			});
		}
		if (isCommentTasksPath(rawPathAndQuery(request.url))) {
			return dispatchCommentTasks(request, {
				state: this.ctx,
				env: this.env,
				hubNode: this.#store.node,
				isRevoked: (fingerprint) => this.#store.isRevoked(fingerprint)
			});
		}
		const response = await workerJobs(
			request,
			{ state: this.ctx, store: this.#store, env: this.env },
			() => jobRoutes(this.#store, request, () => this.#router.handle(request))
		);
		if (request.method === 'POST' && response.ok && isJobOwnerPath(request.url)) {
			await this.#chief.scheduleIfWorkerOwned();
		}
		return response;
	}

	protected productionSinks?: () => TimerDispatcherOptions['sinks'];

	async tick(): Promise<void> {
		await this.ctx.blockConcurrencyWhile(() =>
			scheduledJobs(this.ctx.storage, this.#store, this.env, this.productionSinks)
		);
		await this.#chief.onAlarm();
	}

	async alarm(): Promise<void> {
		await this.tick();
	}
}

function isJobOwnerPath(url: string): boolean {
	return new URL(url).pathname === '/admin/job-owner';
}

/** Public Worker entrypoint: verifies callers with current secrets, then uses the hub object. */
export default {
	async scheduled(_controller, env) {
		if (!jobsEnabled(env)) return;
		const hub = env.TRACKER_HUB as unknown as DurableObjectNamespace<TrackerHubObject>;
		await hub.get(hub.idFromName(env.TRACKER_HUB_DO_NAME!)).tick();
	},
	fetch(request: Request, env: TrackerHubEnv): Promise<Response> {
		const name = env.TRACKER_HUB_DO_NAME || 'authoritative';
		return forwardVerified(request, env, () =>
			env.TRACKER_HUB.get(env.TRACKER_HUB.idFromName(name))
		);
	}
} satisfies ExportedHandler<TrackerHubEnv>;
