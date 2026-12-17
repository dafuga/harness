import type { TimerJobFence } from './timerFence.types';
import type {
	ProcessSink,
	PushDeliveryOutcome,
	PushMessage,
	PushQuietHours,
	PushSenderReport,
	PushSubscription,
	RecurringRunIntent,
	ReminderDelivery,
	ReminderSink,
	TimerAlarmPort,
	TimerItem,
	TimerStorePort,
	WebPushSink
} from './timers.types';

export interface WallClockParts {
	readonly year: number;
	readonly month: number;
	readonly day: number;
	readonly hour: number;
	readonly minute: number;
	readonly second: number;
}

export interface QuietWindow {
	readonly enabled: boolean;
	readonly start: string;
	readonly end: string;
	readonly tz?: string;
}

export interface CronField {
	readonly name: string;
	readonly min: number;
	readonly max: number;
	readonly names?: readonly string[];
}

export interface CronSchedule {
	readonly minutes: ReadonlySet<number>;
	readonly hours: ReadonlySet<number>;
	readonly daysOfMonth: ReadonlySet<number>;
	readonly months: ReadonlySet<number>;
	readonly daysOfWeek: ReadonlySet<number>;
	readonly anyDayOfMonth: boolean;
	readonly anyDayOfWeek: boolean;
}

export interface PushState {
	readonly sent: readonly string[];
	readonly lastSentAt: number | null;
	readonly holdUntil: number | null;
	readonly failures: number;
	readonly lastError: string | null;
}

export interface PushStateRow {
	[key: string]: SqlStorageValue;
	sent: string;
	last_sent_at: number | null;
	hold_until: number | null;
	failures: number;
	last_error: string | null;
}

export interface WebPushJobDeps {
	readonly sql: SqlStorage;
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly sink: WebPushSink;
	readonly now: number;
}

export interface ReminderRow {
	[key: string]: SqlStorageValue;
	reminder_key: string;
	item_id: string;
	remind_at: number;
	status: string;
	pings: number;
	next_at: number;
}

export interface RemindersJobDeps {
	readonly sql: SqlStorage;
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly sink: ReminderSink;
	readonly now: number;
}

export interface IgnoreExpiryJobDeps {
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly now: number;
	readonly timeZone?: string;
}

export interface RecurringRow {
	[key: string]: SqlStorageValue;
	item_id: string;
	spec: string;
	last_occurrence: string | null;
}

export interface RecurringContext {
	readonly sql: SqlStorage;
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly sink: ProcessSink;
	readonly item: TimerItem;
	readonly schedule: { every: string; zone: string; spec: string };
	readonly generation: number;
	readonly now: number;
	readonly nextCounter: () => number;
}

export interface RecurringJobDeps {
	readonly sql: SqlStorage;
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly sink: ProcessSink;
	readonly now: number;
}

export interface ItemSqlRow {
	[key: string]: SqlStorageValue;
	id: string;
	state: string;
	clocks: string;
}

export interface TimerDispatcherOptions {
	readonly storage: DurableObjectStorage;
	readonly store: TimerStorePort;
	readonly fence: TimerJobFence;
	readonly alarm: TimerAlarmPort;
	readonly sinks: {
		readonly webPush: WebPushSink;
		readonly reminders: ReminderSink;
		readonly process: ProcessSink;
	};
	readonly now?: () => number;
	readonly timeZone?: string;
}

export interface MockGuardEnv {
	readonly TRACKER_TIMER_MOCK?: string;
	readonly NODE_ENV?: string;
	readonly ENVIRONMENT?: string;
	readonly TRACKER_ENV?: string;
}

export interface MockSinkState {
	readonly logs: string[];
	readonly pushMessages: Array<{ readonly endpoint: string; readonly message: PushMessage }>;
	readonly pushReports: PushSenderReport[];
	readonly reminderDeliveries: ReminderDelivery[];
	readonly runIntents: RecurringRunIntent[];
	readonly outcomes: Map<string, PushDeliveryOutcome>;
	quiet: PushQuietHours;
	subscriptions: PushSubscription[];
	viewError: string | null;
	reminderOutcome: { ok: boolean; error?: string };
}

export interface MockTimerSinks {
	readonly logs: string[];
	readonly pushMessages: Array<{ readonly endpoint: string; readonly message: PushMessage }>;
	readonly pushReports: PushSenderReport[];
	readonly reminderDeliveries: ReminderDelivery[];
	readonly runIntents: RecurringRunIntent[];
	readonly webPush: WebPushSink;
	readonly reminders: ReminderSink;
	readonly process: ProcessSink;
	setQuietHours(quiet: PushQuietHours): void;
	setSubscriptions(subscriptions: readonly PushSubscription[]): void;
	setPushOutcome(endpoint: string, outcome: PushDeliveryOutcome): void;
	setPushViewError(error: string | null): void;
	setReminderOutcome(outcome: { ok: boolean; error?: string }): void;
	activeEndpoints(): string[];
}
