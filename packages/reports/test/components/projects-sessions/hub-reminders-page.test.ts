import { expect, test } from 'vitest';
import { render } from 'svelte/server';
import HubRemindersPage from '../../../src/components/projects-sessions/hub-home/HubRemindersPage.svelte';

const now = Date.parse('2026-11-26T12:00:00Z');
const props = {
	now,
	send: async () => ({ ok: true }) as never,
	receipt: async () => ({}) as never
};
const reminder = (itemId: string, at: string, group: 'work' | 'personal') => ({
	itemId,
	title: `Reminder ${itemId}`,
	at,
	group,
	repeats: null,
	updatedAt: at
});

test('the page waits for the Mac before it lists anything', () => {
	const body = render(HubRemindersPage, { props: { ...props, reminders: null } }).body;
	expect(body).toContain('Waiting for your Mac…');
	expect(body).not.toContain('Reminder ');
});

test('the status line counts reminders and those due now', () => {
	const reminders = [
		reminder('a', '2026-11-26T11:00:00Z', 'work'),
		reminder('b', '2026-11-28T11:00:00Z', 'personal')
	];
	const body = render(HubRemindersPage, { props: { ...props, reminders } }).body;
	expect(body).toContain('2 in the next 14 days');
	expect(body).toContain('Reminder a');
	expect(body).toContain('Reminder b');
});

test('an empty list reads zero and still renders the page', () => {
	const body = render(HubRemindersPage, { props: { ...props, reminders: [] } }).body;
	expect(body).toContain('0 in the next 14 days');
	expect(body).toContain('data-harness-component="hub-reminders-page"');
});
