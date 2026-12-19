// @harness-uid u_hfjobvacay
import type {
	HomeChatInput,
	HomeReminder
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { reminderGroups } from '$reports/lib/projects-sessions/hub-home/reminderGroups';
import { reminderShortTitle } from '$reports/lib/projects-sessions/hub-home/reminderShortTitle';
import { reminderNextTime } from '$reports/lib/projects-sessions/hub-home/reminderTimes';
import type { PersonalWorkspaceReminder } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace.types';
import type {
	BuiltReminderGroupView,
	BuiltReminderItem,
	BuiltRemindersInput,
	BuiltRemindersView
} from './builtRemindersView.types';

const horizon = 14 * 24 * 3_600_000;

function fromStore(stored: PersonalWorkspaceReminder): HomeReminder {
	return {
		itemId: stored.id,
		title: stored.title,
		at: stored.dueAt,
		group: stored.scope,
		project: stored.context ?? null,
		repeats: null,
		updatedAt: stored.dueAt
	};
}

function toItem(reminder: HomeReminder, live: boolean, now: number): BuiltReminderItem {
	const next = reminderNextTime(reminder, now);
	return {
		key: `${live ? 'live' : 'stored'}-${reminder.itemId}`,
		reminder,
		live,
		title: reminderShortTitle(reminder.title),
		dueLabel: next.label,
		sourceLabel: [reminder.project, reminder.repeats, next.deadline].filter(Boolean).join(' · '),
		dueNow: next.due
	};
}

const dueText = (items: BuiltReminderItem[]) => {
	const due = items.filter((item) => item.dueNow).length;
	return due ? ` · ${due} due now` : '';
};

function group(
	label: string,
	items: BuiltReminderItem[],
	emptyText: string
): BuiltReminderGroupView {
	return { heading: label, count: `${items.length}${dueText(items)}`, items, emptyText };
}

/**
 * @pure Maps Hub's live and stored reminders onto the built Reminders page: soonest first, so
 * due-now rows lead, split into Work and Personal, limited to the next 14 days and the scope.
 */
export function builtRemindersView(input: BuiltRemindersInput): BuiltRemindersView {
	const { live, stored, scope, now } = input;
	const items = scheduleReminders({ live, stored, scope, now }, now + horizon);
	const [work, personal] = reminderGroups(items, (item) => item.reminder);
	const due = items.filter((item) => item.dueNow).length;
	const summary = items.length
		? `${items.length} in the next 14 days${dueText(items)}`
		: 'Nothing in the next 14 days';
	return {
		summary,
		desktopChips: due
			? [{ label: `${due} reminder${due === 1 ? '' : 's'} due`, leading: 'dot' }]
			: [],
		phoneChips: due ? [{ label: String(due), leading: 'dot' }] : [],
		work: group(work.label, work.rows, work.empty),
		personal: group(personal.label, personal.rows, personal.empty)
	};
}

/** @pure The Done or Snooze message the old Home reminder row sends for the same tap. */
export function reminderCommand(reminder: HomeReminder, id: string, until?: string): HomeChatInput {
	return {
		id,
		agentId: 'personal',
		itemId: reminder.itemId,
		kind: until ? 'reminder-snooze' : 'reminder-done',
		question: null,
		text: until ? 'Snooze' : 'Done',
		armed: reminder.at,
		...(until && { until })
	};
}

/** All real reminders in the requested scope, including dates beyond the legacy two-week view. */
export function scheduleReminders(
	{ live, stored, scope, now }: BuiltRemindersInput,
	end = Infinity
) {
	return [
		...(live ?? []).map((reminder) => toItem(reminder, true, now)),
		...stored.map((entry) => toItem(fromStore(entry), false, now))
	]
		.filter((item) => Date.parse(item.reminder.at) <= end)
		.filter((item) => scope === 'both' || (item.reminder.group ?? 'personal') === scope)
		.sort((a, b) => Date.parse(a.reminder.at) - Date.parse(b.reminder.at));
}
