import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';

export type TimerJobName = 'web-push' | 'reminders' | 'ignore-expiry' | 'recurring';

export interface TimerItem {
	readonly id: string;
	readonly state: Readonly<Record<string, unknown>>;
	readonly clocks: Readonly<Record<string, string>>;
}

export interface PushAsk {
	readonly itemId: string;
	readonly title: string;
	readonly question: string;
}

export interface PushSubscription {
	readonly endpoint: string;
	readonly keys: { readonly p256dh: string; readonly auth: string };
}

export interface PushQuietHours {
	readonly enabled: boolean;
	readonly start: string;
	readonly end: string;
}

export interface PushSenderView {
	readonly quiet: PushQuietHours;
	readonly subscriptions: readonly PushSubscription[];
}

export interface PushMessage {
	readonly title: string;
	readonly body: string;
	readonly count: number;
	readonly itemIds: readonly string[];
}

export type PushDeliveryOutcome = 'delivered' | 'gone' | 'failed';

export interface PushSenderReport {
	readonly delivered: readonly string[];
	readonly gone: readonly string[];
}

export interface WebPushSink {
	readSenderView(): Promise<PushSenderView>;
	send(target: PushSubscription, message: PushMessage): Promise<PushDeliveryOutcome>;
	reportDelivery(report: PushSenderReport): Promise<void>;
}

export interface ReminderDelivery {
	readonly operation: string;
	readonly itemId: string;
	readonly title: string;
	readonly remindAt: string;
	readonly reminderNumber: number;
	readonly sentAt: string;
}

export interface ReminderSink {
	deliver(delivery: ReminderDelivery): Promise<{ readonly ok: boolean; readonly error?: string }>;
}

export interface RecurringRunIntent {
	readonly operation: string;
	readonly itemId: string;
	readonly occurrence: string;
	readonly nextDue: string;
	readonly every: string;
	readonly timeZone: string;
	readonly missed: readonly string[];
}

export interface ProcessSink {
	enqueueRunIntent(intent: RecurringRunIntent): Promise<void>;
}

export interface TimerAlarmPort {
	setAlarm(atMs: number): Promise<void> | void;
	deleteAlarm(): Promise<void> | void;
}

export interface TimerStorePort {
	readonly node: string;
	readonly dbId: string;
	maxSeq(): number;
	listItems(): readonly TimerItem[];
	getItem(id: string): TimerItem | undefined;
	applyOps(operations: readonly TrackerHubOperation[]): number;
}

export interface TimerJobOutcome {
	readonly job: TimerJobName;
	readonly ran: boolean;
	readonly effects: number;
	readonly nextAt: number | null;
}

export interface TimerDispatchSummary {
	readonly at: number;
	readonly nextAlarmAt: number | null;
	readonly jobs: Readonly<Record<TimerJobName, TimerJobOutcome>>;
}
