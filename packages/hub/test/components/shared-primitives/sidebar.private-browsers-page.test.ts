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

/** The opening tag of the anchor that links to `href`. */
const anchorTag = (body: string, href: string) =>
	body.match(new RegExp(`<a\\b[^>]*href="${href}"[^>]*>`))?.[0] ?? '';

test('Sidebar PrivateBrowsersPage example shows the brand, nine labels and both counts', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowsersPage });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(body).toMatch(/class="sidebar sidebar-private[^"]*"/);
	expect(body).toContain('sidebar-count-error');
	expect(body).toContain('sidebar-count-primary');
});

test('Sidebar PrivateBrowsersPage example leaves Home inactive', () => {
	const { body } = render(Sidebar, { props: examples.PrivateBrowsersPage });
	expect(anchorTag(body, '/')).not.toContain('aria-current');
	expect(anchorTag(body, '/')).not.toContain('sidebar-item-current');
});

test('Sidebar PrivateBrowsersPage variant draws other props with the same layout', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Team Hub',
			items: [
				{ label: 'Inbox', href: '/inbox', count: '5', tone: 'error' },
				{ label: 'Reminders', href: '/reminders' }
			],
			settings: { label: 'Preferences', href: '/prefs' },
			variant: 'private-browsers-page'
		}
	});
	expect(visibleText(body)).toBe('Team Hub Inbox 5 Reminders Preferences');
	expect(body).toMatch(/class="sidebar sidebar-private[^"]*"/);
	expect(anchorTag(body, '/prefs')).toContain('href="/prefs"');
});
