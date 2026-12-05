// @harness-uid u_sbz3zzk4fx
import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import { checkPriorityRank, rebalanceCheckPriorities } from './checkPriority';
import type { CandidateTree, CheckPlan, CheckRequest, CheckResult } from './sharedCheck.types';

export const sharedCheckHome = join(homedir(), '.local', 'state', 'harness', 'shared-checks');
const schema = `CREATE TABLE IF NOT EXISTS requests (
	id TEXT PRIMARY KEY, priority INTEGER NOT NULL, base_priority INTEGER, request TEXT NOT NULL,
	result TEXT, notified INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS requests_waiting ON requests(priority) WHERE result IS NULL;
CREATE TABLE IF NOT EXISTS cache (
	tree TEXT NOT NULL, check_id TEXT NOT NULL, PRIMARY KEY(tree, check_id)
);
CREATE TABLE IF NOT EXISTS plans (
	tree TEXT NOT NULL, base TEXT NOT NULL, version INTEGER NOT NULL, plan TEXT NOT NULL,
	PRIMARY KEY(tree, base, version)
);
CREATE TRIGGER IF NOT EXISTS requests_keep_cancellation
BEFORE UPDATE OF result ON requests
WHEN json_extract(OLD.result, '$.status') = 'cancelled'
BEGIN SELECT RAISE(IGNORE); END`;

function ensureQueueSchema(db: Database): void {
	db.exec('PRAGMA busy_timeout=5000');
	db.exec(schema);
	const columns = db
		.query<{ name: string }, []>('PRAGMA table_info(requests)')
		.all()
		.map(({ name }) => name);
	if (!columns.includes('base_priority'))
		db.exec('ALTER TABLE requests ADD COLUMN base_priority INTEGER');
}

/** The queue is durable. A separate SQLite lock elects one worker without blocking submissions. */
export class CheckQueue {
	private readonly db: Database;

	constructor(readonly home: string) {
		mkdirSync(home, { recursive: true, mode: 0o700 });
		this.db = new Database(join(home, 'queue.sqlite'));
		ensureQueueSchema(this.db);
	}

	add(request: CheckRequest, superseded?: string): string {
		return this.db.transaction(() => insertRequest(this.db, request, superseded)).immediate();
	}

	cancel(repo: string, id: string): CheckResult {
		return this.db.transaction(() => cancelAndRebalance(this.db, repo, id)).immediate();
	}

	pending(): CheckRequest[] {
		const rows = this.db
			.query<
				{ request: string },
				[]
			>('SELECT request FROM requests WHERE result IS NULL ORDER BY priority, rowid')
			.all();
		return rows.map((row) => JSON.parse(row.request));
	}

	finish(results: ReadonlyMap<string, CheckResult>, batch: CheckRequest[]): boolean {
		return this.db.transaction(() => finishRequests(this.db, results, batch)).immediate();
	}

	interrupted(batch: CheckRequest[]): boolean {
		const completed = this.db.query('SELECT 1 FROM requests WHERE id = ? AND result IS NOT NULL');
		return batch.some(({ id }) => completed.get(id) !== null);
	}

	result(id: string): CheckResult | undefined {
		const row = this.db
			.query<{ result: string | null }, [string]>('SELECT result FROM requests WHERE id = ?')
			.get(id);
		return row?.result ? JSON.parse(row.result) : undefined;
	}

	unreported(): Array<{ request: CheckRequest; result: CheckResult }> {
		return this.db
			.query<{ request: string; result: string }, []>(
				'SELECT request, result FROM requests WHERE result IS NOT NULL AND notified = 0'
			)
			.all()
			.map(({ request, result }) => ({ request: JSON.parse(request), result: JSON.parse(result) }));
	}

	reported(id: string): void {
		this.db.query('UPDATE requests SET notified = 1 WHERE id = ?').run(id);
	}

	cached(tree: string, check: string): boolean {
		return (
			this.db.query('SELECT 1 FROM cache WHERE tree = ? AND check_id = ?').get(tree, check) !== null
		);
	}

	cache(tree: string, check: string): void {
		this.db.query('INSERT OR IGNORE INTO cache VALUES (?, ?)').run(tree, check);
	}

	plan(candidate: CandidateTree): CheckPlan | undefined {
		const row = this.db
			.query<
				{ plan: string },
				[string, string]
			>('SELECT plan FROM plans WHERE tree = ? AND base = ? AND version = 1')
			.get(candidate.tree, candidate.base);
		return row ? JSON.parse(row.plan) : undefined;
	}

	storePlan(candidate: CandidateTree, plan: CheckPlan): void {
		this.db
			.query('INSERT OR REPLACE INTO plans VALUES (?, ?, 1, ?)')
			.run(candidate.tree, candidate.base, JSON.stringify(plan));
	}

	work(action: () => Promise<void>): Promise<boolean> {
		return withWorkerLatch(this.home, action);
	}

	close(): void {
		this.db.close();
	}
}

function insertRequest(db: Database, request: CheckRequest, superseded?: string): string {
	if (superseded) cancelRequest(db, request.repo, superseded, request);
	else if (request.exact && !request.release && request.item) {
		const pending = pendingExactRequest(db, request);
		if (pending) return pending;
	}
	const rank = checkPriorityRank[request.priority];
	db.query('INSERT INTO requests (id, priority, base_priority, request) VALUES (?, ?, ?, ?)').run(
		request.id,
		rank,
		rank,
		JSON.stringify(request)
	);
	rebalanceCheckPriorities(db);
	return request.id;
}

function cancelAndRebalance(db: Database, repo: string, id: string): CheckResult {
	const result = cancelRequest(db, repo, id);
	rebalanceCheckPriorities(db);
	return result;
}

function finishRequests(
	db: Database,
	results: ReadonlyMap<string, CheckResult>,
	batch: CheckRequest[]
): boolean {
	const completed = db.query('SELECT 1 FROM requests WHERE id = ? AND result IS NOT NULL');
	if (batch.some(({ id }) => completed.get(id) !== null)) return false;
	const persist = db.query('UPDATE requests SET result = ? WHERE id = ?');
	for (const [id, result] of results) persist.run(JSON.stringify(result), id);
	rebalanceCheckPriorities(db);
	return true;
}

function pendingExactRequest(db: Database, request: CheckRequest): string | undefined {
	const rows = db
		.query<{ id: string; item: string | null }, [string, string, string | null]>(
			`SELECT id, json_extract(request, '$.item') AS item FROM requests WHERE result IS NULL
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

async function withWorkerLatch(home: string, action: () => Promise<void>): Promise<boolean> {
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

function cancelRequest(
	db: Database,
	repo: string,
	id: string,
	replacement?: CheckRequest
): CheckResult {
	const row = db
		.query<
			{ request: string; result: string | null },
			[string]
		>('SELECT request, result FROM requests WHERE id = ?')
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
	db.query('UPDATE requests SET result = ? WHERE id = ?').run(JSON.stringify(result), id);
	return result;
}
