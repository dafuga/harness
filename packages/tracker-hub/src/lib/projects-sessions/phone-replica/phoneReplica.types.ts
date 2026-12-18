export type PhoneReplicaAction =
	| 'note'
	| 'flag'
	| 'answer'
	| 'block'
	| 'ignore'
	| 'start'
	| 'reopen'
	| 'unblock'
	| 'done'
	| 'unignore'
	| 'remind'
	| 'resolve';

export type TrackerStage = 'idea' | 'detail' | 'design' | 'build';

export interface PhoneReplicaAskOption {
	label: string;
	effect: string;
	recommended?: true;
}

export interface PhoneTrackerRow {
	stage: TrackerStage;
	planning: {
		artifacts: Partial<Record<TrackerStage, Record<string, unknown>>>;
		promotions: { stage: Exclude<TrackerStage, 'idea'>; by: string; at: string }[];
	};
	id: string;
	title: string;
	project: string;
	status: string;
	updatedAt: string | null;
	dueAt: string | null;
	attentionRevision: string;
	notes: { id: string; author: string; at: string; text: string }[];
	flag: {
		state: 'open' | 'resolved';
		at: string | null;
		question: string;
		options?: PhoneReplicaAskOption[];
		confirm?: string;
	} | null;
	runs: {
		id: string;
		origin: string;
		state: string;
		outcome: string | null;
		queuedAt: number | null;
		startedAt: number | null;
		endedAt: number | null;
	}[];
}

export interface ProjectionRow {
	id: string;
	json: string;
}

export interface FeedRow {
	seq: string;
	id: string;
	json: string | null;
}

export interface PhoneReplicaSnapshot {
	id: string;
	startedAt: number;
	cursor: string;
	rows: ProjectionRow[];
}

export interface PhoneReplicaIntent {
	itemId: string;
	intentId: string;
	action: PhoneReplicaAction;
	text: string;
	revision: string | null;
	expectedStatus: string | null;
	option: number | null;
	confirmed: boolean;
}

export type PhoneReplicaReceipt =
	| { intentId: string; status: 'accepted' }
	| {
			intentId: string;
			status: 'conflict';
			reason: 'intent' | 'item' | 'attention' | 'duplicate';
	  };

export interface PhoneReplicaJobFence {
	run<T>(job: 'phone-replica', fn: (sql: SqlStorage, now: number) => T): T | undefined;
}

export interface PhoneReplicaCaller {
	peer: string;
	scoped: boolean;
}

export interface PhoneReplicaRouteContext {
	storage: DurableObjectStorage;
	dbId: string;
	hubNode: string;
	now: () => number;
	fence?: PhoneReplicaJobFence;
	onMutation?: () => void;
}

export interface StoredPhoneItem {
	id: string;
	state: Record<string, unknown>;
	clocks: Record<string, string>;
	updatedAt: string | null;
}

export interface StoredSnapshotRow {
	scope: string;
	id: string;
	started_at: number;
	cursor: string;
	rows: string;
	[key: string]: SqlStorageValue;
}

export interface ItemSqlRow {
	id: string;
	state: string;
	clocks: string;
	updated_at: string | null;
	[key: string]: SqlStorageValue;
}

export interface NoteSqlRow {
	hlc: string;
	author: string | null;
	text: string | null;
	[key: string]: SqlStorageValue;
}

export interface RunSqlRow {
	id: string;
	node: string;
	payload: string;
	[key: string]: SqlStorageValue;
}
