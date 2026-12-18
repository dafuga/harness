export type OutgoingChannel =
	| 'gmail'
	| 'slack'
	| 'imessage'
	| 'sms'
	| 'telegram'
	| 'github-comment'
	| 'post';

export interface OutgoingThreadRef {
	id: string;
	label: string;
	url?: string;
}

export interface OutgoingMessage {
	channel: OutgoingChannel;
	account: string;
	to: readonly string[];
	cc: readonly string[];
	subject?: string;
	thread?: OutgoingThreadRef;
	body: string;
}

export interface OutgoingDraftReceipt {
	reference: string;
	url?: string;
}

export type OutgoingDraftStatus = 'draft' | 'sent' | 'discarded';
export type OutgoingDraftDelivery = 'idle' | 'sending' | 'failed' | 'unconfirmed';

export interface OutgoingDraft {
	id: string;
	itemId: string;
	conversationId: string;
	by: string;
	at: number;
	message: OutgoingMessage;
	approvedSha256: string;
	revision: number;
	status: OutgoingDraftStatus;
	delivery: OutgoingDraftDelivery;
	updatedBy: string;
	updatedAt: number;
	receipt: OutgoingDraftReceipt | null;
}

export interface OutgoingDraftReviewItem extends OutgoingDraft {
	canSend: boolean;
}

export interface OutgoingDraftActor {
	kind: 'agent' | 'owner';
	by: string;
}

export interface OutgoingDraftRevisionRef {
	id: string;
	revision: number;
}

export interface OutgoingDraftSinkPayload {
	draftId: string;
	revision: number;
	attempt: string;
	bytes: Uint8Array;
	sha256: string;
	message: OutgoingMessage;
}

export type OutgoingDraftSendResult =
	| { kind: 'sent'; receipt: OutgoingDraftReceipt }
	| { kind: 'failed' | 'unconfirmed' };

export interface OutgoingDraftSink {
	canSend(message: OutgoingMessage): boolean;
	send(payload: OutgoingDraftSinkPayload): Promise<OutgoingDraftSendResult>;
}
