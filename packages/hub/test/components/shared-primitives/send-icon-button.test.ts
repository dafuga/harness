import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SendIconButton from '../../../src/components/shared-primitives/SendIconButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SendIconButton shows no visible text and takes its accessible name from props', () => {
	const send = render(SendIconButton, { props: { label: 'Send' } });
	const submit = render(SendIconButton, { props: { label: 'Submit message' } });
	expect(visibleText(send.body)).toBe('');
	expect(visibleText(submit.body)).toBe('');
	expect(send.body).toContain('aria-label="Send"');
	expect(submit.body).toContain('aria-label="Submit message"');
});
