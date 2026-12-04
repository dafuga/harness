import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import DialogFrame from '../../../src/components/shared-primitives/DialogFrame.svelte';
import { examples } from '../../../src/components/shared-primitives/DialogFrame.examples';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('the notifications dialog frame shows its example title', () => {
	const { body } = render(DialogFrame, {
		props: examples.HubNotificationSettingsDialog
	});
	expect(visibleText(body)).toBe('Notifications');
	expect(body).toContain('data-variant="notification-settings"');
	expect(body).toContain('M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9');
});

test('the notifications dialog frame shows the title it is given', () => {
	const { body } = render(DialogFrame, {
		props: { title: 'Quiet hours', variant: 'notification-settings' }
	});
	expect(visibleText(body)).toBe('Quiet hours');
	expect(body).toMatch(/<(?:hx-)?h2[^>]*>Quiet hours<\/(?:hx-)?h2>/);
});
