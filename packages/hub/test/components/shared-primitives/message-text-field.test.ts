import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import MessageTextField from '../../../src/components/shared-primitives/MessageTextField.svelte';

/** The text a person reads in the rendered field: its visible placeholder and accessible name. */
const visibleText = (body: string) => ({
	placeholder: /placeholder="([^"]*)"/.exec(body)?.[1] ?? '',
	name: /aria-label="([^"]*)"/.exec(body)?.[1] ?? ''
});

test('MessageTextField shows the placeholder and name its caller passes', () => {
	const first = render(MessageTextField, {
		props: { label: 'Message Chief of Staff...', placeholder: 'Message Chief of Staff...' }
	});
	const second = render(MessageTextField, {
		props: { label: 'Reply to the agent', placeholder: 'Type a reply...' }
	});
	expect(visibleText(first.body)).toEqual({
		placeholder: 'Message Chief of Staff...',
		name: 'Message Chief of Staff...'
	});
	expect(visibleText(second.body)).toEqual({
		placeholder: 'Type a reply...',
		name: 'Reply to the agent'
	});
});
