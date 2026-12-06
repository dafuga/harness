// @harness-uid u_m5oqh7ud2r
import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import HubCalendarPage from '$reports/components/projects-sessions/hub-home/HubCalendarPage.svelte';
import HubNewReminderDialog from '$reports/components/projects-sessions/hub-home/HubNewReminderDialog.svelte';
import type {
	HubCalendarEntry,
	HubScope
} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';

// Tuesday 1 Dec 2026, 10:00 in Lisbon (UTC in winter).
const NOW = Date.parse('2026-12-01T10:00:00Z');

const ENTRIES: HubCalendarEntry[] = [
	{
		id: 'invoice',
		title: 'Send the Delta invoice',
		kind: 'task',
		area: 'work',
		at: '2026-12-01T00:00:00Z',
		allDay: true,
		context: 'Delta · every month'
	},
	{
		id: 'parking',
		title: 'Renew the parking permit',
		kind: 'reminder',
		area: 'personal',
		at: '2026-12-01T05:00:00Z',
		context: 'Chores · every year'
	},
	{
		id: 'atlas',
		title: 'Atlas release review',
		kind: 'reminder',
		area: 'work',
		at: '2026-12-01T10:00:00Z',
		context: 'Atlas · 10:00'
	},
	{
		id: 'car',
		title: 'Car service',
		kind: 'reminder',
		area: 'personal',
		at: '2026-12-15T08:30:00Z',
		context: 'Chores'
	},
	{
		id: 'birch',
		title: 'Birch beta name is due',
		kind: 'task',
		area: 'work',
		at: '2026-12-03T00:00:00Z',
		allDay: true,
		context: 'Birch'
	}
];

function page(scope: HubScope, entries: HubCalendarEntry[] = ENTRIES): string {
	return render(HubCalendarPage, { props: { entries, scope, now: NOW } }).body;
}

describe('HubCalendarPage', () => {
	test('opens on the current month with the selected day and its items', () => {
		const body = page('both');
		expect(body).toContain('December 2026');
		expect(body).toContain('Tue 1 Dec');
		expect(body).toContain('Send the Delta invoice');
		expect(body).toContain('Renew the parking permit');
	});

	test('offers Show as a list, Today and the New reminder entry point', () => {
		const body = page('both');
		expect(body).toContain('Show as a list');
		expect(body).toContain('New reminder');
		expect(body).toContain('aria-label="Previous month"');
		expect(body).toContain('aria-label="Next month"');
	});

	test('marks past reminders and whole-day dues Due now, never overdue', () => {
		const body = page('both');
		expect(body).toContain('Due now');
		expect(body).not.toMatch(/overdue/i);
	});

	test('shows the Next list from tomorrow, soonest first', () => {
		const body = page('both');
		expect(body).toContain('Birch beta name is due');
		expect(body).toContain('Tue 08:30');
		expect(body.indexOf('Birch beta name is due')).toBeLessThan(body.indexOf('Car service'));
	});

	test('shows the Work or Personal tag only in the Both view', () => {
		expect(page('both')).toContain('hc-tag-work');
		expect(page('both')).toContain('hc-tag-personal');
		expect(page('personal')).not.toContain('hc-tag-work');
		expect(page('personal')).not.toContain('>Work<');
	});

	test('filters every list to the chosen area', () => {
		const body = page('personal');
		expect(body).not.toContain('Send the Delta invoice');
		expect(body).not.toContain('Atlas release review');
		expect(body).not.toContain('Birch beta name is due');
		expect(body).toContain('Renew the parking permit');
	});

	test('renders the iPhone seven-day strip with Monday first and the selected day marked', () => {
		const body = page('both');
		expect(body).toContain('aria-label="Mon 30, 0 items"');
		expect(body).toContain('aria-label="Tue 1, 3 items"');
		expect(body).toMatch(
			/aria-pressed="true"[^>]*aria-label="Tue 1, 3 items"|aria-label="Tue 1, 3 items"[^>]*aria-pressed="true"/
		);
		expect(body).toContain('aria-label="Sun 6, 0 items"');
		expect(body).toContain('aria-label="Previous week"');
	});

	test('says nothing is on a day or coming up when there are no entries', () => {
		const body = page('both', []);
		expect(body).toContain('Nothing on this day.');
		expect(body).toContain('Nothing coming up.');
	});
});

describe('HubNewReminderDialog', () => {
	test('asks for an area in the Both view', () => {
		const body = render(HubNewReminderDialog, {
			props: { scope: 'both', date: '2026-12-01', onClose: () => {} }
		}).body;
		expect(body).toContain('aria-label="Area"');
		expect(body).toContain('Work');
		expect(body).toContain('Personal');
	});

	test('starts in Personal in the Personal view, with no area picker', () => {
		const body = render(HubNewReminderDialog, {
			props: { scope: 'personal', date: '2026-12-01', onClose: () => {} }
		}).body;
		expect(body).not.toContain('aria-label="Area"');
		expect(body).toContain('hc-area-fixed');
		expect(body).toContain('>Personal<');
	});
});
