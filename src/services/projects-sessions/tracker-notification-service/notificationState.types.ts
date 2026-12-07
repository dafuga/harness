// @harness-uid u_vqnqshfas2
import type {
	TrackerDeliveryRequest,
	TrackerDestination,
	TrackerPayloadFields,
	TrackerWebhookEvent
} from '../TrackerNotificationService.types';

export type CallbackEvent = 'done' | 'resolved';
export type AttentionKind = 'needs_daniel' | 'launch_wait' | 'blocked' | 'done';
export type ReminderKind = 'flag' | 'due' | 'scheduled';

export interface RetryRow {
	key: string;
	createdAt: number;
	nextAt: number;
	attempts: number;
	lastError?: string | null;
}

export interface CallbackRow extends RetryRow {
	itemId: string;
	targetId: string;
	destination?: TrackerDestination;
	legacyTarget?: string;
	events: CallbackEvent[];
	status: 'pending' | 'ok' | 'failed';
	doneAt?: number;
}

export interface WebhookPayload extends TrackerPayloadFields {
	event_id: string;
	event: TrackerWebhookEvent;
	item_id: string | null;
	needs_daniel: boolean;
	escalation: number;
	owner?: string | null;
	agent?: string | null;
}

export interface OutboxRow extends RetryRow {
	kind: TrackerWebhookEvent;
	itemId: string | null;
	payload: WebhookPayload;
	status: 'pending' | 'sent' | 'dropped' | 'failed';
	sentAt?: number;
}

/** Read-only history of sent and dropped outbox rows, so an update need not load it all. */
export interface SettledOutbox {
	get(key: string): OutboxRow | undefined;
	sentRows(itemId: string | undefined, kinds: readonly string[], since?: number): OutboxRow[];
	summary(): { counts: Record<string, number>; lastSent: number };
}

export interface ReminderRow {
	key: string;
	itemId: string;
	kind: ReminderKind;
	status: 'active' | 'closed';
	createdAt: number;
	nextAt: number;
	pings: number;
	lastPing?: number;
	firstPing?: number;
}

export interface DirectReminderBrief {
	id: string;
	title: string | null;
	kind: string | null;
	question: string | null;
	due: string | null;
	owner: string | null;
	agent: string | null;
	reason: 'needs_daniel' | 'due';
	reminder_number: number;
	first_noticed_at: string;
	waiting_minutes?: number;
}

export interface FlagRow {
	key: string;
	itemId: string;
	status: 'active' | 'closed';
	nextAt: number;
	escalation: number;
	createdAt: number;
}

export interface AttentionPayload extends TrackerPayloadFields {
	event: AttentionKind;
	item_id: string;
	title: string | null;
	at: string;
}

export interface AttentionRow {
	key: string;
	kind: AttentionKind;
	itemId: string;
	line: AttentionPayload;
	createdAt: number;
	status: 'pending' | 'dropped' | 'sent';
	sentAt?: number;
	batchId?: string;
}

export interface AttentionItemState {
	status: string | null;
	needs: boolean;
	resolved: boolean;
}

export interface DeliveryAttempt {
	kind: 'callback' | 'reminders' | 'outbox' | 'attention' | 'scheduled';
	keys: string[];
	request: TrackerDeliveryRequest;
	startedAt: number;
	holdWhenPaused?: boolean;
}

export interface TrackerNotificationState {
	callbacks: Map<string, CallbackRow>;
	reminders: Map<string, ReminderRow>;
	flags: Map<string, FlagRow>;
	/** Unsettled outbox rows, plus the rows of an outbox attempt still in flight. */
	outbox: Map<string, OutboxRow>;
	/** Sent and dropped outbox rows a store keeps out of `outbox`; read them through outboxHistory. */
	settledOutbox?: SettledOutbox;
	attention: Map<string, AttentionRow>;
	attentionItems: Map<string, AttentionItemState>;
	cursor: number | null;
	attentionInitialized?: boolean;
	paused?: { at: number; by: string | null };
	forceAttention?: boolean;
	lastAttentionAttempt?: number;
	lastAttentionSent?: number;
	digestsSent?: number;
	lastAttentionError?: string;
	inFlight?: DeliveryAttempt;
}

export interface WebhookEntryDetails {
	at?: number;
	escalation?: number;
	changedFields?: string[];
	payload?: TrackerPayloadFields;
}
