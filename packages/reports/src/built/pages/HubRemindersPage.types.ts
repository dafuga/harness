/** One attention chip in the page header. */
export interface HubRemindersChip {
	label: string;
	leading: 'monitor' | 'dot';
}

/** One reminder row; a missing handler leaves that control inert. */
export interface HubRemindersRow {
	title: string;
	dueLabel: string;
	sourceLabel?: string;
	/** False hides Done and Snooze for a reminder no action can change. */
	showActions?: boolean;
	onOpen?: (event: MouseEvent) => void;
	onDone?: (event: MouseEvent) => void;
	onSnooze?: (event: MouseEvent) => void;
}

/** The Work or Personal card. */
export interface HubRemindersGroup {
	heading: string;
	count: string;
	rows: HubRemindersRow[];
	/** Shown in place of the list when the group has no rows. */
	emptyText?: string;
}

/** Hand edit: every value the design hard-coded is passed in. */
export interface HubRemindersPageProps {
	pageTitle?: string;
	desktopChips: HubRemindersChip[];
	phoneChips: HubRemindersChip[];
	summary: string;
	newReminderLabel?: string;
	doneLabel?: string;
	snoozeLabel?: string;
	work: HubRemindersGroup;
	personal: HubRemindersGroup;
	helperText: string;
	onNewReminder?: (event: MouseEvent) => void;
}
