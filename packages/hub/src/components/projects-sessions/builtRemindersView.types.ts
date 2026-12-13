// @harness-uid u_hfjobvacay
import type { HomeReminder } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { PersonalWorkspaceReminder } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import type { HubRemindersChip } from '$reports/built/pages/HubRemindersPage.types';

/** The live data the old Reminders page reads, as Hub has it. */
export interface BuiltRemindersInput {
	/** Tracker reminders from the linked Mac; null while unread. */
	live: HomeReminder[] | null;
	/** Reminders kept in the personal workspace store. */
	stored: PersonalWorkspaceReminder[];
	scope: HubScope;
	/** The current time, in epoch milliseconds. */
	now: number;
}

/** One reminder as the built page lists it. */
export interface BuiltReminderItem {
	key: string;
	/** The full reminder, for the detail dialog and for Done and Snooze. */
	reminder: HomeReminder;
	/** Only Tracker reminders can be marked done or snoozed. */
	live: boolean;
	title: string;
	dueLabel: string;
	sourceLabel: string;
	dueNow: boolean;
}

export interface BuiltReminderGroupView {
	heading: string;
	count: string;
	items: BuiltReminderItem[];
	emptyText: string;
}

export interface BuiltRemindersView {
	summary: string;
	desktopChips: HubRemindersChip[];
	phoneChips: HubRemindersChip[];
	work: BuiltReminderGroupView;
	personal: BuiltReminderGroupView;
}
