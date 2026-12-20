// @harness-uid u_hfjobvacay
import type {
	HomeChatInput,
	HomeChatReceipt,
	HomeReminder
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { reminderGroups } from '$reports/lib/projects-sessions/hub-home/reminderGroups';
import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
import { reminderShortTitle } from '$reports/lib/projects-sessions/hub-home/reminderShortTitle';
import type { NewReminderInput } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
import {
	reminderAt,
	reminderNextTime
} from '$reports/lib/projects-sessions/hub-home/reminderTimes';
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
		sourceLabel: [formatProjectName(reminder.project), reminder.repeats, next.deadline]
			.filter(Boolean)
			.join(' · '),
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

/** An ambiguous write can only be checked again, never submitted as a second reminder. */
export function reminderCreator(
	send: (input: HomeChatInput) => Promise<HomeChatReceipt>,
	receipt: (id: string) => Promise<HomeChatReceipt>
) {
	async function confirm(result: HomeChatReceipt, id: string) {
		for (let attempt = 0; attempt < 10 && result.status === 'queued'; attempt++) {
			await new Promise((done) => setTimeout(done, 1200));
			result = await receipt(id);
		}
		if (result.id !== id) throw new Error('Unknown reminder receipt');
		return result;
	}
	let pending: { key: string; id: string } | undefined;
	return async (draft: NewReminderInput, existingItem?: HomeReminder, cancel = false) => {
		const armed = reminderAt(draft.date, draft.time);
		const key = reminderKey(draft, existingItem, cancel);
		const existing = pending?.key === key ? pending : null;
		const id = existing?.id ?? crypto.randomUUID();
		pending = { key, id };
		const input: HomeChatInput = existingItem
			? reminderChange(id, existingItem, { title: draft.title, until: armed, cancel })
			: {
					id,
					agentId: 'cos',
					itemId: 'new:' + draft.area,
					kind: 'reminder-create',
					question: null,
					text: draft.title,
					armed
				};
		const result = await confirm(existing ? await receipt(id) : await send(input), id);
		if (result.status === 'refused') pending = undefined;
		if (result.status !== 'sent') throw new Error('Reminder not confirmed');
		pending = undefined;
	};
}

function reminderChange(
	id: string,
	item: HomeReminder,
	{ title, until, cancel }: { title: string; until: string; cancel: boolean }
): HomeChatInput {
	if (!item.editable) throw new Error('Read-only reminder');
	const target = {
		id,
		agentId: 'cos',
		itemId: item.itemId,
		question: null,
		reminderVersion: item.updatedAt
	};
	if (cancel) return { ...target, kind: 'reminder-cancel', text: 'Cancel' };
	return { ...target, kind: 'reminder-edit', text: title, until };
}

function reminderKey(draft: NewReminderInput, item: HomeReminder | undefined, cancel: boolean) {
	return JSON.stringify([
		draft.title,
		draft.area,
		draft.date,
		draft.time,
		item?.itemId,
		item?.updatedAt,
		cancel
	]);
}
