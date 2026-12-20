// @harness-uid u_sbz3zzk4fx
import type { Database } from 'bun:sqlite';
import { hostname } from 'node:os';
import type { DemotedRequest } from './checkHeadGuard.types';

export type { DemotedRequest };

export const maxHeadFailures = 2;

export const pendingRequestsSql = `SELECT r.request FROM requests r
LEFT JOIN request_attempts a ON a.id = r.id
WHERE r.result IS NULL
ORDER BY r.priority, COALESCE(a.demoted_at, 0), r.rowid`;

/** Track per-request incomplete/failed head attempts so stalled tips cannot pin the queue. */
export function ensureHeadGuardSchema(db: Database): void {
	db.exec(`CREATE TABLE IF NOT EXISTS request_attempts (
	id TEXT PRIMARY KEY,
	failures INTEGER NOT NULL DEFAULT 0,
	in_flight INTEGER NOT NULL DEFAULT 0,
	demoted_at INTEGER,
	alerted INTEGER NOT NULL DEFAULT 0,
	updated_at INTEGER NOT NULL
)`);
}

/**
 * Mark a batch as in-flight. Any request that was still marked in-flight from an earlier run
 * (for example, a worker killed mid-batch) counts as a failed head attempt.
 */
export function startHeadAttempt(
	db: Database,
	ids: readonly string[],
	now = Date.now()
): DemotedRequest[] {
	ensureHeadGuardSchema(db);
	return db.transaction(() => applyStart(db, ids, now)).immediate();
}

/**
 * Clear in-flight state when a batch attempt ends. Incomplete (result IS NULL) or failed/blocked
 * outcomes increment the failure count; reaching maxHeadFailures moves the request to the back.
 */
export function finishHeadAttempt(
	db: Database,
	ids: readonly string[],
	now = Date.now()
): DemotedRequest[] {
	ensureHeadGuardSchema(db);
	return db.transaction(() => applyFinish(db, ids, now)).immediate();
}

export function headDemotionText(entry: DemotedRequest): string {
	const label = entry.item ? ` (item ${entry.item})` : '';
	return [
		`Shared check request ${entry.id}${label} on ${hostname()} failed or stalled ${entry.failures} times at the head of the queue.`,
		'Moved it to the back (low priority) so other waiting requests can drain.'
	].join(' ');
}

function applyStart(db: Database, ids: readonly string[], now: number): DemotedRequest[] {
	const demoted: DemotedRequest[] = [];
	const read = db.query<
		{ failures: number; in_flight: number; demoted_at: number | null; alerted: number },
		[string]
	>('SELECT failures, in_flight, demoted_at, alerted FROM request_attempts WHERE id = ?');
	const upsert = db.query(
		`INSERT INTO request_attempts (id, failures, in_flight, demoted_at, alerted, updated_at)
		VALUES (?, ?, 1, NULL, 0, ?)
		ON CONFLICT(id) DO UPDATE SET failures = excluded.failures, in_flight = 1, updated_at = excluded.updated_at`
	);
	for (const id of ids) {
		if (!isPending(db, id)) continue;
		const row = read.get(id);
		const failures = (row?.failures ?? 0) + (row?.in_flight ? 1 : 0);
		upsert.run(id, failures, now);
		const moved = maybeDemote(db, id, failures, row, now);
		if (moved) demoted.push(moved);
	}
	return demoted;
}

function applyFinish(db: Database, ids: readonly string[], now: number): DemotedRequest[] {
	const demoted: DemotedRequest[] = [];
	const read = db.query<{ failures: number; demoted_at: number | null; alerted: number }, [string]>(
		'SELECT failures, demoted_at, alerted FROM request_attempts WHERE id = ?'
	);
	const statusQuery = db.query<{ result: string | null }, [string]>(
		'SELECT result FROM requests WHERE id = ?'
	);
	const update = db.query(
		`INSERT INTO request_attempts (id, failures, in_flight, demoted_at, alerted, updated_at)
		VALUES (?, ?, 0, NULL, 0, ?)
		ON CONFLICT(id) DO UPDATE SET failures = excluded.failures, in_flight = 0, updated_at = excluded.updated_at`
	);
	for (const id of ids) {
		const statusRow = statusQuery.get(id);
		if (!statusRow) continue;
		const status = parseStatus(statusRow.result);
		const row = read.get(id);
		const failed = status === undefined || status === 'failed' || status === 'blocked';
		const failures = (row?.failures ?? 0) + (failed ? 1 : 0);
		update.run(id, failures, now);
		if (status === undefined) {
			const moved = maybeDemote(db, id, failures, row, now);
			if (moved) demoted.push(moved);
		}
	}
	return demoted;
}

function isPending(db: Database, id: string): boolean {
	return (
		db
			.query<
				{ ok: number },
				[string]
			>('SELECT 1 AS ok FROM requests WHERE id = ? AND result IS NULL')
			.get(id) !== null
	);
}

function parseStatus(raw: string | null): string | undefined {
	if (!raw) return undefined;
	try {
		return (JSON.parse(raw) as { status?: string }).status;
	} catch {
		return undefined;
	}
}

function maybeDemote(
	db: Database,
	id: string,
	failures: number,
	row: { demoted_at: number | null; alerted: number } | null | undefined,
	now: number
): DemotedRequest | undefined {
	if (failures < maxHeadFailures || (row?.demoted_at !== null && row?.demoted_at !== undefined))
		return undefined;
	const itemRow = db
		.query<{ request: string }, [string]>('SELECT request FROM requests WHERE id = ?')
		.get(id);
	if (!itemRow) return undefined;
	const request = JSON.parse(itemRow.request) as { item?: string };
	const demotedRequest = { ...request, priority: 'low', explicitPriority: true };
	db.query('UPDATE requests SET priority = 2, base_priority = 2, request = ? WHERE id = ?').run(
		JSON.stringify(demotedRequest),
		id
	);
	db.query(
		'UPDATE request_attempts SET demoted_at = ?, alerted = 1, updated_at = ? WHERE id = ?'
	).run(now, now, id);
	db.query('INSERT OR REPLACE INTO queue_progress VALUES (?, ?)').run(`demoted:${id}`, now);
	return { id, item: request.item, failures };
}
