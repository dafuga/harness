import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import FormFieldList from '../../../src/components/shared-primitives/FormFieldList.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** A slot snippet that shows one piece of text, as the composing part would pass it. */
const slot = (text: string) => createRawSnippet(() => ({ render: () => `<span>${text}</span>` }));

test('FormFieldList shows the three slots in design order', () => {
	const { body } = render(FormFieldList, {
		props: {
			reminderTitleField: slot('Reminder title A'),
			areaSelector: slot('Area A'),
			dateAndTimeFields: slot('Date and time A')
		}
	});
	expect(visibleText(body)).toBe('Reminder title A Area A Date and time A');
});

test('FormFieldList shows only the slots it is given', () => {
	const { body } = render(FormFieldList, {
		props: { areaSelector: slot('Area B') }
	});
	expect(visibleText(body)).toBe('Area B');
});
