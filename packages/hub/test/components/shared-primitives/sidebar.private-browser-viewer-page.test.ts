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

test('Sidebar PrivateBrowserViewerPage example shows the brand, seven labels, both counts and Settings', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(body).toContain('sidebar-count-error');
	expect(body).toContain('sidebar-count-primary');
});

test('Sidebar PrivateBrowserViewerPage example marks Tasks as the current page and leaves Home inactive', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(linkNamed(body, 'Tasks')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Tasks')).toContain('sidebar-item-current');
	expect(linkNamed(body, 'Home')).not.toContain('aria-current');
	expect(linkNamed(body, 'Home')).not.toContain('sidebar-item-current');
});

test('Sidebar PrivateBrowserViewerPage variant draws other props on the same rail', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '5', tone: 'error' },
				{ label: 'Notes', href: '/notes', count: '1', tone: 'primary', active: true },
				{ label: 'Calendar', href: '/calendar' }
			],
			settings: { label: 'Preferences', href: '/prefs' },
			variant: 'private-browser-viewer-page'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox 5 Notes 1 Calendar Preferences');
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(linkNamed(body, 'Notes')).toContain('aria-current="page"');
	expect(linkNamed(body, 'Inbox')).not.toContain('aria-current');
	expect(linkNamed(body, 'Preferences')).toContain('href="/prefs"');
});
