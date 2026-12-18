export const phoneReplicaTestWorkerSource = `
import { DurableObject } from 'cloudflare:workers';
import { forwardVerified, isAdminPath, readCaller } from './lib/projects-sessions/protocol/hubGate';
import { hubErrorResponse, rawPathAndQuery, readTrackerHubBody, trackerHubResponse } from './lib/projects-sessions/protocol/hubHttp';
import { parseBody } from './lib/projects-sessions/protocol/hubRoutes';
import { TrackerHubRouter } from './lib/projects-sessions/protocol/TrackerHubRouter';
import { TrackerHubSqlStore } from './lib/projects-sessions/store/TrackerHubSqlStore';
import { routePhoneReplica } from './lib/projects-sessions/phone-replica/phoneReplicaRoutes';

const fenceSchema = \`
	CREATE TABLE IF NOT EXISTS job_fences(
		job TEXT PRIMARY KEY, owner_kind TEXT NOT NULL, generation INTEGER NOT NULL,
		holder TEXT, expires_at INTEGER NOT NULL DEFAULT 0
	);
	CREATE TABLE IF NOT EXISTS job_fence_ops(
		job TEXT NOT NULL, operation TEXT NOT NULL, result TEXT NOT NULL,
		PRIMARY KEY(job, operation)
	);
\`;

export class TrackerHubPhoneTestObject extends DurableObject {
	constructor(state, env) {
		super(state, env);
		this.storage = state.storage;
		this.env = env;
		this.nowMs = Number(env.MOCK_INITIAL_NOW || Date.now());
		this.now = () => this.nowMs;
		this.store = new TrackerHubSqlStore(state.storage, {
			node: env.TRACKER_HUB_NODE || 'cloudflare-hub',
			dbId: env.TRACKER_HUB_DB_ID,
			now: this.now
		});
		this.router = new TrackerHubRouter(this.store, this.now);
		this.storage.sql.exec(fenceSchema);
	}

	async fetch(request) {
		try { return await this.dispatch(request); }
		catch (error) { return hubErrorResponse(request, error); }
	}

	async dispatch(request) {
		const pathAndQuery = rawPathAndQuery(request.url);
		const path = pathAndQuery.split('?', 1)[0];
		if (path === '/admin/mock-clock' && request.method === 'POST') return this.advanceClock(request);
		if (path === '/admin/job-owner' && request.method === 'POST') return this.handleJobOwner(request);
		if (path === '/sync/job-fence' && request.method === 'POST') return this.handleJobFence(request);
		if (path === '/phone-replica/v1' || path === '/phone-replica/v1/write') {
			return this.handlePhone(request, pathAndQuery);
		}
		return this.router.handle(request);
	}

	async advanceClock(request) {
		const caller = readCaller(request);
		if (!caller || caller.verified !== 'admin' || this.store.isRevoked(caller.key)) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		const { advanceMs } = parseBody(await readTrackerHubBody(request));
		this.nowMs += Number(advanceMs || 0);
		return trackerHubResponse(200, { ok: true, now: this.nowMs });
	}

	async handleJobOwner(request) {
		const caller = readCaller(request);
		if (!caller || !isAdminPath('/admin/job-owner') || caller.verified !== 'admin' || this.store.isRevoked(caller.key)) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		const { job, owner, generation } = parseBody(await readTrackerHubBody(request));
		const now = this.now();
		const row = this.readFence(String(job));
		if (Number(generation) !== row.generation || (row.holder && row.expires_at > now)) {
			return trackerHubResponse(409, { allowed: false, generation: row.generation, expiresAt: row.expires_at });
		}
		const nextGen = row.generation + 1;
		this.storage.sql.exec(
			'INSERT INTO job_fences(job, owner_kind, generation, holder, expires_at) VALUES (?, ?, ?, NULL, 0) ON CONFLICT(job) DO UPDATE SET owner_kind = excluded.owner_kind, generation = excluded.generation, holder = NULL, expires_at = 0',
			String(job), String(owner), nextGen
		);
		return trackerHubResponse(200, { ok: true, job, owner, generation: nextGen });
	}

	async handleJobFence(request) {
		const caller = readCaller(request);
		if (!caller || caller.verified !== 'node' || this.store.isRevoked(caller.key)) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		const peer = request.headers.get('x-tracker-node') || '?';
		if (peer !== (this.env.TRACKER_JOBS_NODE || 'primary-mac')) {
			return trackerHubResponse(403, { error: 'not jobs node' });
		}
		return trackerHubResponse(200, this.evalFence(parseBody(await readTrackerHubBody(request))));
	}

	evalFence(input) {
		const job = String(input.job || '');
		const action = String(input.action || '');
		const owner = String(input.owner || '');
		const gen = Number(input.generation ?? -1);
		const now = this.now();
		const row = this.readFence(job);
		if (row.owner_kind !== 'mac') return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
		if (action === 'acquire') {
			if (input.db_id !== this.store.dbId || Number(input.cursor ?? -1) < this.store.maxSeq()) {
				return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
			}
			if (gen !== row.generation || (row.holder && row.holder !== owner && row.expires_at > now)) {
				return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
			}
			const nextGen = row.generation + 1;
			const expiresAt = now + 30000;
			this.storage.sql.exec('UPDATE job_fences SET generation = ?, holder = ?, expires_at = ? WHERE job = ?', nextGen, owner, expiresAt, job);
			return { allowed: true, generation: nextGen, expiresAt };
		}
		if (gen !== row.generation || row.holder !== owner || row.expires_at <= now) {
			return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
		}
		if (action === 'renew') {
			if (input.db_id !== this.store.dbId || Number(input.cursor ?? -1) < this.store.maxSeq()) {
				return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
			}
			const expiresAt = now + 30000;
			this.storage.sql.exec('UPDATE job_fences SET expires_at = ? WHERE job = ?', expiresAt, job);
			return { allowed: true, generation: row.generation, expiresAt };
		}
		if (action === 'release') {
			this.storage.sql.exec('UPDATE job_fences SET holder = NULL, expires_at = 0 WHERE job = ?', job);
			return { allowed: true, generation: row.generation, expiresAt: 0 };
		}
		if (action === 'record') {
			const op = String(input.operation || '');
			const existing = this.storage.sql.exec('SELECT result FROM job_fence_ops WHERE job = ? AND operation = ?', job, op).toArray()[0];
			if (existing) return { allowed: true, generation: row.generation, expiresAt: row.expires_at, result: existing.result };
			const result = String(input.result ?? 'ok');
			this.storage.sql.exec('INSERT INTO job_fence_ops(job, operation, result) VALUES (?, ?, ?)', job, op, result);
			return { allowed: true, generation: row.generation, expiresAt: row.expires_at, result };
		}
		return { allowed: false, generation: row.generation, expiresAt: row.expires_at };
	}

	readFence(job) {
		const row = this.storage.sql.exec('SELECT owner_kind, generation, holder, expires_at FROM job_fences WHERE job = ?', job).toArray()[0];
		if (row) return row;
		this.storage.sql.exec('INSERT INTO job_fences(job, owner_kind, generation, holder, expires_at) VALUES (?, ?, 0, NULL, 0)', job, 'off');
		return { owner_kind: 'off', generation: 0, holder: null, expires_at: 0 };
	}

	async handlePhone(request, pathAndQuery) {
		const caller = readCaller(request);
		if (!caller || caller.verified === 'admin' || this.store.isRevoked(caller.key)) {
			return trackerHubResponse(401, { error: 'unauthorized' });
		}
		const body = request.method === 'POST' ? await readTrackerHubBody(request) : '';
		const peer = request.headers.get('x-tracker-node') || '?';
		const fence = {
			run: (job, fn) => this.storage.transactionSync(() => {
				const row = this.readFence(job);
				return row.owner_kind === 'worker' ? fn(this.storage.sql, this.now()) : undefined;
			})
		};
		return routePhoneReplica(
			{ request, pathAndQuery, body, caller: { peer, scoped: caller.verified === 'node' } },
			{ storage: this.storage, dbId: this.store.dbId, hubNode: this.store.node, now: this.now, fence }
		);
	}
}

export default {
	fetch(request, env) {
		return forwardVerified(request, env, () => env.TRACKER_HUB.get(env.TRACKER_HUB.idFromName('authoritative')));
	}
};
`;
