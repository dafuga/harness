import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { initializeOutgoingDrafts } from '../reviews-drafts/OutgoingDraftStore';
import { sha256Hex } from './BackupServerFactory.format';
import { readLatestBackupPointer } from './BackupServerFactory.writer';
import type { BackupAdminDeps } from './backupInternal.types';
import type {
	TrackerBackupCadence,
	TrackerBackupPointer,
	TrackerBackupSnapshot
} from './backupTypes';

export type { BackupAdminDeps };

const confirmPointer = confirmReceipt({ outcomes: ['matched'] });
const { json, refuse } = respond({
	refusals: {
		badCadence: [400, 'cadence must be hourly or daily'],
		missingObject: [404, 'missing backup object'],
		verifyFailed: [422, 'backup verification failed'],
		notFound: [404, 'not found']
	}
});

/** 1. verify-snapshot: parse and cryptographically verify a serialized snapshot. */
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
	if (snapshot.payload.meta.find((row) => row.k === 'db_id')?.v !== snapshot.db_id) {
		throw new Error('corrupt backup snapshot: database mismatch');
	}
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

function pointerMatches(copy: TrackerBackupSnapshot, pointer: TrackerBackupPointer): boolean {
	return (
		copy.cadence === pointer.cadence &&
		copy.snapshotId === pointer.snapshotId &&
		copy.takenAt === pointer.takenAt &&
		copy.db_id === pointer.db_id &&
		copy.cursor.maxSeq === pointer.maxSeq &&
		copy.checksum === pointer.checksum
	);
}

/** BackupServerFactory: verify-snapshot -> check-restore-target -> report-summary. */
export class BackupServerFactory {
	/** 1. verify-snapshot: verify snapshot integrity and optional pointer receipt. */
	static async open(raw: string, pointer?: TrackerBackupPointer) {
		const copy = await verifyBackupSnapshot(raw);
		if (!pointer) return copy;
		const verified = confirmPointer(copy, {
			parse: () => copy,
			match: (snapshot) => (pointerMatches(snapshot, pointer) ? 'matched' : undefined)
		});
		if (!verified.confirmed) throw new Error('backup pointer mismatch');
		return copy;
	}

	/** 2. check-restore-target: require an empty store for backup restore or native import. */
	static emptyTarget(sql: SqlStorage) {
		initializeOutgoingDrafts(sql);
		for (const table of ['items', 'ops', 'item_notes', 'machines', 'runs', 'outgoing_drafts']) {
			if (sql.exec('SELECT 1 FROM ' + table + ' LIMIT 1').toArray().length) return false;
		}
		for (const table of ['pending_state', 'native_snapshot']) {
			const exists = sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", table);
			if (
				exists.toArray().length &&
				sql.exec('SELECT 1 FROM ' + table + ' LIMIT 1').toArray().length
			)
				return false;
		}
		return !sql.exec("SELECT 1 FROM meta WHERE k NOT IN ('db_id','created_at') LIMIT 1").toArray()
			.length;
	}

	/** 3. report-summary: return verified counts and metadata without row data. */
	static summary(snapshot: TrackerBackupSnapshot) {
		return {
			ok: true as const,
			cadence: snapshot.cadence,
			snapshotId: snapshot.snapshotId,
			takenAt: snapshot.takenAt,
			db_id: snapshot.db_id,
			maxSeq: snapshot.cursor.maxSeq,
			counts: snapshot.counts,
			checksum: snapshot.checksum
		};
	}
}

/** Admin HTTP handler for /admin/backup/* routes on the BackupServerFactory line. */
export async function routeAdminBackup(
	deps: BackupAdminDeps,
	method: string,
	path: string,
	body: string
): Promise<Response | null> {
	if (!path.startsWith('/admin/backup')) return null;
	if (method === 'GET' && path === '/admin/backup/status') return json(await deps.runner.status());
	if (method === 'POST' && path === '/admin/backup/run') {
		const cadence = parseCadence(body);
		if (!cadence) return refuse('badCadence');
		return json({ ok: true, cadence, outcome: await deps.runner.runCadence(cadence) });
	}
	if (method === 'POST' && path === '/admin/backup/verify') return handleVerify(deps, body);
	return refuse('notFound');
}

async function handleVerify(deps: BackupAdminDeps, body: string): Promise<Response> {
	const cadence = parseCadence(body);
	if (!cadence) return refuse('badCadence');
	try {
		const pointer = await readLatestBackupPointer(deps.bucket, cadence, deps.prefix ?? '');
		if (!pointer) return json({ error: `no ${cadence} backup found` }, 404);
		const object = await deps.bucket.get(pointer.key);
		if (!object) {
			console.error('Tracker backup verification failed', cadence);
			return refuse('missingObject');
		}
		const snapshot = await BackupServerFactory.open(await object.text(), pointer);
		return json(BackupServerFactory.summary(snapshot));
	} catch {
		console.error('Tracker backup verification failed', cadence);
		return refuse('verifyFailed');
	}
}

function parseCadence(body: string): TrackerBackupCadence | null {
	try {
		const parsed = JSON.parse(body || '{}') as { cadence?: unknown };
		return parsed.cadence === 'hourly' || parsed.cadence === 'daily' ? parsed.cadence : null;
	} catch {
		return null;
	}
}
