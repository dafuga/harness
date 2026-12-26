export type SyncErrorCode =
	| 'MISSING_CHANGE_IN_CHAIN'
	| 'SCOPE_CHECK_FAILED'
	| 'HOST_RECEIPT_MISSING'
	| 'DISALLOWED_PATH'
	| 'STORAGE_LIMIT_REACHED';

export type SyncState =
	| 'waiting'
	| 'validating'
	| 'reading-sealed-data'
	| 'awaiting-host-receipt'
	| 'completed'
	| 'refused';

export type SyncMethod = 'GET' | 'POST' | 'PUT';
export type SyncOperation = 'read' | 'append';

export interface SyncRequestInput {
	actor: string;
	accountId: string;
	authorizedScope: string;
	correlationId: string;
	method: string;
	syncPath: string;
	sinceOrder?: number;
	expectedPredecessor?: string | null;
}

export interface ValidatedSyncRequest {
	actor: string;
	accountId: string;
	authorizedScope: string;
	correlationId: string;
	method: SyncMethod;
	syncPath: string;
	resource: string;
	sinceOrder?: number;
	expectedPredecessor?: string | null;
}

export interface SyncIntent {
	kind: 'ReadSealedData' | 'AppendSealedData';
	operation: SyncOperation;
	method: SyncMethod;
	syncPath: string;
	resource: string;
	actor: string;
	accountId: string;
	authorizedScope: string;
	correlationId: string;
	sinceOrder?: number;
	expectedPredecessor?: string | null;
}

export interface SyncHostReceipt {
	trusted: boolean;
	storeVerified: boolean;
	correlationId: string;
	accountId: string;
	syncPath: string;
	operation: SyncOperation;
	status: number;
}

export interface SyncChainLinkInput {
	seq: number;
	prev: string;
	headSeq: number;
	headHash: string | null;
}

export type SyncResult<T> =
	| { ok: true; state: SyncState; value: T }
	| { ok: false; state: SyncState; code: SyncErrorCode; message: string };
