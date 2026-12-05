import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import LabeledFormRow from '../../../src/components/shared-primitives/LabeledFormRow.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** A snippet that renders the given markup as the frame's content. */
const content = (html: string) => createRawSnippet(() => ({ render: () => html }));

test('LabeledFormRow frames the Reminder title field', () => {
	const children = content('<span>Reminder</span><span>Weekly review</span>');
	const { body } = render(LabeledFormRow, { props: { children } });
	expect(visibleText(body)).toBe('Reminder Weekly review');
});

test('LabeledFormRow frames the Area option group', () => {
	const children = content('<span>Area</span><span>Work</span><span>Personal</span>');
	const { body } = render(LabeledFormRow, { props: { children } });
	expect(visibleText(body)).toBe('Area Work Personal');
});
