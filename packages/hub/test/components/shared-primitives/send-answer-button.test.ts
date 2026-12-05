import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SendAnswerButton from '../../../src/components/shared-primitives/SendAnswerButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SendAnswerButton shows its visible label', () => {
	const { body } = render(SendAnswerButton, { props: { label: 'Send answer' } });
	expect(visibleText(body)).toBe('Send answer');
});

test('SendAnswerButton shows a different label from its props', () => {
	const { body } = render(SendAnswerButton, { props: { label: 'Submit reply' } });
	expect(visibleText(body)).toBe('Submit reply');
});
