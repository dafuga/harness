import {
	applyFenceAcquire,
	applyFenceRecord,
	applyFenceRelease,
	applyFenceRenew,
	ensureFenceRow,
	fenceReply
} from './fenceOperations';
import type {
	JobFenceOwner,
	JobFenceReply,
	JobFenceRequest,
	JobOwnerSwitchReply,
	JobOwnerSwitchRequest,
	ModelStatusFencePort
} from './modelStatus.types';

const fenceSchemaSql = `
CREATE TABLE IF NOT EXISTS job_fences(
	job TEXT PRIMARY KEY,
	owner TEXT NOT NULL,
	generation INTEGER NOT NULL,
	holder TEXT,
	expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS job_fence_effects(
	job TEXT NOT NULL,
	operation TEXT NOT NULL,
	generation INTEGER NOT NULL,
	result TEXT NOT NULL,
	recorded_at INTEGER NOT NULL,
	PRIMARY KEY(job, operation)
);
`;

const defaultLeaseTtlMs = 30_000;

/** SQLite-backed per-job fence matching Branch B1's /sync/job-fence and /admin/job-owner contract. */
export class ModelStatusFenceStore implements ModelStatusFencePort {
	readonly #storage: DurableObjectStorage;
	readonly #sql: SqlStorage;
	readonly #now: () => number;
	readonly #ttlMs: number;
	readonly #defaultOwner: JobFenceOwner;

	constructor(
		storage: DurableObjectStorage,
		options: { now?: () => number; ttlMs?: number; defaultOwner?: JobFenceOwner } = {}
	) {
		this.#storage = storage;
		this.#sql = storage.sql;
		this.#now = options.now ?? Date.now;
		this.#ttlMs = options.ttlMs ?? defaultLeaseTtlMs;
		this.#defaultOwner = options.defaultOwner ?? 'mac';
		this.#storage.transactionSync(() => this.#sql.exec(fenceSchemaSql));
	}

	stateOf(job: string) {
		const row = ensureFenceRow(this.#sql, job, this.#defaultOwner);
		return {
			owner: row.owner as JobFenceOwner,
			generation: Number(row.generation),
			holder: row.holder ? String(row.holder) : null,
			expiresAt: Number(row.expires_at)
		};
	}

	switchOwner(request: JobOwnerSwitchRequest): JobOwnerSwitchReply {
		return this.#storage.transactionSync(() => {
			const row = ensureFenceRow(this.#sql, request.job, this.#defaultOwner);
			const current = {
				job: request.job,
				owner: row.owner as JobFenceOwner,
				generation: Number(row.generation)
			};
			if (request.generation !== current.generation) {
				return { ok: false, ...current, reason: 'stale generation' };
			}
			if (row.holder && Number(row.expires_at) > this.#now()) {
				return {
					ok: false,
					...current,
					reason: 'active lease must be released or expire before handoff'
				};
			}
			const nextGen = current.generation + 1;
			this.#sql.exec(
				'UPDATE job_fences SET owner = ?, generation = ?, holder = NULL, expires_at = 0 WHERE job = ?',
				request.owner,
				nextGen,
				request.job
			);
			return { ok: true, job: request.job, owner: request.owner, generation: nextGen };
		});
	}

	fence(
		request: JobFenceRequest,
		actor: { owner: 'mac' | 'worker'; dbId: string; maxSeq: number }
	): JobFenceReply {
		return this.#storage.transactionSync(() => {
			const row = ensureFenceRow(this.#sql, request.job, this.#defaultOwner);
			if (row.owner !== actor.owner) {
				return fenceReply(row, false, { reason: `job owned by ${row.owner}` });
			}
			const ctx = { dbId: actor.dbId, maxSeq: actor.maxSeq, now: this.#now(), ttlMs: this.#ttlMs };
			switch (request.action) {
				case 'acquire':
					return applyFenceAcquire(this.#sql, row, request, ctx);
				case 'renew':
					return applyFenceRenew(this.#sql, row, request, ctx);
				case 'release':
					return applyFenceRelease(this.#sql, row, request);
				case 'record':
					return applyFenceRecord(this.#sql, row, request, ctx.now);
			}
		});
	}
}
