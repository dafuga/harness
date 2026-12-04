import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import NewReminderButton from '../../../src/components/shared-primitives/NewReminderButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('NewReminderButton shows its design', () => {
	const { body } = render(NewReminderButton, { props: { label: 'New reminder' } });
	expect(visibleText(body)).toBe('New reminder');
});

test('NewReminderButton shows the label it is given', () => {
	const { body } = render(NewReminderButton, { props: { label: 'Add reminder' } });
	expect(visibleText(body)).toBe('Add reminder');
});
