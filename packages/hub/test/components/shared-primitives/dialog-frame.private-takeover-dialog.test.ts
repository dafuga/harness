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

test('the takeover variant shows the title of the PrivateTakeoverDialog example', () => {
	const { body } = render(DialogFrame, { props: examples.PrivateTakeoverDialog });
	expect(visibleText(body)).toBe('The agent needs you to enter a password');
	expect(body).toContain('data-variant="takeover"');
});

test('the takeover variant shows a second, different title from its own props', () => {
	const { body } = render(DialogFrame, {
		props: { title: 'The agent needs you to enter a passcode', variant: 'takeover' }
	});
	expect(visibleText(body)).toBe('The agent needs you to enter a passcode');
	expect(body).toContain('data-variant="takeover"');
});
