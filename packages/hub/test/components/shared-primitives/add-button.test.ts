import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import AddButton from '../../../src/components/shared-primitives/AddButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('AddButton shows the label it is given', () => {
	const { body } = render(AddButton, { props: { label: 'New task' } });
	expect(visibleText(body)).toBe('New task');
});

test('AddButton shows a different label when given different props', () => {
	const { body } = render(AddButton, { props: { label: 'Create task' } });
	expect(visibleText(body)).toBe('Create task');
});
