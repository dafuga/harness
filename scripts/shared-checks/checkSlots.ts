// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { checkSlotWeight } from './checkScheduling';
import type { ClaimedSlotRun, SlotLock } from './checkSlots.types';
import type { CheckRequest } from './sharedCheck.types';

export type { ClaimedSlotRun };

export function ensureSlotSchema(db: Database): void {
	db.exec(`CREATE TABLE IF NOT EXISTS active_runs (
		run_id TEXT PRIMARY KEY,
		slots INTEGER NOT NULL,
		lock_slots TEXT NOT NULL,
		started_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS claimed_requests (
		request_id TEXT PRIMARY KEY,
		run_id TEXT NOT NULL
	);`);
}

export function activeSlotCount(db: Database, home: string): number {
	reapDeadRuns(db, home);
	return sumActiveSlots(db);
}

export function hasClaimableBatch(db: Database, home: string, capacity: number): boolean {
	reapDeadRuns(db, home);
	const first = unclaimedPending(db, 1)[0];
	return Boolean(
		first && sumActiveSlots(db) + checkSlotWeight(first.release, capacity) <= capacity
	);
}

export function claimBatchRun(options: {
	db: Database;
	home: string;
	capacity: number;
	compatible: (first: CheckRequest, next: CheckRequest) => boolean;
}): ClaimedSlotRun | undefined {
	const { db, home, capacity, compatible } = options;
	return db
		.transaction(() => {
			reapDeadRuns(db, home);
			const waiting = unclaimedPending(db);
			const first = waiting[0];
			if (!first) return undefined;
			const needed = checkSlotWeight(first.release, capacity);
			if (sumActiveSlots(db) + needed > capacity) return undefined;
			const acquired = acquireSlotLocks(home, usedSlotIndices(db), needed, capacity);
			if (!acquired) return undefined;
			const batch = waiting.filter((request) => compatible(first, request)).slice(0, 24);
			const runId = persistClaimedRun(db, needed, acquired, batch);
			return { runId, batch, locks: acquired.map(({ lock }) => lock) };
		})
		.immediate();
}

export function claimExternalSlot(options: {
	db: Database;
	home: string;
	capacity: number;
	slots: number;
}): { runId: string; locks: Database[] } | undefined {
	const { db, home, capacity, slots } = options;
	return db
		.transaction(() => {
			reapDeadRuns(db, home);
			if (unclaimedPending(db, 1).length > 0 || sumActiveSlots(db) + slots > capacity)
				return undefined;
			const acquired = acquireSlotLocks(home, usedSlotIndices(db), slots, capacity);
			if (!acquired) return undefined;
			const runId = persistClaimedRun(db, slots, acquired, []);
			return { runId, locks: acquired.map(({ lock }) => lock) };
		})
		.immediate();
}

export function releaseSlotRun(db: Database, runId: string, locks: readonly Database[]): void {
	try {
		db.transaction(() => {
			db.query('DELETE FROM claimed_requests WHERE run_id = ?').run(runId);
			db.query('DELETE FROM active_runs WHERE run_id = ?').run(runId);
		}).immediate();
	} finally {
		closeLocks(locks);
	}
}

export async function withReportLock(home: string, action: () => Promise<void>): Promise<void> {
	const latch = new Database(join(home, 'report.sqlite'));
	try {
		latch.exec('PRAGMA busy_timeout=5000');
		latch.exec('BEGIN IMMEDIATE');
		await action();
	} finally {
		latch.close();
	}
}

function persistClaimedRun(
	db: Database,
	slots: number,
	acquired: readonly SlotLock[],
	batch: readonly CheckRequest[]
): string {
	const runId = randomUUID();
	try {
		db.query(
			'INSERT INTO active_runs (run_id, slots, lock_slots, started_at) VALUES (?, ?, ?, ?)'
		).run(runId, slots, JSON.stringify(acquired.map(({ index }) => index)), Date.now());
		const claim = db.query('INSERT INTO claimed_requests (request_id, run_id) VALUES (?, ?)');
		for (const request of batch) claim.run(request.id, runId);
		return runId;
	} catch (error) {
		closeLocks(acquired.map(({ lock }) => lock));
		throw error;
	}
}

function unclaimedPending(db: Database, limit?: number): CheckRequest[] {
	const suffix = limit ? ` LIMIT ${limit}` : '';
	return db
		.query<{ request: string }, []>(
			`SELECT r.request FROM requests r LEFT JOIN claimed_requests c ON c.request_id = r.id
			WHERE r.result IS NULL AND c.request_id IS NULL ORDER BY r.priority, r.rowid${suffix}`
		)
		.all()
		.map(({ request }) => JSON.parse(request));
}

function sumActiveSlots(db: Database): number {
	const row = db
		.query<{ total: number | null }, []>('SELECT SUM(slots) AS total FROM active_runs')
		.get();
	return row?.total ?? 0;
}

function usedSlotIndices(db: Database): Set<number> {
	const used = new Set<number>();
	for (const row of db
		.query<{ lock_slots: string }, []>('SELECT lock_slots FROM active_runs')
		.all())
		for (const index of JSON.parse(row.lock_slots) as number[]) used.add(index);
	return used;
}

function reapDeadRuns(db: Database, home: string): void {
	const rows = db
		.query<{ run_id: string; lock_slots: string }, []>('SELECT run_id, lock_slots FROM active_runs')
		.all();
	const dead: string[] = [];
	for (const row of rows) {
		const slots = JSON.parse(row.lock_slots) as number[];
		const probe = slots.length ? tryAcquireSlotLock(home, slots[0]!) : undefined;
		if (probe || !slots.length) {
			probe?.close();
			dead.push(row.run_id);
		}
	}
	if (!dead.length) return;
	db.transaction(() => {
		const delClaims = db.query('DELETE FROM claimed_requests WHERE run_id = ?');
		const delRuns = db.query('DELETE FROM active_runs WHERE run_id = ?');
		for (const runId of dead) {
			delClaims.run(runId);
			delRuns.run(runId);
		}
	}).immediate();
}

function acquireSlotLocks(
	home: string,
	used: ReadonlySet<number>,
	count: number,
	capacity: number
): SlotLock[] | undefined {
	const acquired: SlotLock[] = [];
	for (let index = 0; index < capacity && acquired.length < count; index += 1) {
		if (used.has(index)) continue;
		const lock = tryAcquireSlotLock(home, index);
		if (lock) acquired.push({ index, lock });
	}
	if (acquired.length >= count) return acquired;
	closeLocks(acquired.map(({ lock }) => lock));
	return undefined;
}

function tryAcquireSlotLock(home: string, index: number): Database | undefined {
	const lock = new Database(join(home, `slot-${index}.sqlite`));
	try {
		lock.exec('PRAGMA busy_timeout=0');
		lock.exec('BEGIN IMMEDIATE');
		return lock;
	} catch (error) {
		lock.close();
		if (error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY') return undefined;
		throw error;
	}
}

function closeLocks(locks: readonly Database[]): void {
	for (const lock of locks) {
		try {
			lock.close();
		} catch {
			// Best-effort cleanup for slot transaction handles.
		}
	}
}
