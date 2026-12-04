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

test('DialogFrame draws no text for the New reminder example', () => {
	const { body } = render(DialogFrame, { props: examples.HubNewReminderDialog });
	expect(body).toContain('data-variant="hubNewReminderDialog"');
	expect(visibleText(body)).toBe('');
});

test('DialogFrame draws a header only when the New reminder frame is given one', () => {
	const { body } = render(DialogFrame, {
		props: { title: 'New reminder', variant: 'hubNewReminderDialog' }
	});
	expect(visibleText(body)).toBe('New reminder');
});
