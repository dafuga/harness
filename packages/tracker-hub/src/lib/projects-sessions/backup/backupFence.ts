import type { InMemoryJobFenceOptions, JobFenceState } from './backupInternal.types';
import type {
	TrackerBackupJobOwner,
	TrackerJobFenceClient,
	TrackerJobFenceReply,
	TrackerJobFenceRequest,
	TrackerJobOwnerChange
} from './backupTypes';

export type { InMemoryJobFenceOptions };

/**
 * In-memory reference implementation of B1 aa13pd's /sync/job-fence & /admin/job-owner contract.
 * Enforces single-owner leases, CAS generation increments, holder binding, stale cursor rejection,
 * idempotent effect recording across restarts/owners, and release/expiry before handoff.
 */
export class InMemoryJobFence implements TrackerJobFenceClient {
	readonly #now: () => number;
	readonly #ttlMs: number;
	readonly #hubCursor?: () => { db_id: string; maxSeq: number };
	readonly #jobs = new Map<string, JobFenceState>();

	constructor(options: InMemoryJobFenceOptions = {}) {
		this.#now = options.now ?? Date.now;
		this.#ttlMs = options.ttlMs ?? 60_000;
		this.#hubCursor = options.hubCursor;
		for (const [job, owner] of Object.entries(options.initialOwners ?? {})) {
			this.#jobs.set(job, emptyFenceState(owner));
		}
	}

	async fence(request: TrackerJobFenceRequest): Promise<TrackerJobFenceReply> {
		const state = this.ensureJob(request.job);
		const now = this.#now();
		expireIfNeeded(state, now);
		if (request.action === 'acquire') {
			return handleAcquire(state, request, now, { ttlMs: this.#ttlMs, hubCursor: this.#hubCursor });
		}
		if (request.action === 'renew') {
			return handleRenew(state, request, now, { ttlMs: this.#ttlMs, hubCursor: this.#hubCursor });
		}
		if (request.action === 'release') return handleRelease(state, request);
		return handleRecord(state, request);
	}

	async setOwner(change: TrackerJobOwnerChange): Promise<TrackerJobFenceReply> {
		const state = this.ensureJob(change.job);
		const now = this.#now();
		if (state.holder && state.expiresAt > now) {
			return reply(false, state, 'active lease must be released or expire before handoff');
		}
		if (change.generation !== state.generation) {
			return reply(false, state, 'stale generation on owner change');
		}
		state.owner = change.owner;
		state.holder = null;
		state.expiresAt = 0;
		state.generation += 1;
		return reply(true, state);
	}

	async status(job: string) {
		const state = this.ensureJob(job);
		const now = this.#now();
		const active = state.holder && state.expiresAt > now;
		return {
			job,
			owner: state.owner,
			generation: state.generation,
			holder: active ? state.holder : null,
			expiresAt: active ? state.expiresAt : 0
		};
	}

	private ensureJob(job: string): JobFenceState {
		let state = this.#jobs.get(job);
		if (!state) {
			state = emptyFenceState('off');
			this.#jobs.set(job, state);
		}
		return state;
	}
}

function expireIfNeeded(state: JobFenceState, now: number): void {
	if (state.holder && state.expiresAt <= now) {
		state.holder = null;
		state.expiresAt = 0;
	}
}

function handleAcquire(
	state: JobFenceState,
	request: TrackerJobFenceRequest,
	now: number,
	config: { ttlMs: number; hubCursor?: () => { db_id: string; maxSeq: number } }
): TrackerJobFenceReply {
	const expectedOwner = ownerForHolder(request.holder);
	if (state.owner !== expectedOwner) {
		return reply(false, state, `job owned by ${state.owner}, not ${expectedOwner}`);
	}
	if (request.generation !== state.generation) return reply(false, state, 'stale generation');
	const cursorError = checkCursor(request, config.hubCursor);
	if (cursorError) return reply(false, state, cursorError);
	if (state.holder && state.holder !== request.holder) {
		return reply(false, state, 'lease held by another process');
	}
	state.holder = request.holder;
	state.generation += 1;
	state.expiresAt = now + config.ttlMs;
	return reply(true, state);
}

function handleRenew(
	state: JobFenceState,
	request: TrackerJobFenceRequest,
	now: number,
	config: { ttlMs: number; hubCursor?: () => { db_id: string; maxSeq: number } }
): TrackerJobFenceReply {
	if (!isActiveHolder(state, request)) return reply(false, state, 'stale lease on renew');
	const cursorError = checkCursor(request, config.hubCursor);
	if (cursorError) return reply(false, state, cursorError);
	state.expiresAt = now + config.ttlMs;
	return reply(true, state);
}

function handleRelease(
	state: JobFenceState,
	request: TrackerJobFenceRequest
): TrackerJobFenceReply {
	if (!isActiveHolder(state, request)) return reply(false, state, 'stale lease on release');
	state.holder = null;
	state.expiresAt = 0;
	return reply(true, state);
}

function handleRecord(state: JobFenceState, request: TrackerJobFenceRequest): TrackerJobFenceReply {
	const existing = state.records.get(request.operation);
	if (existing !== undefined) return { ...reply(true, state, 'replayed'), result: existing };
	if (!isActiveHolder(state, request)) return reply(false, state, 'stale lease on record');
	if (request.result === undefined) return reply(true, state);
	state.records.set(request.operation, request.result);
	return { ...reply(true, state), result: request.result };
}

function checkCursor(
	request: TrackerJobFenceRequest,
	hubCursor?: () => { db_id: string; maxSeq: number }
): string | null {
	if (!hubCursor || request.db_id === undefined || request.cursor === undefined) return null;
	const current = hubCursor();
	if (request.db_id !== current.db_id) return 'db_id mismatch';
	if (request.cursor < current.maxSeq) return 'stale cursor';
	return null;
}

function emptyFenceState(owner: TrackerBackupJobOwner): JobFenceState {
	return { owner, generation: 0, holder: null, expiresAt: 0, records: new Map() };
}

function ownerForHolder(holder: string): TrackerBackupJobOwner {
	return holder.startsWith('worker:') ? 'worker' : 'mac';
}

function isActiveHolder(state: JobFenceState, request: TrackerJobFenceRequest): boolean {
	return (
		state.holder !== null &&
		state.holder === request.holder &&
		state.generation === request.generation
	);
}

function reply(allowed: boolean, state: JobFenceState, reason?: string): TrackerJobFenceReply {
	return {
		allowed,
		generation: state.generation,
		expiresAt: state.expiresAt,
		owner: state.owner,
		...(reason ? { reason } : {})
	};
}
