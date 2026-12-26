import type {
	TrackerBackupBucket,
	TrackerBackupCadence,
	TrackerBackupJobOwner,
	TrackerBackupRetention,
	TrackerBackupWriteResult,
	TrackerJobFenceClient
} from './backupTypes';
import type { TrackerBackupJobRunner } from './BackupServerFactory.runner';

export interface RawOpRow {
	[key: string]: SqlStorageValue;
	seq: number;
	op_id: string;
	item_id: string;
	fields: string;
	hlc: string;
	node: string;
	received_at: number | null;
	actor: string | null;
}

export interface WriteHubBackupOptions {
	cadence: TrackerBackupCadence;
	hub: string;
	nowMs: number;
	prefix?: string;
	snapshotId?: string;
	retention?: Partial<TrackerBackupRetention>;
}

export interface RestoreHubBackupOptions {
	cadence: TrackerBackupCadence;
	key?: string;
	prefix?: string;
	nowMs?: number;
}

export interface JobFenceState {
	owner: TrackerBackupJobOwner;
	generation: number;
	holder: string | null;
	expiresAt: number;
	records: Map<string, string>;
}

export interface InMemoryJobFenceOptions {
	now?: () => number;
	ttlMs?: number;
	initialOwners?: Readonly<Record<string, TrackerBackupJobOwner>>;
	hubCursor?: () => { db_id: string; maxSeq: number };
}

export interface BackupRunnerOptions {
	storage: DurableObjectStorage;
	bucket: TrackerBackupBucket;
	fence: TrackerJobFenceClient;
	hub: string;
	holder: string;
	prefix?: string;
	now?: () => number;
	retention?: Partial<TrackerBackupRetention>;
	dailyHourUtc?: number;
	dailyMinuteUtc?: number;
}

export type BackupRunOutcome =
	| { status: 'completed'; write: TrackerBackupWriteResult; generation: number }
	| { status: 'replayed'; operation: string; priorResult: string; generation: number }
	| { status: 'skipped'; reason: string; generation: number };

export interface BackupAdminDeps {
	runner: TrackerBackupJobRunner;
	bucket: TrackerBackupBucket;
	prefix?: string;
}

export type MockBackupFault = 'none' | 'put-error' | 'partial-write' | 'corrupt-read' | 'lost-ack';

export interface MockBackupBucketOptions {
	mock: true;
	bucketName?: string;
	env?: Readonly<Record<string, string | undefined>>;
	log?: (message: string) => void;
}

export interface MockBackupBucketHandle {
	readonly bucket: TrackerBackupBucket;
	readonly bucketName: string;
	readonly logs: readonly string[];
	readonly calls: readonly { op: 'put' | 'get' | 'list' | 'delete'; key: string }[];
	setFault(fault: MockBackupFault, targetPrefix?: string): void;
	corruptObject(key: string, value: string): void;
	keys(): readonly string[];
}

export interface MockBucketState {
	store: Map<string, { value: string; customMetadata?: Record<string, string> }>;
	calls: { op: 'put' | 'get' | 'list' | 'delete'; key: string }[];
	fault: MockBackupFault;
	faultPrefix: string;
	log: (message: string) => void;
}
