import { importJournalOps, importMetaRows } from '../store/trackerHubImport';
import { initializeTrackerHub } from '../store/trackerHubSchema';
import { ensurePendingStateTable, exportHubSnapshot, verifyBackupSnapshot } from './backupFormat';
import type { RestoreHubBackupOptions } from './backupInternal.types';
import type {
	TrackerBackupBucket,
	TrackerBackupCounts,
	TrackerBackupRestoreReport,
	TrackerBackupSnapshot,
	TrackerHubStateComparison
} from './backupTypes';
import { readLatestBackupPointer } from './backupWriter';

export type { RestoreHubBackupOptions };

/**
 * Restore a verified R2 backup snapshot into an empty disposable Durable Object SQLite store.
 * Rejects corrupt or partial snapshots before mutating the target store.
 */
export async function restoreHubBackup(
	bucket: TrackerBackupBucket,
	targetStorage: DurableObjectStorage,
	options: RestoreHubBackupOptions
): Promise<TrackerBackupRestoreReport> {
	const key = await resolveRestoreKey(bucket, options);
	const object = await bucket.get(key);
	if (!object) throw new Error(`backup object not found: ${key}`);
	const snapshot = await verifyBackupSnapshot(await object.text());
	if (snapshot.cadence !== options.cadence) {
		throw new Error(
			`backup cadence mismatch: expected ${options.cadence}, got ${snapshot.cadence}`
		);
	}
	assertTargetIsEmpty(targetStorage);
	applySnapshotToStore(targetStorage, snapshot, options.nowMs ?? Date.now());
	const restored = await exportHubSnapshot(targetStorage, {
		cadence: snapshot.cadence,
		hub: snapshot.hub,
		nowMs: options.nowMs ?? Date.now(),
		snapshotId: snapshot.snapshotId
	});
	const parity = computeSnapshotParity(snapshot, restored);
	return {
		ok: true,
		cadence: snapshot.cadence,
		snapshotId: snapshot.snapshotId,
		key,
		db_id: restored.db_id,
		cursor: restored.cursor,
		counts: restored.counts,
		parity
	};
}

/** Compare two Durable Object SQLite stores across journal, counts, cursor, and pending state. */
export async function compareHubStates(
	sourceStorage: DurableObjectStorage,
	restoredStorage: DurableObjectStorage,
	nowMs = Date.now()
): Promise<TrackerHubStateComparison> {
	const source = await exportHubSnapshot(sourceStorage, {
		cadence: 'hourly',
		hub: 'compare',
		nowMs,
		snapshotId: 'compare'
	});
	const restored = await exportHubSnapshot(restoredStorage, {
		cadence: 'hourly',
		hub: 'compare',
		nowMs,
		snapshotId: 'compare'
	});
	const diffs: string[] = [];
	if (source.db_id !== restored.db_id) {
		diffs.push(`db_id mismatch: ${source.db_id} !== ${restored.db_id}`);
	}
	if (source.cursor.maxSeq !== restored.cursor.maxSeq) {
		diffs.push(`cursor.maxSeq mismatch: ${source.cursor.maxSeq} !== ${restored.cursor.maxSeq}`);
	}
	collectCountDiffs(source.counts, restored.counts, diffs);
	if (JSON.stringify(source.payload.ops) !== JSON.stringify(restored.payload.ops)) {
		diffs.push('journal ops payload mismatch');
	}
	if (JSON.stringify(source.payload.pending) !== JSON.stringify(restored.payload.pending)) {
		diffs.push('pending_state payload mismatch');
	}
	if (JSON.stringify(source.payload.machines) !== JSON.stringify(restored.payload.machines)) {
		diffs.push('machines payload mismatch');
	}
	if (JSON.stringify(source.payload.runs) !== JSON.stringify(restored.payload.runs)) {
		diffs.push('runs payload mismatch');
	}
	return {
		ok: diffs.length === 0,
		diffs,
		source: { db_id: source.db_id, maxSeq: source.cursor.maxSeq, counts: source.counts },
		restored: { db_id: restored.db_id, maxSeq: restored.cursor.maxSeq, counts: restored.counts }
	};
}

async function resolveRestoreKey(
	bucket: TrackerBackupBucket,
	options: RestoreHubBackupOptions
): Promise<string> {
	if (options.key) return options.key;
	const pointer = await readLatestBackupPointer(bucket, options.cadence, options.prefix ?? '');
	if (!pointer) throw new Error(`no verified ${options.cadence} backup pointer found`);
	return pointer.key;
}

function assertTargetIsEmpty(storage: DurableObjectStorage): void {
	const ops = storage.transactionSync(() => {
		initializeTrackerHub(storage, undefined, Date.now());
		ensurePendingStateTable(storage.sql);
		return Number(storage.sql.exec<{ n: number }>('SELECT count(*) AS n FROM ops').one().n);
	});
	if (ops > 0) {
		throw new Error(`refused restore into non-empty store (${ops} existing ops)`);
	}
}

function applySnapshotToStore(
	storage: DurableObjectStorage,
	snapshot: TrackerBackupSnapshot,
	nowMs: number
): void {
	storage.transactionSync(() => {
		const { sql } = storage;
		initializeTrackerHub(storage, snapshot.db_id, nowMs);
		ensurePendingStateTable(sql);
		sql.exec('DELETE FROM meta');
		importMetaRows(storage, sql, snapshot.payload.meta);
		importJournalOps(storage, sql, snapshot.payload.ops, nowMs);
		for (const machine of snapshot.payload.machines) {
			sql.exec(
				'INSERT INTO machines(node, sample, updated_at) VALUES (?, ?, ?)',
				machine.node,
				machine.sample,
				machine.updated_at
			);
		}
		for (const run of snapshot.payload.runs) {
			sql.exec(
				'INSERT INTO runs(id, node, payload, updated_at) VALUES (?, ?, ?, ?)',
				run.id,
				run.node,
				run.payload,
				run.updated_at
			);
		}
		for (const entry of snapshot.payload.pending) {
			sql.exec(
				'INSERT INTO pending_state(id, kind, payload, updated_at) VALUES (?, ?, ?, ?)',
				entry.id,
				entry.kind,
				entry.payload,
				entry.updated_at
			);
		}
	});
}

function computeSnapshotParity(
	expected: TrackerBackupSnapshot,
	actual: TrackerBackupSnapshot
): TrackerBackupRestoreReport['parity'] {
	const countDiffs: string[] = [];
	collectCountDiffs(expected.counts, actual.counts, countDiffs);
	return {
		dbIdMatch: expected.db_id === actual.db_id,
		cursorMatch: expected.cursor.maxSeq === actual.cursor.maxSeq,
		countsMatch: countDiffs.length === 0,
		journalMatch: JSON.stringify(expected.payload.ops) === JSON.stringify(actual.payload.ops),
		pendingMatch:
			JSON.stringify(expected.payload.pending) === JSON.stringify(actual.payload.pending)
	};
}

function collectCountDiffs(
	source: TrackerBackupCounts,
	restored: TrackerBackupCounts,
	diffs: string[]
): void {
	for (const key of Object.keys(source) as (keyof TrackerBackupCounts)[]) {
		if (source[key] !== restored[key]) {
			diffs.push(`counts.${key} mismatch: ${source[key]} !== ${restored[key]}`);
		}
	}
}
