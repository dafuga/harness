// @harness-uid u_sbz3zzk4fx
import type { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { rebalanceCheckPriorities } from './checkPriority';
import {
	cancelRequest,
	insertRequest,
	openQueueDb,
	persistFinished,
	withWorkerLatch
} from './checkQueueOps';
import { checkConcurrency } from './checkScheduling';
import {
	activeSlotCount,
	claimBatchRun,
	claimExternalSlot,
	hasClaimableBatch,
	releaseSlotRun,
	type ClaimedSlotRun
} from './checkSlots';
import type { CandidateTree, CheckPlan, CheckRequest, CheckResult } from './sharedCheck.types';

export const sharedCheckHome = join(homedir(), '.local', 'state', 'harness', 'shared-checks');

/** The queue is durable. A separate SQLite lock claims slots without blocking submissions. */
export class CheckQueue {
	readonly concurrency: number;
	private readonly db: Database;

	constructor(
		readonly home: string,
		options: { concurrency?: number } = {}
	) {
		mkdirSync(home, { recursive: true, mode: 0o700 });
		this.concurrency = checkConcurrency(options.concurrency);
		this.db = openQueueDb(home);
	}

	add(request: CheckRequest, superseded?: string): string {
		return this.db.transaction(() => insertRequest(this.db, request, superseded)).immediate();
	}

	cancel(repo: string, id: string): CheckResult {
		return this.db
			.transaction(() => {
				const result = cancelRequest(this.db, repo, id);
				rebalanceCheckPriorities(this.db);
				return result;
			})
			.immediate();
	}

	pending(): CheckRequest[] {
		return this.db
			.query<{ request: string }, []>(
				'SELECT request FROM slot_requests WHERE result IS NULL ORDER BY priority, rowid'
			)
			.all()
			.map((row) => JSON.parse(row.request));
	}

	activeSlots(): number {
		return activeSlotCount(this.db, this.home);
	}

	hasClaimable(): boolean {
		return hasClaimableBatch(this.db, this.home, this.concurrency);
	}

	claimNext(
		compatible: (first: CheckRequest, next: CheckRequest) => boolean
	): ClaimedSlotRun | undefined {
		return claimBatchRun({ db: this.db, home: this.home, capacity: this.concurrency, compatible });
	}

	claimPrimarySlot(): { runId: string; locks: Database[] } | undefined {
		return claimExternalSlot({
			db: this.db,
			home: this.home,
			capacity: this.concurrency,
			slots: 1
		});
	}

	releaseSlot(runId: string, locks: readonly Database[]): void {
		releaseSlotRun(this.db, runId, locks);
	}

	finish(results: ReadonlyMap<string, CheckResult>, batch: CheckRequest[]): boolean {
		return this.db.transaction(() => persistFinished(this.db, results, batch)).immediate();
	}

	interrupted(batch: CheckRequest[]): boolean {
		return hasInterrupted(this.db, batch);
	}

	result(id: string): CheckResult | undefined {
		const row = this.db
			.query<{ result: string | null }, [string]>('SELECT result FROM slot_requests WHERE id = ?')
			.get(id);
		return row?.result ? JSON.parse(row.result) : undefined;
	}

	unreported(): Array<{ request: CheckRequest; result: CheckResult }> {
		return unreportedRequests(this.db);
	}

	reported(id: string): void {
		this.db.query('UPDATE slot_requests SET notified = 1 WHERE id = ?').run(id);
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

function hasInterrupted(db: Database, batch: CheckRequest[]): boolean {
	const completed = db.query('SELECT 1 FROM slot_requests WHERE id = ? AND result IS NOT NULL');
	return batch.some(({ id }) => completed.get(id) !== null);
}

function unreportedRequests(db: Database): Array<{ request: CheckRequest; result: CheckResult }> {
	return db
		.query<{ request: string; result: string }, []>(
			'SELECT request, result FROM slot_requests WHERE result IS NOT NULL AND notified = 0'
		)
		.all()
		.map(({ request, result }) => ({ request: JSON.parse(request), result: JSON.parse(result) }));
}
