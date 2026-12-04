import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar from '../../../src/components/shared-primitives/Sidebar.svelte';
import { examples } from '../../../src/components/shared-primitives/Sidebar.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The current-page anchor, if the markup marks one. */
const currentAnchor = (body: string) =>
	body.match(/<a\b[^>]*aria-current="page"[\s\S]*?<\/a>/)?.[0] ?? '';

test('Sidebar draws the HubMembersPage example with its brand, rows and settings in order', () => {
	const { body } = render(Sidebar, { props: examples.HubMembersPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks Reminders Lists Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-members[^"]*"/);
	expect(visibleText(currentAnchor(body))).toBe('Projects');
});

test('Sidebar HubMembersPage variant shows other rows, marks the active one and reads a string settings label', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Board',
			items: [
				{ label: 'Inbox', href: '/inbox' },
				{ label: 'Members', href: '/members', active: true },
				{ label: 'Archive', href: '/archive' }
			],
			settings: 'Preferences',
			variant: 'hub-members-page'
		}
	});
	expect(visibleText(body)).toBe('Team Board Inbox Members Archive Preferences');
	expect(body).toMatch(/class="sidebar sidebar-members[^"]*"/);
	expect(visibleText(currentAnchor(body))).toBe('Members');
});
