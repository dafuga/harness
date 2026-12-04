import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import Sidebar, { example } from '../../../src/components/shared-primitives/Sidebar.svelte';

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

test('Sidebar shows the example brand, navigation, counts and settings', () => {
	const { body } = render(Sidebar, { props: example });
	expect(visibleText(body)).toBe(
		'Harness Hub Home Tasks 3 Reminders 2 Agents Projects Scheduled Plans Settings'
	);
	expect(anchorTag(body, '/')).toContain('aria-current="page"');
	expect(anchorTag(body, '/tracker-overview')).not.toContain('aria-current');
	expect(anchorTag(body, '/settings')).not.toContain('aria-current');
});

test('Sidebar shows other items and marks its own active link', () => {
	const { body } = render(Sidebar, {
		props: {
			brand: 'Atlas Hub',
			items: [
				{ label: 'Inbox', href: '/projects', active: true, count: '12', tone: 'primary' },
				{ label: 'Devices', href: '/devices' }
			],
			settings: { label: 'Preferences', href: '/settings' }
		}
	});
	expect(visibleText(body)).toBe('Atlas Hub Inbox 12 Devices Preferences');
	expect(body.slice(body.indexOf('href="/settings"'))).toContain('M2.5 5h11M2.5 11h11');
	expect(anchorTag(body, '/projects')).toContain('aria-current="page"');
	expect(anchorTag(body, '/devices')).not.toContain('aria-current');
});

test('Sidebar accepts the existing settings label and links it to settings', () => {
	const { body } = render(Sidebar, { props: { ...example, settings: 'Preferences' } });
	expect(anchorTag(body, '/settings')).toContain('href="/settings"');
	expect(visibleText(body)).toContain('Preferences');
});
