import type { HomeReminder, HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { BuiltRemindersInput } from '../../components/projects-sessions/builtRemindersView.types';

export type ScheduleInput = BuiltRemindersInput & {
	runs: readonly HomeRun[] | null;
	timeZone: string;
	selected?: string;
};

export type ScheduleActionKind = 'snooze' | 'done' | 'start-session' | 'pause' | 'run-now';

export interface ScheduleInputReceipt {
	readonly receiptId: string;
	readonly targetKind: 'reminder' | 'job';
	readonly targetId: string;
	readonly occurrenceId: string;
	readonly idempotencyKey: string;
	readonly handledElsewhere: boolean;
	readonly status?: 'applied' | 'done' | 'snoozed' | 'started' | 'paused';
	readonly updatedAt?: string;
}

export interface ScheduleIntentRequest {
	readonly reminders: readonly HomeReminder[];
	readonly jobs: readonly HomeRun[];
	readonly timeZone: string;
	readonly now: number;
	readonly action: ScheduleActionKind;
	readonly targetId: string;
	readonly occurrenceId: string;
	readonly idempotencyKey: string;
	readonly receipts: readonly ScheduleInputReceipt[];
	readonly until?: string;
}

/** Display state of one Schedules view: filled, empty, loading, or unavailable. */
export type ScheduleViewState = 'default' | 'empty' | 'loading' | 'error';

export type ScheduleActionError =
	| 'MISSING_TIME_ZONE'
	| 'STALE_OCCURRENCE'
	| 'ALREADY_HANDLED'
	| 'DUPLICATE_OCCURRENCE';
