// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import {
	checkPriorityRank,
	ensureQueuePrioritySchema,
	rebalanceCheckPriorities
} from './checkPriority';
import { ensureSlotSchema } from './checkSlots';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

const schema = `CREATE TABLE IF NOT EXISTS slot_requests (
	id TEXT PRIMARY KEY, priority INTEGER NOT NULL, base_priority INTEGER, request TEXT NOT NULL,
	result TEXT, notified INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS slot_requests_waiting ON slot_requests(priority) WHERE result IS NULL;
CREATE TABLE IF NOT EXISTS cache (tree TEXT NOT NULL, check_id TEXT NOT NULL, PRIMARY KEY(tree, check_id));
CREATE TABLE IF NOT EXISTS plans (
	tree TEXT NOT NULL, base TEXT NOT NULL, version INTEGER NOT NULL, plan TEXT NOT NULL,
	PRIMARY KEY(tree, base, version)
);
CREATE TRIGGER IF NOT EXISTS slot_requests_keep_cancellation BEFORE UPDATE OF result ON slot_requests
WHEN json_extract(OLD.result, '$.status') = 'cancelled' BEGIN SELECT RAISE(IGNORE); END`;

export function openQueueDb(home: string): Database {
	const db = new Database(join(home, 'queue.sqlite'));
	db.exec('PRAGMA busy_timeout=5000');
	db.exec(schema);
	ensureQueuePrioritySchema(db);
	ensureSlotSchema(db);
	return db;
}

export function insertRequest(db: Database, request: CheckRequest, superseded?: string): string {
	if (superseded) cancelRequest(db, request.repo, superseded, request);
	else if (request.exact && !request.release && request.item) {
		const pending = pendingExactRequest(db, request);
		if (pending) return pending;
	}
	const rank = checkPriorityRank[request.priority];
	db.query(
		'INSERT INTO slot_requests (id, priority, base_priority, request) VALUES (?, ?, ?, ?)'
	).run(
		request.id,
		rank,
		rank,
		JSON.stringify(request)
	);
	rebalanceCheckPriorities(db);
	return request.id;
}

export function persistFinished(
	db: Database,
	results: ReadonlyMap<string, CheckResult>,
	batch: CheckRequest[]
): boolean {
	const completed = db.query('SELECT 1 FROM slot_requests WHERE id = ? AND result IS NOT NULL');
	if (batch.some(({ id }) => completed.get(id) !== null)) return false;
	const persist = db.query('UPDATE slot_requests SET result = ? WHERE id = ?');
	for (const [id, result] of results) persist.run(JSON.stringify(result), id);
	rebalanceCheckPriorities(db);
	return true;
}

export async function withWorkerLatch(home: string, action: () => Promise<void>): Promise<boolean> {
	const latch = new Database(join(home, 'worker.sqlite'));
	try {
		latch.exec('PRAGMA busy_timeout=0');
		try {
			latch.exec('BEGIN IMMEDIATE');
		} catch (error) {
			if (error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY') return false;
			throw error;
		}
		await action();
		return true;
	} finally {
		latch.close();
	}
}

export function pendingExactRequest(db: Database, request: CheckRequest): string | undefined {
	const rows = db
		.query<{ id: string; item: string | null }, [string, string, string | null]>(
			`SELECT id, json_extract(request, '$.item') AS item FROM slot_requests WHERE result IS NULL
				AND json_extract(request, '$.exact') = 1 AND json_extract(request, '$.release') = 0
				AND json_extract(request, '$.repo') = ? AND json_extract(request, '$.commit') = ?
				AND json_extract(request, '$.base') IS ?
				ORDER BY rowid`
		)
		.all(request.repo, request.commit, request.base ?? null);
	return rows.find(({ item }) => sameTrackerItem(item, request.item))?.id;
}

function sameTrackerItem(left: string | null, right: string | undefined): boolean {
	if (!left || !right) return left === (right ?? null);
	return left === right || left.slice(0, 6) === right.slice(0, 6);
}

export function cancelRequest(
	db: Database,
	repo: string,
	id: string,
	replacement?: CheckRequest
): CheckResult {
	const row = db
		.query<
			{ request: string; result: string | null },
			[string]
		>('SELECT request, result FROM slot_requests WHERE id = ?')
		.get(id);
	const request: CheckRequest | undefined = row ? JSON.parse(row.request) : undefined;
	if (!request || request.repo !== repo)
		throw new ExpectedCliError('No matching shared check request in this repository.');
	if (replacement && replacement.item !== request.item)
		throw new ExpectedCliError('A replacement must use the original Tracker item.');
	if (row?.result) {
		const result: CheckResult = JSON.parse(row.result);
		if (!replacement && result.status === 'cancelled') return result;
		throw new ExpectedCliError('The shared check request already has a result.');
	}
	const result: CheckResult = {
		status: 'cancelled',
		checks: [],
		batch: [request.commit],
		elapsedMs: 0,
		detail: replacement ? `Superseded by request ${replacement.id}.` : 'Cancelled on this host.'
	};
	db.query('UPDATE slot_requests SET result = ? WHERE id = ?').run(JSON.stringify(result), id);
	return result;
}

let reportTail = Promise.resolve();

export async function withReportLock(home: string, action: () => Promise<void>): Promise<void> {
	// Serialize in-process callers and retry SQLite asynchronously so await action() never stalls.
	const run = reportTail.then(() => acquireReportLock(home, action));
	reportTail = run.catch(() => {});
	await run;
}

async function acquireReportLock(home: string, action: () => Promise<void>): Promise<void> {
	const latch = new Database(join(home, 'report.sqlite'));
	try {
		latch.exec('PRAGMA busy_timeout=0');
		const deadline = Date.now() + 5000;
		while (!tryBeginImmediate(latch)) {
			if (Date.now() >= deadline) throw new ExpectedCliError('Timed out waiting for report lock.');
			await Bun.sleep(25);
		}
		try {
			await action();
			latch.exec('COMMIT');
		} catch (error) {
			rollbackQuietly(latch);
			throw error;
		}
	} finally {
		latch.close();
	}
}

function tryBeginImmediate(latch: Database): boolean {
	try {
		latch.exec('BEGIN IMMEDIATE');
		return true;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY') return false;
		throw error;
	}
}

function rollbackQuietly(latch: Database): void {
	try {
		latch.exec('ROLLBACK');
	} catch {
		// Ignore rollback failure when closing the handle.
	}
}
