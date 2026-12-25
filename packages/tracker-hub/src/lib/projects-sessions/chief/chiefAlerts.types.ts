export type ChiefJobOwner = 'off' | 'mac' | 'worker';

export type ChiefAlertKind =
	| 'needs_daniel'
	| 'blocked'
	| 'done'
	| 'hub_message'
	| 'digest'
	| 'approval_released';

export interface ChiefWebhookConfig {
	rehearsalFetch?: ChiefFetch;
	url?: string;
	bearer?: string;
	digestIntervalMs: number;
	retryMs: number;
	timeoutMs: number;
	jobsNode?: string;
}

export interface ChiefFenceState {
	job: string;
	owner: ChiefJobOwner;
	generation: number;
	leaseHolder: string | null;
	leaseExpiresAt: number;
}

export interface ChiefJobFence {
	state(job: string): ChiefFenceState;
	/** Runs work synchronously inside a transaction only while the Worker owns the job. */
	run<T>(job: string, work: (sql: SqlStorage, now: number, generation: number) => T): T | undefined;
	/** Verifies the Worker still owns the job at the exact generation before/after async I/O. */
	verifyWorker(job: string, generation: number): boolean;
}

export interface ChiefOutboxRow {
	id: string;
	kind: ChiefAlertKind;
	item_id: string | null;
	payload: string;
	status: 'pending' | 'sent';
	attempts: number;
	next_at: number;
	created_at: number;
	sent_at: number | null;
	last_error: string | null;
	fence_generation: number;
}

export interface ChiefInboxItem {
	id: string;
	kind: ChiefAlertKind;
	item_id: string | null;
	payload: Record<string, unknown>;
	created_at: number;
	acked_at: number | null;
	acked_by: string | null;
}

export interface ChiefAlertStatus {
	ok: true;
	job: 'chief';
	owner: ChiefJobOwner;
	generation: number;
	paused: boolean;
	last_op_seq: number;
	next_digest_at: number;
	digests_sent: number;
	pending_outbox: number;
	sent_outbox: number;
	pending_inbox: number;
	/** Sent by webhook and not acknowledged yet. */
	sent_unacked: number;
	own_key_acks: number;
	shared_key_acks: number;
}

export interface ChiefTickResult {
	ok: true;
	ran: boolean;
	generation: number;
	enqueued: number;
	delivered: number;
	failed: number;
	next_alarm_at: number | null;
}

export type ChiefFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface ChiefAlertsServiceOptions {
	storage: DurableObjectStorage;
	node: string;
	config: ChiefWebhookConfig;
	fence?: ChiefJobFence;
	now?: () => number;
	fetchImpl?: ChiefFetch;
}

export interface StoredOpRow extends Record<string, SqlStorageValue> {
	seq: number;
	op_id: string;
	item_id: string;
	fields: string;
	hlc: string;
	node: string;
}

export interface StoredItemRow extends Record<string, SqlStorageValue> {
	id: string;
	state: string;
}

export interface DigestEntry {
	id: string;
	kind: ChiefAlertKind;
	itemId: null;
	payload: Record<string, unknown>;
}

export interface ScanContext {
	sql: SqlStorage;
	node: string;
	now: number;
	generation: number;
	hasWebhook: boolean;
	digestIntervalMs: number;
	forceDigest?: boolean;
}

export interface EnqueueEntry {
	id: string;
	kind: ChiefAlertKind;
	itemId: string | null;
	payload: Record<string, unknown>;
}

export interface OutboxSqlRow extends Record<string, SqlStorageValue> {
	id: string;
	kind: string;
	item_id: string | null;
	payload: string;
	status: string;
	attempts: number;
	next_at: number;
	created_at: number;
	sent_at: number | null;
	last_error: string | null;
	fence_generation: number;
}

export interface DrainSummary {
	delivered: number;
	failed: number;
}

export interface InboxSqlRow extends Record<string, SqlStorageValue> {
	id: string;
	kind: string;
	item_id: string | null;
	payload: string;
	created_at: number;
	acked_at: number | null;
	acked_by: string | null;
}
