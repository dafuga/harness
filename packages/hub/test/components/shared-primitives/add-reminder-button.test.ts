import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AddReminderButton from '../../../src/components/shared-primitives/AddReminderButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AddReminderButton shows the label it is given', () => {
	const design = render(AddReminderButton, { props: { label: 'Add reminder' } });
	expect(visibleText(design.body)).toBe('Add reminder');

	const other = render(AddReminderButton, { props: { label: 'New reminder' } });
	expect(visibleText(other.body)).toBe('New reminder');
});
