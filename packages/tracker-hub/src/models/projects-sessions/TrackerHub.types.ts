export interface TrackerHubEnv {
	TRACKER_HUB: DurableObjectNamespace;
	TRACKER_HUB_NODE?: string;
	TRACKER_HUB_DO_NAME?: string;
	TRACKER_HUB_DB_ID?: string;
	TRACKER_HUB_IMPORT_TOKEN?: string;
	TRACKER_SYNC_SECRET?: string;
	TRACKER_JOBS_NODE?: string;
	TRACKER_CHIEF_WEBHOOK_URL?: string;
	TRACKER_CHIEF_WEBHOOK_BEARER?: string;
	TRACKER_CHIEF_DIGEST_INTERVAL_MS?: string;
	TRACKER_CHIEF_RETRY_MS?: string;
	TRACKER_CHIEF_TIMEOUT_MS?: string;
	[key: string]: unknown;
}

export interface TrackerHubMetaEntry {
	k: string;
	v: string;
}

export interface TrackerHubImportOp extends TrackerHubOperation {
	seq: number;
	received_at?: number | null;
}

export interface TrackerHubImportStatus {
	ok: true;
	db_id: string;
	max: number;
	counts: {
		ops: number;
		items: number;
		item_notes: number;
		meta: number;
	};
}

export interface TrackerSyncRequest {
	method: string;
	pathAndQuery: string;
	body?: string;
}

export interface TrackerHubOperation {
	op_id: string;
	item_id: string;
	fields: Readonly<Record<string, unknown>>;
	hlc: string;
	node: string;
	actor?: string | null;
}

export interface TrackerHubJournalEntry extends TrackerHubOperation {
	seq: number;
}

export type TrackerHubPayload =
	| { error: string }
	| { ok: true; service: string }
	| { ok: true; applied: number; db_id: string; last: number }
	| {
			ops: readonly TrackerHubJournalEntry[];
			last: number;
			max: number;
			db_id: string;
			hub: string;
			due_policy?: unknown;
	  }
	| { ok: true; hub: string; db_id: string; max: number }
	| { allowed: boolean }
	| { ok: true; revoked: true }
	| { ok: true; machines: readonly unknown[]; run_history?: readonly unknown[] }
	| { ok: true; imported: number; db_id: string }
	| { ok: true; applied: number; db_id: string; max: number }
	| TrackerHubImportStatus;

export interface TrackerHubStore {
	readonly node: string;
	readonly dbId: string;
	maxSeq(): number;
	opsSince(since: number, limit: number): readonly TrackerHubJournalEntry[];
	applyOps(operations: readonly TrackerHubOperation[]): number;
	importMeta(rows: readonly TrackerHubMetaEntry[]): number;
	importOps(operations: readonly TrackerHubImportOp[]): number;
	importStatus(): TrackerHubImportStatus;
	/** Refuse a secret from now on, named by its fingerprint. */
	revokeKey(fingerprint: string): void;
	isRevoked(fingerprint: string): boolean;
	subscribe(listener: () => void): () => void;
	recordMachine(sample: Readonly<Record<string, unknown>> & { node: string }): void;
	latestMachines(): readonly unknown[];
	importRuns(node: string, runs: readonly unknown[]): void;
	runHistoryFor(node: string): readonly unknown[];
}
