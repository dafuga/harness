import {
	exportHubSnapshot,
	normalizePrefix,
	pointerObjectKey,
	snapshotObjectKey
} from './BackupServerFactory.format';
import { BackupServerFactory } from './BackupServerFactory';
import type { WriteHubBackupOptions } from './backupInternal.types';
import type {
	TrackerBackupBucket,
	TrackerBackupCadence,
	TrackerBackupPointer,
	TrackerBackupRetention,
	TrackerBackupWriteResult
} from './backupTypes';

export type { WriteHubBackupOptions };

export const defaultBackupRetention: TrackerBackupRetention = {
	hourly: 24,
	daily: 14
};

/**
 * Export a hub snapshot, write to R2, read-back verify integrity, then atomically advance
 * the cadence pointer. On any write or verification error, the previous good pointer stays intact.
 */
export async function writeHubBackup(
	storage: DurableObjectStorage,
	bucket: TrackerBackupBucket,
	options: WriteHubBackupOptions
): Promise<TrackerBackupWriteResult> {
	const prefix = normalizePrefix(options.prefix ?? '');
	const snapshot = await exportHubSnapshot(storage, options);
	// A retry can reuse the same hour/day after a lost fence receipt.
	const previous = await readLatestBackupPointer(bucket, options.cadence, prefix);
	const base = snapshotObjectKey(prefix, options.cadence, snapshot.snapshotId);
	const key =
		previous?.key === base
			? snapshotObjectKey(prefix, options.cadence, snapshot.snapshotId + '-' + crypto.randomUUID())
			: base;
	const { verified, size } = await writeAndVerifyObject(bucket, key, snapshot);
	const pointer: TrackerBackupPointer = {
		cadence: options.cadence,
		snapshotId: verified.snapshotId,
		key,
		takenAt: verified.takenAt,
		db_id: verified.db_id,
		maxSeq: verified.cursor.maxSeq,
		checksum: verified.checksum,
		size,
		counts: verified.counts
	};
	await bucket.put(pointerObjectKey(prefix, options.cadence), JSON.stringify(pointer), {
		customMetadata: { cadence: options.cadence, checksum: verified.checksum }
	});
	const keep = options.retention?.[options.cadence] ?? defaultBackupRetention[options.cadence];
	const pruned = await pruneOldSnapshots(bucket, {
		prefix,
		cadence: options.cadence,
		keep,
		protectedKey: key
	});
	return {
		ok: true,
		cadence: options.cadence,
		snapshotId: verified.snapshotId,
		key,
		size,
		checksum: verified.checksum,
		db_id: verified.db_id,
		maxSeq: verified.cursor.maxSeq,
		counts: verified.counts,
		pruned
	};
}

async function writeAndVerifyObject(
	bucket: TrackerBackupBucket,
	key: string,
	snapshot: Awaited<ReturnType<typeof exportHubSnapshot>>
) {
	const serialized = JSON.stringify(snapshot);
	await bucket.put(key, serialized, {
		customMetadata: {
			cadence: snapshot.cadence,
			db_id: snapshot.db_id,
			checksum: snapshot.checksum,
			max_seq: String(snapshot.cursor.maxSeq)
		}
	});
	const readBack = await bucket.get(key);
	if (!readBack) {
		throw new Error(`backup verification failed: missing written object ${key}`);
	}
	const raw = await readBack.text();
	const verified = await BackupServerFactory.open(raw);
	if (raw !== serialized) {
		await bucket.delete(key);
		throw new Error(`backup verification failed: read-back mismatch for ${key}`);
	}
	return { verified, size: readBack.size };
}

/** Read the latest verified backup pointer for a cadence, or null if none exists yet. */
export async function readLatestBackupPointer(
	bucket: TrackerBackupBucket,
	cadence: TrackerBackupCadence,
	prefix = ''
): Promise<TrackerBackupPointer | null> {
	const object = await bucket.get(pointerObjectKey(prefix, cadence));
	if (!object) return null;
	const parsed = JSON.parse(await object.text()) as unknown;
	if (
		!isValidPointer(parsed, cadence) ||
		!parsed.key.startsWith(normalizePrefix(prefix) + 'snapshots/' + cadence + '/')
	) {
		throw new Error(`corrupt backup pointer for ${cadence}`);
	}
	return parsed;
}

async function pruneOldSnapshots(
	bucket: TrackerBackupBucket,
	options: { prefix: string; cadence: TrackerBackupCadence; keep: number; protectedKey: string }
): Promise<string[]> {
	const folder = `${options.prefix}snapshots/${options.cadence}/`;
	const listed = await bucket.list({ prefix: folder });
	const sorted = [...listed.objects].map((o) => o.key).sort((a, b) => b.localeCompare(a));
	const toDelete = sorted
		.slice(Math.max(1, options.keep))
		.filter((key) => key !== options.protectedKey);
	if (toDelete.length > 0) await bucket.delete(toDelete);
	return toDelete;
}

function isValidPointer(
	value: unknown,
	cadence: TrackerBackupCadence
): value is TrackerBackupPointer {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		record.cadence === cadence &&
		typeof record.snapshotId === 'string' &&
		typeof record.key === 'string' &&
		typeof record.db_id === 'string' &&
		typeof record.checksum === 'string' &&
		typeof record.maxSeq === 'number'
	);
}
