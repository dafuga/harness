import { BackupServerFactory } from './BackupServerFactory';
import { importJournalOps, importMetaRows } from '../store/trackerHubImport';
import { initializeTrackerHub } from '../store/trackerHubSchema';
import {
	ensurePendingStateTable,
	exportHubSnapshot,
	readConsistentHubData
} from './BackupServerFactory.format';
import type { RestoreHubBackupOptions } from './backupInternal.types';
import type {
	TrackerBackupBucket,
	TrackerBackupCounts,
	TrackerBackupRestoreReport,
	TrackerBackupSnapshot,
	TrackerHubStateComparison
} from './backupTypes';
import { readLatestBackupPointer } from './BackupServerFactory.writer';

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
	const pointer = options.key
		? undefined
		: await readLatestBackupPointer(bucket, options.cadence, options.prefix);
	const key = options.key || pointer?.key;
	if (!key) throw new Error(`no verified ${options.cadence} backup pointer found`);
	const object = await bucket.get(key);
	if (!object) throw new Error(`backup object not found: ${key}`);
	const snapshot = await BackupServerFactory.open(await object.text(), pointer ?? undefined);
	if (snapshot.cadence !== options.cadence) {
		throw new Error(
			`backup cadence mismatch: expected ${options.cadence}, got ${snapshot.cadence}`
		);
	}
	const parity = applySnapshotToStore(targetStorage, snapshot, options.nowMs ?? Date.now());
	return {
		ok: true,
		cadence: snapshot.cadence,
		snapshotId: snapshot.snapshotId,
		key,
		db_id: snapshot.db_id,
		cursor: snapshot.cursor,
		counts: snapshot.counts,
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

function applySnapshotToStore(
	storage: DurableObjectStorage,
	snapshot: TrackerBackupSnapshot,
	nowMs: number
) {
	return storage.transactionSync(() => {
		const { sql } = storage;
		initializeTrackerHub(storage, snapshot.db_id, nowMs);
		ensurePendingStateTable(sql);
		if (!BackupServerFactory.emptyTarget(sql))
			throw new Error('refused restore into non-empty store');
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
		const actual = readConsistentHubData(sql);
		const parity = computeSnapshotParity(snapshot, actual);
		if (
			Object.values(parity).includes(false) ||
			JSON.stringify(snapshot.payload) !== JSON.stringify(actual.payload)
		)
			throw new Error('restore parity mismatch');
		return parity;
	});
}

function computeSnapshotParity(
	expected: TrackerBackupSnapshot,
	actual: ReturnType<typeof readConsistentHubData>
): TrackerBackupRestoreReport['parity'] {
	const countDiffs: string[] = [];
	collectCountDiffs(actual.counts, expected.counts, countDiffs);
	return {
		dbIdMatch: expected.db_id === actual.dbId,
		cursorMatch: expected.cursor.maxSeq === actual.maxSeq,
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
