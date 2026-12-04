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

/** The rendered link whose visible text starts with `label`. */
const linkNamed = (body: string, label: string) =>
	(body.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) ?? []).find((link) =>
		visibleText(link).startsWith(label)
	) ?? '';

test('Sidebar HubBrowserViewerDialog example shows the brand, seven labels, both counts and Settings', () => {
	const { body } = render(Sidebar, { props: examples.HubBrowserViewerDialog });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-hub-browser-viewer-dialog[^"]*"/);
	expect(body).toContain('sidebar-count-error');
	expect(body).toContain('sidebar-count-primary');
});

test('Sidebar HubBrowserViewerDialog example selects Home alone and leaves Tasks inactive', () => {
	const { body } = render(Sidebar, { props: examples.HubBrowserViewerDialog });
	expect(linkNamed(body, 'Home')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Home')).toContain('sidebar-item-current');
	expect(linkNamed(body, 'Tasks')).not.toContain('aria-current');
	expect(linkNamed(body, 'Tasks')).not.toContain('sidebar-item-current');
	expect(body.match(/sidebar-item-current/g) ?? []).toHaveLength(1);
});

test('Sidebar HubBrowserViewerDialog variant draws other props on the same rail', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '5', tone: 'error' },
				{ label: 'Notes', href: '/notes', count: '1', tone: 'primary' },
				{ label: 'Calendar', href: '/calendar', active: true }
			],
			settings: { label: 'Preferences', href: '/prefs' },
			variant: 'hub-browser-viewer-dialog'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox 5 Notes 1 Calendar Preferences');
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-hub-browser-viewer-dialog[^"]*"/);
	expect(linkNamed(body, 'Calendar')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Inbox')).not.toContain('aria-current');
	expect(linkNamed(body, 'Preferences')).toContain('href="/prefs"');
});
