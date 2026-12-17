import type { JobFence } from '../store/jobFence';
import type { JobState } from '../store/jobFence.types';
import type { ChiefFenceState, ChiefJobFence, ChiefJobOwner } from './chiefAlerts.types';

/** Adapts B1's authoritative SQLite JobFence (`job_owners`) to ChiefAlertsService. */
export class SqlChiefJobFence implements ChiefJobFence {
	readonly #storage: DurableObjectStorage;
	readonly #jobs: JobFence;
	readonly #now: () => number;

	constructor(storage: DurableObjectStorage, jobs: JobFence, now: () => number = Date.now) {
		this.#storage = storage;
		this.#jobs = jobs;
		this.#now = now;
	}

	state(job: string): ChiefFenceState {
		const row = this.#storage.sql
			.exec<JobState>(
				'SELECT owner, generation, holder, expires FROM job_owners WHERE job = ?',
				job
			)
			.toArray()[0];
		if (!row) {
			return { job, owner: 'off', generation: 0, leaseHolder: null, leaseExpiresAt: 0 };
		}
		return {
			job,
			owner: toChiefOwner(row.owner),
			generation: Number(row.generation),
			leaseHolder: row.holder ? row.holder : null,
			leaseExpiresAt: Number(row.expires)
		};
	}

	run<T>(
		job: string,
		work: (sql: SqlStorage, now: number, generation: number) => T
	): T | undefined {
		return this.#jobs.run(job, work);
	}

	verifyWorker(job: string, generation: number): boolean {
		const row = this.state(job);
		return (
			row.owner === 'worker' && row.generation === generation && row.leaseExpiresAt <= this.#now()
		);
	}
}

function toChiefOwner(value: string): ChiefJobOwner {
	if (value === 'mac' || value === 'worker') return value;
	return 'off';
}
