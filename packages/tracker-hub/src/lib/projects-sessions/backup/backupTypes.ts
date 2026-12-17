import type {
	TrackerHubImportOp,
	TrackerHubMetaEntry
} from '../../../models/projects-sessions/TrackerHub.types';

export type TrackerBackupCadence = 'hourly' | 'daily';

export type TrackerBackupJobOwner = 'mac' | 'worker' | 'off';

export interface TrackerBackupCounts {
	ops: number;
	items: number;
	item_notes: number;
	meta: number;
	machines: number;
	runs: number;
	pending: number;
}

export interface TrackerBackupMachineRow {
	node: string;
	sample: string;
	updated_at: number;
}

export interface TrackerBackupRunRow {
	id: string;
	node: string;
	payload: string;
	updated_at: number;
}

export interface TrackerBackupPendingEntry {
	id: string;
	kind: string;
	payload: string;
	updated_at: number;
}

export interface TrackerBackupPayload {
	meta: readonly TrackerHubMetaEntry[];
	ops: readonly TrackerHubImportOp[];
	machines: readonly TrackerBackupMachineRow[];
	runs: readonly TrackerBackupRunRow[];
	pending: readonly TrackerBackupPendingEntry[];
}

export interface TrackerBackupSnapshot {
	version: 1;
	cadence: TrackerBackupCadence;
	snapshotId: string;
	takenAt: string;
	hub: string;
	db_id: string;
	cursor: { maxSeq: number };
	counts: TrackerBackupCounts;
	checksum: string;
	payload: TrackerBackupPayload;
}

export interface TrackerBackupPointer {
	cadence: TrackerBackupCadence;
	snapshotId: string;
	key: string;
	takenAt: string;
	db_id: string;
	maxSeq: number;
	checksum: string;
	size: number;
	counts: TrackerBackupCounts;
}

export interface TrackerBackupObjectBody {
	readonly key: string;
	readonly size: number;
	readonly customMetadata?: Record<string, string>;
	text(): Promise<string>;
}

export interface TrackerBackupListResult {
	readonly objects: readonly { readonly key: string; readonly size: number }[];
}

/** Structural subset of Cloudflare R2Bucket so Worker R2 and offline mock adapters share one interface. */
export interface TrackerBackupBucket {
	put(
		key: string,
		value: string,
		options?: { customMetadata?: Record<string, string> }
	): Promise<{ key: string; size: number } | null>;
	get(key: string): Promise<TrackerBackupObjectBody | null>;
	list(options?: { prefix?: string }): Promise<TrackerBackupListResult>;
	delete(keys: string | string[]): Promise<void>;
}

export interface TrackerBackupRetention {
	hourly: number;
	daily: number;
}

export interface TrackerBackupWriteResult {
	ok: true;
	cadence: TrackerBackupCadence;
	snapshotId: string;
	key: string;
	size: number;
	checksum: string;
	db_id: string;
	maxSeq: number;
	counts: TrackerBackupCounts;
	pruned: readonly string[];
}

export interface TrackerBackupRestoreReport {
	ok: true;
	cadence: TrackerBackupCadence;
	snapshotId: string;
	key: string;
	db_id: string;
	cursor: { maxSeq: number };
	counts: TrackerBackupCounts;
	parity: {
		dbIdMatch: boolean;
		cursorMatch: boolean;
		countsMatch: boolean;
		journalMatch: boolean;
		pendingMatch: boolean;
	};
}

export interface TrackerHubStateComparison {
	ok: boolean;
	diffs: readonly string[];
	source: { db_id: string; maxSeq: number; counts: TrackerBackupCounts };
	restored: { db_id: string; maxSeq: number; counts: TrackerBackupCounts };
}

export interface TrackerJobFenceRequest {
	job: string;
	action: 'acquire' | 'renew' | 'release' | 'record';
	holder: string;
	generation: number;
	operation: string;
	db_id?: string;
	cursor?: number;
	result?: string;
}

export interface TrackerJobFenceReply {
	allowed: boolean;
	generation: number;
	expiresAt: number;
	owner: TrackerBackupJobOwner;
	result?: string;
	reason?: string;
}

export interface TrackerJobOwnerChange {
	job: string;
	owner: TrackerBackupJobOwner;
	generation: number;
}

/** Client interface matching B1 aa13pd /sync/job-fence and /admin/job-owner contract. */
export interface TrackerJobFenceClient {
	fence(request: TrackerJobFenceRequest): Promise<TrackerJobFenceReply>;
	setOwner(change: TrackerJobOwnerChange): Promise<TrackerJobFenceReply>;
	status(job: string): Promise<{
		job: string;
		owner: TrackerBackupJobOwner;
		generation: number;
		holder: string | null;
		expiresAt: number;
	}>;
}
