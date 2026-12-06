import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar, { examples } from '../../../src/components/shared-primitives/Sidebar.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('Sidebar full-height-rail draws the HubRemindersPage rows, counts and pinned settings', () => {
	const { body } = render(Sidebar, { props: examples.HubRemindersPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-rail( svelte-[a-z0-9]+)?"/);
	expect(body).toMatch(/<a\b[^>]*aria-current="page"[^>]*>[\s\S]*?Reminders/);
});

test('Sidebar full-height-rail shows other rows, counts and a string settings label', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Desk',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '9', tone: 'error' },
				{ label: 'Calendar', href: '/calendar', active: true },
				{ label: 'Files', href: '/files', count: '4' }
			],
			settings: 'Preferences',
			variant: 'full-height-rail'
		}
	});
	expect(visibleText(body)).toBe('Team Desk Inbox 9 Calendar Files 4 Preferences');
	expect(body).toMatch(/class="sidebar sidebar-rail( svelte-[a-z0-9]+)?"/);
	expect(body).toMatch(/<a\b[^>]*aria-current="page"[^>]*>[\s\S]*?Calendar/);
});
