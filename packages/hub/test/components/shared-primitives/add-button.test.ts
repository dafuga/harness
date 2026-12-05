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

test('AddButton shows its design', () => {
	const first = render(AddButton, { props: { label: 'New task' } });
	expect(visibleText(first.body)).toBe('New task');

	const second = render(AddButton, { props: { label: 'Create task' } });
	expect(visibleText(second.body)).toBe('Create task');
});
