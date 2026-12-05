import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import ConfirmAnswerButton, {
	example
} from '../../../src/components/shared-primitives/ConfirmAnswerButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('ConfirmAnswerButton shows the label it is given', () => {
	const { body } = render(ConfirmAnswerButton, { props: example });
	expect(visibleText(body)).toBe('Confirm answer');

	const other = render(ConfirmAnswerButton, { props: { label: 'Confirm deletion' } });
	expect(visibleText(other.body)).toBe('Confirm deletion');
});
