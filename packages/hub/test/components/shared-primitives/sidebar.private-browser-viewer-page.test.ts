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

/** The opening tag of the anchor that links to `href`. */
const anchorTag = (body: string, href: string) =>
	body.match(new RegExp(`<a\\b[^>]*href="${href}"[^>]*>`))?.[0] ?? '';

test('Sidebar PrivateBrowserViewerPage example shows the brand, nine labels and both counts', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(body).toContain('sidebar-count-error');
	expect(body).toContain('sidebar-count-primary');
});

test('Sidebar PrivateBrowserViewerPage example leaves Home inactive', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowserViewerPage });
	expect(anchorTag(body, '/')).not.toContain('aria-current');
	expect(anchorTag(body, '/')).not.toContain('sidebar-item-current');
});

test('Sidebar PrivateBrowserViewerPage variant draws other props with the same rail', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '5', tone: 'error' },
				{ label: 'Reminders', href: '/reminders', count: '7', tone: 'primary' }
			],
			settings: { label: 'Preferences', href: '/prefs' },
			variant: 'private-browser-viewer-page'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox 5 Reminders 7 Preferences');
	expect(body).toMatch(/class="sidebar sidebar-private sidebar-viewer[^"]*"/);
	expect(anchorTag(body, '/prefs')).toContain('href="/prefs"');
});
