import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SaveButton from '../../../src/components/shared-primitives/SaveButton.svelte';

/** The text a person reads in the rendered markup. */
const visibleText = (body: string) =>
	body
		.replace(/<style[\s\S]*?<\/style>/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

test('SaveButton shows the Save label from the design', () => {
	const { body } = render(SaveButton, { props: { label: 'Save' } });
	expect(visibleText(body)).toBe('Save');
});

test('SaveButton shows whatever label its caller passes', () => {
	const { body } = render(SaveButton, { props: { label: 'Save changes' } });
	expect(visibleText(body)).toBe('Save changes');
});
