import { describe, expect, test } from 'vitest';
import {
	builtRemindersView,
	reminderCommand,
	scheduleReminders
} from '../../../src/components/projects-sessions/builtRemindersView';
import type { HomeReminder } from '$reports/lib/projects-sessions/hub-home/hubHome.types';

const now = Date.parse('2026-12-03T10:00:00.000Z');
const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
const live = (itemId: string, hours: number, extra: Partial<HomeReminder> = {}): HomeReminder => ({
	itemId,
	title: `Reminder ${itemId}`,
	at: at(hours),
	group: 'work',
	project: 'atlas',
	repeats: null,
	updatedAt: at(-48),
	...extra
});

describe('builtRemindersView', () => {
	test('splits live and stored reminders into Work and Personal, soonest first', () => {
		const view = builtRemindersView({
			live: [
				live('w2', 30),
				live('w1', -2, { repeats: 'Weekly' }),
				live('p1', 5, { group: 'personal', project: null })
			],
			stored: [
				{ id: 's1', title: 'Book the dentist', dueAt: at(1), scope: 'personal', context: 'Health' }
			],
			scope: 'both',
			now
		});
		expect(view.work.items.map((item) => item.key)).toEqual(['live-w1', 'live-w2']);
		expect(view.personal.items.map((item) => item.key)).toEqual(['stored-s1', 'live-p1']);
		expect(view.work.items[0]).toMatchObject({
			dueLabel: 'Due now',
			sourceLabel: 'Atlas · Weekly',
			live: true
		});
		expect(view.personal.items[0]).toMatchObject({ sourceLabel: 'Health', live: false });
		expect(view.summary).toBe('4 in the next 14 days · 1 due now');
		expect(view.work.count).toBe('2 · 1 due now');
		expect(view.personal.count).toBe('2');
		expect(view.desktopChips).toEqual([{ label: '1 reminder due', leading: 'dot' }]);
		expect(view.phoneChips).toEqual([{ label: '1', leading: 'dot' }]);
	});

	test('keeps the scope and the 14-day window', () => {
		const view = builtRemindersView({
			live: [live('w1', 2), live('late', 24 * 15), live('p1', 3, { group: 'personal' })],
			stored: [],
			scope: 'work',
			now
		});
		expect(view.work.items.map((item) => item.key)).toEqual(['live-w1']);
		expect(view.personal.items).toEqual([]);
	});

	test('with nothing to show, each group carries its empty line and no chips', () => {
		const view = builtRemindersView({ live: null, stored: [], scope: 'both', now });
		expect(view.summary).toBe('Nothing in the next 14 days');
		expect(view.work).toMatchObject({
			count: '0',
			emptyText: 'No work reminders in the next 14 days.'
		});
		expect(view.personal.emptyText).toBe('No personal reminders in the next 14 days.');
		expect(view.desktopChips).toEqual([]);
	});
});

describe('reminderCommand', () => {
	test('names the armed time for Done and adds the new time for Snooze', () => {
		const reminder = live('w1', 1);
		expect(reminderCommand(reminder, 'm1')).toEqual({
			id: 'm1',
			agentId: 'personal',
			itemId: 'w1',
			kind: 'reminder-done',
			question: null,
			text: 'Done',
			armed: reminder.at
		});
		expect(reminderCommand(reminder, 'm2', at(20))).toMatchObject({
			kind: 'reminder-snooze',
			text: 'Snooze',
			until: at(20)
		});
	});
});

import { liveTracker } from '../../support/liveTracker';
import { createHomeChatWriter } from '../../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { reminderCreator } from '../../../src/components/projects-sessions/builtRemindersView';
import { reminderDraft } from '../../../../reports/src/lib/projects-sessions/hub-home/reminderTimes';

test('a Mac edits only the listed reminder version, then cancels it without deleting the item', async () => {
	const tracker = liveTracker();
	try {
		const id = 'sample1';
		const start = new Date(Date.now() + 86400000).toISOString();
		tracker.store.appendLocal({
			itemId: id,
			fields: {
				kind: 'reminder',
				status: 'open',
				title: 'Original',
				agent: 'personal',
				remind_at: start
			}
		});
		const write = createHomeChatWriter(tracker.fetcher);
		const save = reminderCreator(
			(message) => write(message),
			async () => {
				throw Error('unexpected');
			}
		);
		const read = () =>
			live(id, 1, {
				editable: true,
				at: tracker.items.getStored(id).remind_at!,
				updatedAt: tracker.items.getStored(id).updated_at!
			});
		const first = read();
		const draft = { ...reminderDraft(first), title: 'Edited', time: '11:00' };
		await expect(
			save(draft, { ...first, updatedAt: '2026-01-01T00:00:00.000Z' })
		).rejects.toThrow();
		await save(draft, first);
		expect(tracker.items.getStored(id)).toMatchObject({
			title: 'Edited',
			agent: 'personal',
			kind: 'reminder'
		});
		await save(draft, read(), true);
		expect(tracker.items.getStored(id)).toMatchObject({ status: 'ignored', remind_at: null });
	} finally {
		tracker.close();
	}
});

test('read-only reminders cannot be edited or cancelled, and mismatched receipts are rejected', async () => {
	let sends = 0;
	const save = reminderCreator(
		async () => {
			sends++;
			return { id: 'other-id', status: 'sent' };
		},
		async (id) => ({ id, status: 'sent' })
	);
	const readOnly = live('ro-1', 2, { editable: undefined });
	const draft = reminderDraft(readOnly);
	await expect(save(draft, readOnly)).rejects.toThrow('Read-only reminder');
	await expect(save(draft, readOnly, true)).rejects.toThrow('Read-only reminder');
	expect(sends).toBe(0);
	await expect(save({ ...draft, title: 'New item' })).rejects.toThrow('Unknown reminder receipt');
	expect(sends).toBe(1);
	const farFuture = live('far-1', 24 * 30);
	expect(scheduleReminders({ live: [farFuture], stored: [], scope: 'both', now })).toHaveLength(1);
	expect(
		builtRemindersView({ live: [farFuture], stored: [], scope: 'both', now }).work.items
	).toEqual([]);
});
