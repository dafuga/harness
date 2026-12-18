import type { JobState, JobDecision, JobInput, MacAuth, MacJob, WorkerJob } from './jobFence.types';

const ttl = 30000;
const jobs = new Set([
	'mac-supervisor',
	'starts',
	'claims',
	'landing',
	'chief',
	'reviews',
	'drafts',
	'web-push',
	'reminders',
	'ignore-expiry',
	'recurring',
	'backup',
	'model-status',
	'phone-replica'
]);

function read(sql: SqlStorage, job: string): JobState {
	const row = sql
		.exec<JobState>('SELECT owner,generation,holder,expires FROM job_owners WHERE job=?', job)
		.toArray()[0];
	return row ?? { owner: 'off', generation: 0, holder: '', expires: 0 };
}
function decision(row: JobState, allowed = false): JobDecision {
	return { allowed, generation: row.generation, expiresAt: row.expires };
}
function write(sql: SqlStorage, job: string, row: JobState) {
	sql.exec(
		'INSERT OR REPLACE INTO job_owners(job,owner,generation,holder,expires) VALUES(?,?,?,?,?)',
		job,
		row.owner,
		row.generation,
		row.holder,
		row.expires
	);
	return decision(row, true);
}

/** The only place Mac processes and synchronous Worker jobs change ownership. */
export class JobFence {
	constructor(
		private readonly storage: DurableObjectStorage,
		private readonly now: () => number,
		private readonly mac?: string,
		private readonly onChange?: (job: string) => void
	) {}

	/** The Worker holds the SQLite transaction until the effect and its receipt commit together. */
	run<T>(job: string, work: WorkerJob<T>): T | undefined {
		return this.storage.transactionSync(() => {
			const { sql } = this.storage;
			const row = read(sql, job);
			if (row.owner !== 'worker') return undefined;
			const result = work(sql, this.now(), row.generation);
			if (result instanceof Promise) throw new Error('Worker job must be synchronous');
			return result;
		});
	}

	/** Reads authoritative state only while a Mac lease is active for `job`. */
	readMac<T>(job: string, work: MacJob<T>): T | undefined {
		return this.storage.transactionSync(() => {
			const { sql } = this.storage;
			const row = read(sql, job);
			const now = this.now();
			if (row.owner !== 'mac' || !row.holder || row.expires <= now) return undefined;
			return work(sql, now, {
				holder: row.holder,
				generation: row.generation,
				expires: row.expires
			});
		});
	}

	/** Runs synchronously inside SQLite only for the signed Mac holding the active lease. */
	runMac<T>(job: string, auth: MacAuth, work: MacJob<T>): T | undefined {
		if (!this.mac || auth.peer !== this.mac) return undefined;
		return this.readMac(job, (sql, now, lease) =>
			lease.holder === auth.owner && lease.generation === auth.generation
				? work(sql, now, lease)
				: undefined
		);
	}

	select(input: JobInput, canSwitch?: (sql: SqlStorage, job: string) => boolean) {
		const reply = this.change(input, (row, job) => {
			const { owner } = input;
			if (owner !== 'mac' && owner !== 'worker' && owner !== 'off') return decision(row);
			// Imported claims already belong to this Worker before the first owner selection.
			const adopting = adoptsClaims(job, owner, row);
			if (!adopting && canSwitch && !canSwitch(this.storage.sql, job)) return decision(row);
			if (row.expires > this.now() || (job === 'mac-supervisor' && owner === 'worker'))
				return decision(row);
			const generation = row.generation + 1;
			return write(this.storage.sql, job, { owner, generation, expires: 0, holder: '' });
		});
		if (reply.allowed && typeof input.job === 'string') this.onChange?.(input.job);
		return reply;
	}

	request(peer: string, input: JobInput, dbId: string) {
		const reply = this.change(input, (row, job) => {
			if (peer !== this.mac || row.owner !== 'mac') return decision(row);
			const { sql } = this.storage;
			const { owner, action, operation } = input;
			if (!identifier(owner) || !identifier(operation)) return decision(row);
			if (action === 'acquire' || action === 'renew') {
				const q = 'SELECT coalesce(max(seq),0) AS cursor FROM ops';
				if (input.db_id !== dbId || input.cursor !== sql.exec<{ cursor: number }>(q).one().cursor)
					return decision(row);
			}
			return macAction(sql, { job, row, now: this.now() }, { ...input, owner, operation });
		});
		const changed = input.action === 'acquire' || input.action === 'release';
		if (reply.allowed && typeof input.job === 'string' && changed) this.onChange?.(input.job);
		return reply;
	}

	private change(input: JobInput, apply: (row: JobState, job: string) => JobDecision) {
		return this.storage.transactionSync(() => {
			const { job, generation } = input;
			if (typeof job !== 'string' || !jobs.has(job))
				return { allowed: false, generation: 0, expiresAt: 0 };
			const row = read(this.storage.sql, job);
			return generation === row.generation ? apply(row, job) : decision(row);
		});
	}
}

function identifier(value: unknown): value is string {
	return typeof value === 'string' && value.length <= 512 && value.trim().length > 0;
}

function macAction(
	sql: SqlStorage,
	{ job, row, now }: { job: string; row: JobState; now: number },
	input: JobInput & { owner: string; operation: string }
) {
	const { owner, action, operation, result } = input;
	if (action === 'acquire') {
		if (row.expires > now) return decision(row);
		return write(sql, job, {
			...row,
			generation: row.generation + 1,
			holder: owner,
			expires: now + ttl
		});
	}
	if (row.expires <= now || row.holder !== owner) return decision(row);
	if (action === 'release') return write(sql, job, { ...row, expires: 0, holder: '' });
	if (action === 'renew') {
		if (!freshRenewal(sql, job, { generation: row.generation, operation }, now))
			return decision(row);
		return write(sql, job, { ...row, expires: now + ttl });
	}
	return recordMac(sql, job, row, { action, result, operation });
}
function recordMac(
	sql: SqlStorage,
	job: string,
	row: JobState,
	{ action, result, operation }: { action: unknown; result: unknown; operation: string }
) {
	if (action !== 'record' || typeof result !== 'string' || result.length > 4096)
		return decision(row);
	const previous = recordJobResult(sql, job, operation, result);
	return { ...decision(row, previous === undefined), result: previous ?? result };
}

/** A stable effect key spans expiry, restarts and changes of execution platform. */
export function recordJobResult(sql: SqlStorage, job: string, operation: string, result: string) {
	return receipt(sql, job, JSON.stringify(['effect', operation]), result);
}
export function jobResult(sql: SqlStorage, job: string, operation: string) {
	return readReceipt(sql, job, JSON.stringify(['effect', operation]));
}
function receipt(sql: SqlStorage, job: string, key: string, result: string) {
	const previous = readReceipt(sql, job, key);
	if (previous === undefined)
		sql.exec('INSERT INTO job_receipts(job,operation,result) VALUES(?,?,?)', job, key, result);
	return previous;
}

// TrackerHMAC permits five minutes of skew in either direction. A signed renewal
// can be replayed for at most ten minutes from first acceptance.
function freshRenewal(
	sql: SqlStorage,
	job: string,
	{ generation, operation }: { generation: number; operation: string },
	now: number
) {
	sql.exec('DELETE FROM job_renewals WHERE expires < ?', now);
	return (
		sql
			.exec(
				'INSERT OR IGNORE INTO job_renewals(job,generation,operation,expires) VALUES (?,?,?,?) RETURNING operation',
				job,
				generation,
				operation,
				now + 600000
			)
			.toArray().length === 1
	);
}

function readReceipt(sql: SqlStorage, job: string, key: string) {
	return sql
		.exec<{
			result: string;
		}>('SELECT result FROM job_receipts WHERE job=? AND operation=?', job, key)
		.toArray()[0]?.result;
}
function adoptsClaims(job: string, owner: string, row: JobState) {
	return job === 'claims' && owner === 'worker' && row.generation === 0;
}
