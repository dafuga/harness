import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
	JobFenceReply,
	JobFenceRequest,
	JobFenceState,
	JobOwnerMode,
	JobOwnerSwitchReply,
	JobOwnerSwitchRequest,
	TrackerJobFence,
	TrackerJobName
} from '../../src/lib/projects-sessions/reviews-drafts/jobFence.types';

const FENCE_TTL_MS = 30_000;

export function createSqliteDoStorage(db: DatabaseSync): DurableObjectStorage {
	const sql = {
		exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
			if (bindings.length === 0 && query.includes(';')) {
				db.exec(query);
				return cursorOf<T>([]);
			}
			const stmt = db.prepare(query);
			const params = bindings as SQLInputValue[];
			const wantsRows = /^\s*SELECT\b/i.test(query) || /\bRETURNING\b/i.test(query);
			if (wantsRows) return cursorOf<T>(stmt.all(...params) as T[]);
			stmt.run(...params);
			return cursorOf<T>([]);
		}
	} as unknown as SqlStorage;

	return {
		sql,
		transactionSync<T>(fn: () => T): T {
			db.exec('BEGIN IMMEDIATE');
			try {
				const result = fn();
				db.exec('COMMIT');
				return result;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		}
	} as unknown as DurableObjectStorage;
}

function cursorOf<T>(rows: T[]) {
	return {
		toArray: () => rows,
		one: () => {
			if (rows.length === 0) throw new Error('expected one row');
			return rows[0];
		}
	};
}

export function createSqlJobFence(
	sql: SqlStorage,
	now: () => number,
	initialOwners: Partial<Record<TrackerJobName, JobOwnerMode>>
): TrackerJobFence {
	initFenceTables(sql, initialOwners);
	return {
		fence: (req) => applyFenceAction(sql, now(), req),
		setOwner: (req) => applyOwnerSwitch(sql, now(), req),
		ownerOf: (job) => readFenceOwner(sql, job)
	};
}

function initFenceTables(
	sql: SqlStorage,
	initialOwners: Partial<Record<TrackerJobName, JobOwnerMode>>
) {
	sql.exec(
		`CREATE TABLE IF NOT EXISTS b4_job_owners (job TEXT PRIMARY KEY, owner TEXT NOT NULL, generation INTEGER NOT NULL, expires_at INTEGER NOT NULL, holder TEXT);
		 CREATE TABLE IF NOT EXISTS b4_job_fence_records (job TEXT NOT NULL, operation TEXT NOT NULL, result TEXT, recorded_at INTEGER NOT NULL, PRIMARY KEY(job, operation));`
	);
	for (const [job, owner] of Object.entries(initialOwners)) {
		sql.exec(
			'INSERT OR IGNORE INTO b4_job_owners(job, owner, generation, expires_at, holder) VALUES (?, ?, 0, 0, NULL)',
			job,
			owner
		);
	}
}

function readFenceOwner(sql: SqlStorage, job: TrackerJobName): JobFenceState {
	const row = sql
		.exec<{
			owner: JobOwnerMode;
			generation: number;
			expires_at: number;
			holder: string | null;
		}>('SELECT owner, generation, expires_at, holder FROM b4_job_owners WHERE job = ?', job)
		.toArray()[0];
	if (row) {
		return {
			owner: row.owner,
			generation: Number(row.generation),
			expiresAt: Number(row.expires_at),
			holder: row.holder
		};
	}
	sql.exec(
		'INSERT INTO b4_job_owners(job, owner, generation, expires_at, holder) VALUES (?, ?, 0, 0, NULL)',
		job,
		'mac'
	);
	return { owner: 'mac', generation: 0, expiresAt: 0, holder: null };
}

function applyFenceAction(sql: SqlStorage, ts: number, req: JobFenceRequest): JobFenceReply {
	const state = readFenceOwner(sql, req.job);
	const caller = req.owner ?? 'worker';
	if (req.action === 'acquire') return acquireFence(sql, ts, req, state);
	const active =
		state.owner === caller &&
		state.holder === req.holder &&
		state.generation === req.generation &&
		state.expiresAt > ts;
	if (!active) return { allowed: false, generation: state.generation, expiresAt: state.expiresAt };
	if (req.action === 'renew') {
		const expiresAt = ts + FENCE_TTL_MS;
		sql.exec('UPDATE b4_job_owners SET expires_at = ? WHERE job = ?', expiresAt, req.job);
		return { allowed: true, generation: state.generation, expiresAt };
	}
	if (req.action === 'release') {
		sql.exec('UPDATE b4_job_owners SET expires_at = 0, holder = NULL WHERE job = ?', req.job);
		return { allowed: true, generation: state.generation, expiresAt: 0 };
	}
	return recordFenceOp(sql, ts, req, state);
}

function acquireFence(
	sql: SqlStorage,
	ts: number,
	req: JobFenceRequest,
	state: JobFenceState
): JobFenceReply {
	const caller = req.owner ?? 'worker';
	if (state.owner !== caller || state.expiresAt > ts || req.generation !== state.generation) {
		return { allowed: false, generation: state.generation, expiresAt: state.expiresAt };
	}
	const nextGen = state.generation + 1;
	const expiresAt = ts + FENCE_TTL_MS;
	sql.exec(
		'UPDATE b4_job_owners SET generation = ?, expires_at = ?, holder = ? WHERE job = ?',
		nextGen,
		expiresAt,
		req.holder,
		req.job
	);
	return { allowed: true, generation: nextGen, expiresAt };
}

function recordFenceOp(
	sql: SqlStorage,
	ts: number,
	req: JobFenceRequest,
	state: JobFenceState
): JobFenceReply {
	const existing = sql
		.exec<{
			result: string | null;
		}>(
			'SELECT result FROM b4_job_fence_records WHERE job = ? AND operation = ?',
			req.job,
			req.operation
		)
		.toArray()[0];
	if (existing) {
		return {
			allowed: false,
			duplicate: true,
			generation: state.generation,
			expiresAt: state.expiresAt,
			result: existing.result ?? undefined
		};
	}
	sql.exec(
		'INSERT INTO b4_job_fence_records(job, operation, result, recorded_at) VALUES (?, ?, ?, ?)',
		req.job,
		req.operation,
		req.result ?? null,
		ts
	);
	return {
		allowed: true,
		generation: state.generation,
		expiresAt: state.expiresAt,
		result: req.result
	};
}

function applyOwnerSwitch(
	sql: SqlStorage,
	ts: number,
	req: JobOwnerSwitchRequest
): JobOwnerSwitchReply {
	const state = readFenceOwner(sql, req.job);
	if (req.generation !== state.generation || state.expiresAt > ts) {
		return {
			allowed: false,
			owner: state.owner,
			generation: state.generation,
			expiresAt: state.expiresAt
		};
	}
	const nextGen = state.generation + 1;
	sql.exec(
		'UPDATE b4_job_owners SET owner = ?, generation = ?, expires_at = 0, holder = NULL WHERE job = ?',
		req.owner,
		nextGen,
		req.job
	);
	return { allowed: true, owner: req.owner, generation: nextGen, expiresAt: 0 };
}
