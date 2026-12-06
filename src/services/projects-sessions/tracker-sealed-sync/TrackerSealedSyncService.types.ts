// @harness-uid u_grqcubeu7b
import type {
	ScopeKeys,
	SealedJsonValue
} from '../../../../packages/remote/src/models/networking-security/Sealed.types';
import type { TrackerOperation } from '../../../repositories/projects-sessions/TrackerOperationRepository.types';

export interface SealedAccountRecord {
	kind: string;
	[key: string]: SealedJsonValue | undefined;
}

export interface StoredSealedRecord {
	seq: number;
	opId: string;
	kind: string;
	payload: SealedAccountRecord;
}

export interface OutboxEntry {
	localSeq: number;
	envelope: string;
}

export interface SyncPage {
	ops: { seq: number; opId: string; envelope: string }[];
	next: number;
	more: boolean;
}

export interface TrackerSealedSyncStore {
	/** Atomically persist an envelope before it may be uploaded. */
	stage(entry: OutboxEntry): void;
	pending(): readonly OutboxEntry[];
	acknowledge(entries: readonly OutboxEntry[]): void;
	cursor(): number;
	/** Compare the current cursor and commit operations, preserved records, and replacement cursor together. */
	apply(
		after: number,
		next: number,
		operations: readonly TrackerOperation[],
		records?: readonly StoredSealedRecord[]
	): void;
}

export interface TrackerSealedSyncOptions {
	origin: URL;
	deviceId: string;
	/** Supplies an authenticated request without exposing session credentials to the journal. */
	request: typeof fetch;
	currentKeys: ScopeKeys;
	keysAt(epoch: number): ScopeKeys | undefined;
	store: TrackerSealedSyncStore;
	/** Admission for a decrypted operation before it can enter the local item projection. */
	acceptOperation?(operation: TrackerOperation): boolean;
	/** Admission for a decrypted account-scope record before it is preserved locally. */
	acceptRecord?(record: SealedAccountRecord): boolean;
}

/** One enrolled scope, supplied by the native device enrollment boundary. */
export interface TrackerSealedNodeOptions extends Omit<
	TrackerSealedSyncOptions,
	'store' | 'acceptOperation'
> {
	/** Stable account, journal, device, endpoint and scope identity. */
	logId: string;
	belongsToScope(operation: TrackerOperation): boolean;
}
