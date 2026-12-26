// @harness-uid u_vqnqshfas2
import type { ModelChatSessionAdapter } from '../../adapters/agents-providers/AgyChatSessionAdapter.types';
import type { TrackerNotificationState } from './tracker-notification-service/notificationState.types';

export interface TrackerDestination {
	kind: 'http' | 'command';
	/** Stable, opaque destination reference. The adapter owns resolution. */
	id: string;
}

export interface TrackerItemCallback extends TrackerDestination {
	node: string;
	legacyTarget?: string;
}

export interface TrackerNotificationItem {
	id: string;
	title: string | null;
	kind: string | null;
	status: string | null;
	needs_daniel: boolean | number;
	chief_review?: string | null;
	chief_answer?: string | null;
	resolved: boolean | number;
	deleted: boolean | number;
	owner: string | null;
	agent: string | null;
	due: string | null;
	remind_at?: string | null;
	parked_until?: string | null;
	question: string | null;
	answer: string | null;
	answered_by?: string | null;
	answered_at?: string | null;
	answer_option?: string | null;
	blocked_reason: string | null;
	clocks: Readonly<Record<string, string | undefined>>;
	notes?: string | null;
	callback?: TrackerItemCallback | null;
	every?: string | null;
	occurrence?: string | null;
	auto?: string | null;
}

export interface TrackerNotificationOp {
	seq: number;
	item_id: string;
	hlc: string;
	node: string;
	actor: string | null;
	fields: Readonly<Record<string, unknown>>;
}

export interface TrackerNotificationSource {
	node: string;
	tz: string;
	createdAt: number;
	items(): readonly TrackerNotificationItem[];
	scheduledItems?(through: number): readonly TrackerNotificationItem[];
	directReminderItems?(): readonly TrackerNotificationItem[];
	callbackItems?(): readonly TrackerNotificationItem[];
	flaggedItems?(): readonly TrackerNotificationItem[];
	dueItems?(): readonly TrackerNotificationItem[];
	item(id: string): TrackerNotificationItem | undefined;
	agent(
		name: string
	):
		| { name: string; target: TrackerDestination; createdAt: number; legacyTarget?: string }
		| undefined;
	maxSeq(): number;
	/** Return up to limit operations in ascending sequence order. */
	opsSince(seq: number, limit: number): readonly TrackerNotificationOp[];
	publicItem(id: string): unknown;
	digest(now: number): unknown;
	latestNote(id: string): string | undefined;
	launchStarted(id: string, token: string): boolean;
}

export interface TrackerNotificationQueue {
	/** Read the current committed queue state without cloning or writing. */
	peek?<T>(inspect: (state: Readonly<TrackerNotificationState>) => T): T;
	/** Atomically persist mutations to the draft or keep the previous state on error. */
	update<T>(change: (draft: TrackerNotificationState) => T): T;
	/** Serialize workers sharing this durable queue, across the send and outcome commit. */
	exclusive<T>(work: () => Promise<T>): Promise<T>;
}

export interface TrackerDeliveryRequest {
	/** Idempotency key at the destination, stable across an uncertain send and restart. */
	id: string;
	destination: TrackerDestination;
	body: string;
	headers?: Readonly<Record<string, string>>;
	environment?: Readonly<Record<string, string>>;
}

export type TrackerDeliveryResult =
	| { status: 'sent'; reply?: string }
	/** `busy` means the target cannot take a message right now, so a digest retries soon. */
	| { status: 'rejected'; error: string; busy?: boolean };

export interface TrackerNotificationDestinations {
	available(destination: TrackerDestination): boolean;
	/**
	 * Deliver or replay the receipt for (destination, id). Return rejected only when no
	 * side effect occurred, with a safe diagnostic. Throw for uncertain outcomes; the
	 * tick retries both with backoff, so a replayed id must not repeat the effect.
	 */
	send(request: TrackerDeliveryRequest): Promise<TrackerDeliveryResult>;
}

/** One Hub message for Chief of Staff, already worded for the reader. */
export interface TrackerChiefMessage {
	id: string;
	itemId: string;
	text: string;
}

/** One formatted watchdog alert batch for Chief of Staff. */
export interface TrackerChiefAlert {
	id: string;
	text: string;
}

export interface TrackerChiefChannel {
	/** Sends once per message id; the destination dedupes a retry by its idempotency key. */
	send(message: TrackerChiefMessage): Promise<{ attempt: string; result: TrackerDeliveryResult }>;
	/** Sends one watchdog alert batch through the same serialized Chief of Staff queue. */
	sendAlert?(alert: TrackerChiefAlert): Promise<{ attempt: string; result: TrackerDeliveryResult }>;
}

export type TrackerWebhookEvent =
	| 'needs_daniel'
	| 'due'
	| 'blocked'
	| 'done'
	| 'resolved'
	| 'changed'
	| 'recurring_due'
	| 'autolaunch';

export interface TrackerWebhookRoute {
	destination: TrackerDestination;
	aliases?: readonly string[];
}

export interface TrackerWebhookOptions {
	destination: TrackerDestination;
	routes?: Readonly<Record<string, TrackerWebhookRoute>>;
	unrouted?: Partial<Record<TrackerWebhookEvent, 'cos' | 'drop'>>;
	changedFields?: 'all' | readonly string[];
	batch?: boolean;
	windowMinutes?: number;
	urgent?: readonly string[];
	coalesceMinutes?: number;
	reminderTimes?: readonly string[];
	/** Exact item IDs. Open items rotate one per delivered digest from 08:00 to 22:00 Lisbon. */
	suggestions?: readonly string[];
}

export interface TrackerNotificationOptions {
	source: TrackerNotificationSource;
	queue: TrackerNotificationQueue;
	destinations: TrackerNotificationDestinations;
	now: () => number;
	role: 'hub' | 'spoke';
	chiefOfStaff?: TrackerDestination;
	/** Active structured chat adapter when Chief of Staff runs on agy/claude/codex stream-json. */
	chiefSession?: () => ModelChatSessionAdapter | undefined;
	scheduledReminders?: TrackerDestination;
	scheduledOnly?: boolean;
	ownsJob?: (job: string) => boolean;
	webhook?: TrackerWebhookOptions;
	reminderIntervalMinutes?: number;
	retryMinutes?: number;
	/** Receives one safe line for each failed delivery attempt. */
	log?(message: string): void;
}

/** Extensible legacy event fields serialized by the notification transport. */
export type TrackerPayloadFields = Record<string, unknown>;

export type TrackerWebhookEnqueue =
	| {
			kind: 'recurring_due';
			key: string;
			itemId: string;
			at: number;
			payload: TrackerPayloadFields;
	  }
	| { kind: 'autolaunch'; key: string; payload: TrackerPayloadFields }
	| { kind: 'launch_wait'; itemId: string; computer: string; reason: string };

export type { TrackerNotificationState };
