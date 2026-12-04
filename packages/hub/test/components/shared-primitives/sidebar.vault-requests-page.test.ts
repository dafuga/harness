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

test('Sidebar draws the VaultRequestsPage example navigation without brand text or counts', () => {
	const { body } = render(Sidebar, { props: examples.VaultRequestsPage });
	expect(visibleText(body)).toBe('Home Tasks Reminders Agents Projects Scheduled Plans Settings');
	expect(body).toMatch(/class="sidebar sidebar-vault[^"]*"/);
	expect(body).toContain('<circle cx="5" cy="5" r="5">');
	expect(anchorTag(body, '/devices')).not.toContain('aria-current');
});

test('Sidebar VaultRequestsPage variant shows other items and the settings label', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: '',
			items: [
				{ label: 'Inbox', href: '/projects' },
				{ label: 'Devices', href: '/devices' }
			],
			settings: { label: 'Preferences', href: '/settings' },
			variant: 'vault-requests'
		}
	});
	expect(visibleText(body)).toBe('Inbox Devices Preferences');
	expect(body).toMatch(/class="sidebar sidebar-vault[^"]*"/);
	expect(anchorTag(body, '/settings')).toContain('href="/settings"');
});
