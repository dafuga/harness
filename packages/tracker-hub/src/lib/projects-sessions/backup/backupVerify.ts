import { sha256Hex } from './backupFormat';
import type { TrackerBackupSnapshot } from './backupTypes';

/** Parse and cryptographically verify a serialized snapshot, throwing on any corruption. */
export async function verifyBackupSnapshot(raw: string): Promise<TrackerBackupSnapshot> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error('corrupt backup snapshot: invalid JSON');
	}
	if (!isRecord(parsed) || parsed.version !== 1) {
		throw new Error('corrupt backup snapshot: unsupported or missing version');
	}
	assertSnapshotMetadata(parsed);
	const snapshot = parsed as unknown as TrackerBackupSnapshot;
	const expectedChecksum = await sha256Hex(JSON.stringify(snapshot.payload));
	if (expectedChecksum !== snapshot.checksum) {
		throw new Error('corrupt backup snapshot: checksum mismatch');
	}
	assertPayloadArrays(snapshot);
	assertCountsAndCursor(snapshot);
	return snapshot;
}

function assertSnapshotMetadata(parsed: Record<string, unknown>): void {
	if (parsed.cadence !== 'hourly' && parsed.cadence !== 'daily') {
		throw new Error('corrupt backup snapshot: invalid cadence');
	}
	if (!hasValidMetadataStrings(parsed)) {
		throw new Error('corrupt backup snapshot: invalid metadata strings');
	}
	if (!isRecord(parsed.cursor) || !isRecord(parsed.counts) || !isRecord(parsed.payload)) {
		throw new Error('corrupt backup snapshot: missing metadata objects');
	}
}

function hasValidMetadataStrings(parsed: Record<string, unknown>): boolean {
	return (
		typeof parsed.snapshotId === 'string' &&
		typeof parsed.db_id === 'string' &&
		parsed.db_id.length > 0 &&
		typeof parsed.checksum === 'string' &&
		parsed.checksum.length === 64
	);
}

function assertPayloadArrays(snapshot: TrackerBackupSnapshot): void {
	const { payload } = snapshot;
	const collections = [payload.ops, payload.meta, payload.machines, payload.runs, payload.pending];
	if (collections.some((list) => !Array.isArray(list))) {
		throw new Error('corrupt backup snapshot: missing payload collections');
	}
}

function assertCountsAndCursor(snapshot: TrackerBackupSnapshot): void {
	const { counts, payload, cursor } = snapshot;
	const pairs: [number, number][] = [
		[payload.ops.length, counts.ops],
		[payload.meta.length, counts.meta],
		[payload.machines.length, counts.machines],
		[payload.runs.length, counts.runs],
		[payload.pending.length, counts.pending]
	];
	if (pairs.some(([actual, expected]) => actual !== expected)) {
		throw new Error('corrupt backup snapshot: payload count mismatch');
	}
	const lastSeq = payload.ops.length > 0 ? payload.ops[payload.ops.length - 1].seq : 0;
	if (typeof cursor.maxSeq !== 'number' || cursor.maxSeq !== lastSeq) {
		throw new Error('corrupt backup snapshot: cursor maxSeq mismatch');
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
