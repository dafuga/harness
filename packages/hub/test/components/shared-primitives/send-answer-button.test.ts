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

test('SendAnswerButton shows its design', () => {
	const { body } = render(SendAnswerButton, { props: {} as never });
	expect(visibleText(body)).toBe('Scaffold: replace this with the visible text of the design.');
});
