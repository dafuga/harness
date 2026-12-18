import type {
	FenceStoreContext,
	JobFenceReply,
	JobFenceRequest,
	JobFenceState,
	JobOwnerSwitchReply,
	JobOwnerSwitchRequest,
	TimerJobFence
} from './timerFence.types';
import {
	applyMacFence,
	insertEffect,
	readFenceRow,
	readRecordedEffect,
	switchOwner
} from './timerFenceSql';

export const defaultFenceTtlMs = 30_000;

/** SQLite-backed per-job fence matching B1 (aa13pd) /sync/job-fence and /admin/job-owner. */
export class TrackerJobFenceStore implements TimerJobFence {
	readonly #storage: DurableObjectStorage;
	readonly #sql: SqlStorage;
	readonly #context: FenceStoreContext;
	readonly #ttlMs: number;

	constructor(storage: DurableObjectStorage, context: FenceStoreContext) {
		this.#storage = storage;
		this.#sql = storage.sql;
		this.#context = context;
		this.#ttlMs = context.ttlMs ?? defaultFenceTtlMs;
	}

	readState(job: string): JobFenceState {
		return readFenceRow(this.#sql, job);
	}

	isWorkerOwned(job: string, now: number): boolean {
		const row = readFenceRow(this.#sql, job);
		return row.ownerRole === 'worker' && (row.holder === null || row.expiresAt <= now);
	}

	workerGeneration(job: string, now: number): number | undefined {
		const row = readFenceRow(this.#sql, job);
		if (row.ownerRole !== 'worker') return undefined;
		if (row.holder !== null && row.expiresAt > now) return undefined;
		return row.generation;
	}

	run<T>(job: string, fn: (sql: SqlStorage, now: number) => T): T | undefined {
		const now = this.#context.now();
		return this.#storage.transactionSync(() => {
			if (!this.isWorkerOwned(job, now)) return undefined;
			return fn(this.#sql, now);
		});
	}

	hasRecordedEffect(job: string, operation: string): boolean {
		return readRecordedEffect(this.#sql, job, operation) !== undefined;
	}

	recordWorkerEffect(job: string, generation: number, operation: string, result: string): boolean {
		const now = this.#context.now();
		return this.#storage.transactionSync(() => {
			const row = readFenceRow(this.#sql, job);
			if (row.ownerRole !== 'worker' || row.generation !== generation) return false;
			if (readRecordedEffect(this.#sql, job, operation) !== undefined) return false;
			insertEffect(this.#sql, { job, operation, owner: 'worker', generation, result, now });
			return true;
		});
	}

	setJobOwner(request: JobOwnerSwitchRequest): JobOwnerSwitchReply {
		const now = this.#context.now();
		return this.#storage.transactionSync(() => switchOwner(this.#sql, request, now));
	}

	handleMacFence(request: JobFenceRequest): JobFenceReply {
		const now = this.#context.now();
		return this.#storage.transactionSync(() =>
			applyMacFence(this.#sql, request, {
				now,
				ttlMs: this.#ttlMs,
				dbId: this.#context.dbId(),
				maxSeq: this.#context.maxSeq()
			})
		);
	}
}
