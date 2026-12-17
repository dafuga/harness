import type { OutgoingDraftDelivery, OutgoingDraftStatus } from './outgoingDraft.types';

export interface DraftRow {
	id: string;
	item_id: string;
	conversation_id: string;
	created_by: string;
	created_at: number;
	message_json: string;
	approved_sha256: string;
	revision: number;
	status: OutgoingDraftStatus;
	delivery: OutgoingDraftDelivery;
	updated_by: string;
	updated_at: number;
	receipt_json: string | null;
	[key: string]: SqlStorageValue;
}

export interface NewDraftRecord {
	id: string;
	itemId: string;
	conversationId: string;
	by: string;
	at: number;
	messageJson: string;
	approvedSha256: string;
}

export interface DraftVersionStamp {
	id: string;
	revision: number;
	by: string;
	at: number;
}

export interface UpdateRowSpec {
	stamp: DraftVersionStamp;
	updates: string;
	setBindings: SqlStorageValue[];
	whereClause: string;
	whereBindings?: SqlStorageValue[];
}
