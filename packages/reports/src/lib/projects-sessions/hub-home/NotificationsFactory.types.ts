import type { HubGlobalAlerts } from '../../../components/projects-sessions/hub-home/hubPagesShell.types';

/** Ordered source categories recognized by NotificationsFactory. */
export type NotificationSourceKey = 'vault' | 'tasks' | 'reminders' | 'machines';

/** Action target when a notification group row is activated. */
export type NotificationAction = 'vault' | 'tasks' | 'reminders' | 'none';

/** One prioritized notification row ready for NotificationList and bell counts. */
export interface NotificationGroup {
	id: NotificationSourceKey;
	count: number;
	label: string;
	action: NotificationAction;
}

/** Optional overrides describing sources known to be offline or unreadable. */
export interface NotificationSummaryOptions {
	missingSources?: readonly NotificationSourceKey[];
}

/** Grouped, prioritized notification output with explicit missing-source status. */
export interface NotificationSummary {
	groups: NotificationGroup[];
	count: number;
	missing: NotificationSourceKey[];
	unavailable: boolean;
}

export type NotificationAlertsInput = HubGlobalAlerts | null | undefined;
