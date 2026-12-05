import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import PageHeader from '../../../src/components/shared-primitives/PageHeader.svelte';
import { examples } from '../../../src/components/shared-primitives/PageHeader.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the notifications header shows its example title', () => {
	const { body } = render(PageHeader, { props: examples.HubNotificationSettingsDialog });
	expect(visibleText(body)).toBe('Notifications');
	expect(body).toContain('data-variant="notification-settings"');
});

test('the notifications header renders caller-supplied text with the bell icon', () => {
	const { body } = render(PageHeader, {
		props: { title: 'Quiet hours', variant: 'notification-settings' }
	});
	expect(visibleText(body)).toBe('Quiet hours');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Quiet hours<\/(?:hx-)?h2>/);
	expect(body).toContain('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9');
	expect(body).toContain('M10.3 21a1.94 1.94 0 0 0 3.4 0');
});
