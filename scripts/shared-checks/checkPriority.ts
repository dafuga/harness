// @harness-uid u_sbz3zzk4fx
import type { Database } from 'bun:sqlite';
import type { PendingEntry } from './checkPriority.types';
import { batchCompatible } from './checkWorker';
import type { CheckPriority, CheckRequest } from './sharedCheck.types';

export const checkPriorityRank: Record<CheckPriority, number> = {
	urgent: 0,
	normal: 1,
	low: 2
};

function priorityFromRank(rank: number): CheckPriority | undefined {
	if (rank === 0) return 'urgent';
	if (rank === 1) return 'normal';
	if (rank === 2) return 'low';
	return undefined;
}

function isCombinedWaiter(entry: PendingEntry, other: PendingEntry): boolean {
	if (other.id === entry.id || other.request.repo !== entry.request.repo) return false;
	if (other.basePriority === 'normal' && other.rowid > entry.rowid) return true;
	return batchCompatible(entry.request, other.request) && other.basePriority !== 'low';
}

function effectivePriority(entry: PendingEntry, rows: readonly PendingEntry[]): CheckPriority {
	if (
		entry.request.explicitPriority ||
		entry.basePriority !== 'normal' ||
		entry.request.release ||
		entry.request.exact
	) {
		return entry.basePriority;
	}
	return rows.some((other) => isCombinedWaiter(entry, other)) ? 'urgent' : entry.basePriority;
}

function hasBasePriorityColumn(db: Database): boolean {
	return db
		.query<{ name: string }, []>('PRAGMA table_info(slot_requests)')
		.all()
		.some(({ name }) => name === 'base_priority');
}

function hasNullBasePriority(db: Database): boolean {
	return (
		db.query('SELECT 1 FROM slot_requests WHERE base_priority IS NULL LIMIT 1').get() !== null
	);
}

/** Add and backfill base_priority on pre-migration queue databases. */
export function ensureQueuePrioritySchema(db: Database): void {
	if (hasBasePriorityColumn(db) && !hasNullBasePriority(db)) return;
	db.transaction(() => {
		if (!hasBasePriorityColumn(db))
			db.exec('ALTER TABLE slot_requests ADD COLUMN base_priority INTEGER');
		db.exec('UPDATE slot_requests SET base_priority = priority WHERE base_priority IS NULL');
	}).immediate();
}

/** Raise pending non-release combined checks with waiting work to urgent, and restore lone ones. */
export function rebalanceCheckPriorities(db: Database): void {
	const rows = db
		.query<
			{
				rowid: number;
				id: string;
				priority: number;
				base_priority: number | null;
				request: string;
			},
			[]
		>(
			'SELECT rowid, id, priority, base_priority, request FROM slot_requests WHERE result IS NULL ORDER BY rowid'
		)
		.all()
		.map((row) => {
			const request = JSON.parse(row.request) as CheckRequest;
			return {
				rowid: row.rowid,
				id: row.id,
				currentRank: row.priority,
				basePriority: priorityFromRank(row.base_priority ?? row.priority) ?? request.priority,
				request
			};
		});
	const update = db.query('UPDATE slot_requests SET priority = ?, request = ? WHERE id = ?');
	for (const entry of rows) {
		const next = effectivePriority(entry, rows);
		const nextRank = checkPriorityRank[next];
		if (nextRank === entry.currentRank && next === entry.request.priority) continue;
		update.run(nextRank, JSON.stringify({ ...entry.request, priority: next }), entry.id);
	}
}
